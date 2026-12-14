import base64
import io
import time
import uuid
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

import cv2
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np

from lib.processors import findFaceGetPulse
from api.pulse_twin import MIN_SCAN_SEC, ScanMeasurements, configured_model, scan_decision
from api.scan_insights import exposure, scan_quality

CAPTURE_TIMEOUT_SEC = 15.0


def _make_plot_png_base64(times, samples, freqs_bpm: np.ndarray, fft: np.ndarray) -> Optional[str]:
    if not times or not samples or len(times) < 10 or len(samples) < 10:
        return None

    fig, (ax1, ax2) = plt.subplots(2, 1, figsize=(8, 4.8), dpi=160)
    fig.patch.set_facecolor("white")

    ax1.plot(times, samples, color="#0ea5e9", linewidth=1.5)
    ax1.set_title("Raw forehead signal", fontsize=10)
    ax1.set_xlabel("Time (s)", fontsize=9)
    ax1.set_ylabel("Intensity", fontsize=9)
    ax1.grid(True, alpha=0.2)

    if freqs_bpm.size and fft.size:
        ax2.plot(freqs_bpm, fft, color="#0f172a", linewidth=1.5)
        ax2.set_title("Frequency spectrum", fontsize=10)
        ax2.set_xlabel("BPM", fontsize=9)
        ax2.set_ylabel("Power", fontsize=9)
        ax2.grid(True, alpha=0.2)
    else:
        ax2.text(0.5, 0.5, "Not enough data for FFT yet", ha="center", va="center")
        ax2.set_axis_off()

    fig.tight_layout()
    buf = io.BytesIO()
    fig.savefig(buf, format="png", bbox_inches="tight")
    plt.close(fig)
    return base64.b64encode(buf.getvalue()).decode("utf-8")


def _heart_status(bpm: float) -> str:
    if bpm <= 0:
        return "unknown"
    if bpm < 60:
        return "low"
    if bpm <= 100:
        return "normal"
    return "high"


@dataclass
class HeartbeatSession:
    session_id: str
    created_at: float
    duration_sec: float
    processor: findFaceGetPulse
    frames: int = 0
    capture_time: Optional[float] = None
    patient_id: Optional[int] = None
    measurements: ScanMeasurements = field(default_factory=ScanMeasurements)
    twin: Optional[Dict[str, Any]] = None
    lighting: str = "unknown"
    usable_seconds: float = 0.0
    last_usable_elapsed: Optional[float] = None
    usable_frame: bool = False
    enough_capture: bool = False
    completed: bool = False
    last_usable_tracker_id: Optional[int] = None
    last_usable_lighting: str = "unknown"
    last_usable_bpm: float = 0.0
    last_usable_features: Optional[Dict[str, float]] = None
    signal_times: list[float] = field(default_factory=list)
    signal_samples: list[float] = field(default_factory=list)
    signal_freqs: np.ndarray = field(default_factory=lambda: np.array([]))
    signal_fft: np.ndarray = field(default_factory=lambda: np.array([]))


class SessionManager:
    def __init__(self):
        self._sessions: Dict[str, HeartbeatSession] = {}
        self.model = configured_model()

    def create(self, *, duration_sec: float, patient_id: Optional[int] = None) -> HeartbeatSession:
        now = time.monotonic()
        for sid, session in list(self._sessions.items()):
            if now - session.created_at > 120:
                self.delete(sid)
        sid = str(uuid.uuid4())
        processor = findFaceGetPulse(bpm_limits=[50, 180], data_spike_limit=2500.0, face_detector_smoothness=10.0)
        processor.find_faces = False  # tracking mode (no GUI)
        sess = HeartbeatSession(session_id=sid, created_at=now, duration_sec=duration_sec, processor=processor, patient_id=patient_id)
        self._sessions[sid] = sess
        return sess

    def get(self, session_id: str) -> Optional[HeartbeatSession]:
        return self._sessions.get(session_id)

    def delete(self, session_id: str) -> None:
        self._sessions.pop(session_id, None)

    def process_frame(self, session_id: str, jpeg_bytes: bytes, capture_time: Optional[float] = None, *, patient_id: Optional[int] = None) -> Dict[str, Any]:
        sess = self.get(session_id)
        if not sess or sess.patient_id != patient_id:
            raise KeyError("Session not found")
        if sess.completed:
            raise ValueError("Scan already ended.")

        elapsed = time.monotonic() - sess.created_at
        if capture_time is not None:
            if sess.frames and (sess.capture_time is None or capture_time <= sess.capture_time):
                raise ValueError("Capture timestamps must be strictly increasing.")
            elapsed = capture_time
        elif sess.capture_time is not None:
            raise ValueError("Capture timestamp is required for this session.")

        arr = np.frombuffer(jpeg_bytes, dtype=np.uint8)
        frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if frame is None:
            raise ValueError("Invalid image frame")

        sess.processor.frame_in = frame
        sess.processor.run(0, capture_time=elapsed, sample_filter=lambda image, tracker: exposure(image, tracker) == "adequate")
        sess.capture_time = capture_time

        tracker_id = sess.processor.active_tracker_id
        sess.lighting = exposure(frame, sess.processor.face_trackers.get(tracker_id))
        sess.usable_frame = tracker_id is not None and sess.lighting == "adequate"
        if sess.usable_frame:
            if sess.last_usable_tracker_id not in (None, tracker_id):
                # Do not combine signal from different faces in one result.
                sess.usable_seconds = 0.0
                sess.last_usable_bpm = 0.0
                sess.last_usable_lighting = "unknown"
                sess.last_usable_features = None
                sess.signal_times = []
                sess.signal_samples = []
                sess.signal_freqs = np.array([])
                sess.signal_fft = np.array([])
                sess.last_usable_elapsed = elapsed
            else:
                if sess.last_usable_elapsed is not None:
                    # Credit the real time between usable samples. Frame inference can
                    # take longer than 200 ms on a laptop, so a 0.2 s cap undercounts
                    # valid capture and prevents otherwise good scans from completing.
                    sess.usable_seconds += min(0.5, max(0.0, elapsed - sess.last_usable_elapsed))
                sess.last_usable_elapsed = elapsed
            sess.last_usable_tracker_id = tracker_id
        bpm = float(sess.processor.bpm) if sess.usable_frame else 0.0
        sess.frames += 1

        features = sess.measurements.update(sess.processor, elapsed)
        if sess.usable_frame:
            tracker = sess.processor.face_trackers.get(tracker_id)
            if tracker is not None:
                sess.last_usable_bpm = bpm
                sess.last_usable_lighting = sess.lighting
                sess.last_usable_features = dict(features)
                sess.signal_times = list(tracker.times)
                sess.signal_samples = list(tracker.samples)
                sess.signal_freqs = np.array(tracker.freqs)
                sess.signal_fft = np.array(tracker.fft)
        goal = MIN_SCAN_SEC if self.model else min(7.0, sess.duration_sec)
        # Keep the last good signal across a brief missed face frame. The processor
        # clears its public arrays when a frame has no face, even though the scan
        # already contains enough valid samples to finish.
        features = sess.last_usable_features or features
        sample_times = sess.signal_times
        signal_span = sample_times[-1] - sample_times[0] if len(sample_times) > 1 else 0
        sess.enough_capture = sess.usable_seconds + 1e-6 >= goal and signal_span >= min(goal, 6.0)
        quality = scan_quality(sess.lighting, features, bpm, face_visible=tracker_id is not None,
                               enough_capture=sess.enough_capture)
        final_quality = scan_quality(sess.last_usable_lighting, features, sess.last_usable_bpm,
                                     face_visible=sess.last_usable_tracker_id is not None,
                                     enough_capture=sess.enough_capture, final=True)
        model_decision, probability = scan_decision(self.model, features, sess.last_usable_bpm, sess.duration_sec)
        ready = sess.enough_capture and final_quality["status"] == "usable"
        earliest_finish = 10.0 if self.model else sess.duration_sec
        if ready and elapsed >= earliest_finish and (self.model is None or model_decision == "finish"):
            decision = "finish"
        elif elapsed >= CAPTURE_TIMEOUT_SEC:
            decision = "retake"
        else:
            decision = "extend" if sess.enough_capture else "collect"
        sess.twin = {
            "mode": "adaptive" if self.model else "fixed",
            "decision": decision,
            "probability": probability,
            "measurements": features,
        }
        sess.completed = decision in ("finish", "retake")
        progress = 1.0 if decision == "finish" else min(0.99, sess.usable_seconds / goal)
        return {
            "status": "done" if sess.completed else "running",
            "progress": progress,
            "bpm": bpm if not quality["issues"] else 0.0,
            "heart_status": _heart_status(bpm if not quality["issues"] else 0.0),
            "twin": sess.twin,
            "quality": quality,
        }

    def finish(self, session_id: str, *, patient_id: Optional[int] = None) -> Dict[str, Any]:
        sess = self.get(session_id)
        if not sess or sess.patient_id != patient_id:
            raise KeyError("Session not found")

        bpm = sess.last_usable_bpm if sess.enough_capture else 0.0
        times = list(sess.signal_times)
        samples = list(sess.signal_samples)
        freqs_bpm = np.array(sess.signal_freqs)
        fft = np.array(sess.signal_fft)

        retake = sess.twin is not None and sess.twin["decision"] == "retake"
        quality = scan_quality(sess.last_usable_lighting, sess.twin["measurements"] if sess.twin else None, bpm,
                               face_visible=sess.last_usable_tracker_id is not None,
                               enough_capture=sess.enough_capture, final=True)
        if retake and quality["status"] == "usable":
            quality = scan_quality(sess.last_usable_lighting, None, 0.0, final=True)
        if quality["status"] == "retake":
            bpm = 0.0
        plot_png_base64 = _make_plot_png_base64(times, samples, freqs_bpm, fft) if bpm > 0 else None

        if retake:
            message = "The scan signal was too weak. Keep your face centered and retake the scan."
        elif bpm > 0:
            message = "Scan complete."
        else:
            message = "This scan did not produce a usable pulse estimate."

        payload = {
            "status": "done",
            "bpm": bpm,
            "heart_status": _heart_status(bpm),
            "message": message,
            "plot_png_base64": plot_png_base64,
            "stats": {
                "frames_processed": sess.frames,
                "duration_sec": sess.duration_sec,
                "capture_duration_sec": sess.capture_time,
                "usable_capture_sec": sess.usable_seconds,
            },
            "series": {"times": times, "samples": samples},
            "twin": sess.twin,
            "quality": quality,
        }

        return payload


sessions = SessionManager()

