"""Shared scan measurements and stopping policy for live capture and video replay."""

import json
import os
from collections import deque
from dataclasses import dataclass
from pathlib import Path

import numpy as np

FEATURES = (
    "elapsed_sec", "face_fraction", "sample_count", "sample_rate",
    "frame_gap_variation", "peak_fraction", "bpm_variation",
)
MIN_SCAN_SEC = 8.0
MAX_SCAN_SEC = 20.0
FRAME_INTERVAL_SEC = 0.1


class ScanMeasurements:
    def __init__(self):
        self.frames = 0
        self.face_frames = 0
        self.recent_bpm = deque()
        self.tracker_id = None

    def update(self, processor, elapsed):
        self.frames += 1
        tracker_id = processor.active_tracker_id
        if tracker_id is not None:
            self.face_frames += 1
        if tracker_id != self.tracker_id:
            self.recent_bpm.clear()
            self.tracker_id = tracker_id
        if processor.bpm > 0:
            self.recent_bpm.append((elapsed, float(processor.bpm)))
        while self.recent_bpm and self.recent_bpm[0][0] < elapsed - 3:
            self.recent_bpm.popleft()

        gaps = np.diff(processor.times)
        mean_gap = float(np.mean(gaps)) if gaps.size else 0.0
        spectrum = processor.fft
        total = float(np.sum(spectrum))
        return {
            "elapsed_sec": elapsed,
            "face_fraction": self.face_frames / self.frames,
            "sample_count": len(processor.times),
            "sample_rate": 1 / mean_gap if mean_gap else 0.0,
            "frame_gap_variation": float(np.std(gaps)) / mean_gap if mean_gap else 0.0,
            "peak_fraction": float(np.max(spectrum)) / total if total and processor.bpm > 0 else 0.0,
            "bpm_variation": float(np.std([bpm for _, bpm in self.recent_bpm])) if self.recent_bpm else 0.0,
        }


@dataclass(frozen=True)
class QualityModel:
    mean: np.ndarray
    scale: np.ndarray
    weights: np.ndarray
    bias: float
    threshold: float

    @classmethod
    def load(cls, path):
        artifact = json.loads(Path(path).read_text(encoding="utf-8"))
        if artifact["version"] != 1 or tuple(artifact["features"]) != FEATURES:
            raise ValueError("Incompatible pulse twin model")
        mean, scale, weights = (np.asarray(artifact[key], dtype=float) for key in ("mean", "scale", "weights"))
        if any(values.shape != (len(FEATURES),) or not np.isfinite(values).all() for values in (mean, scale, weights)):
            raise ValueError("Invalid pulse twin coefficients")
        bias, threshold = float(artifact["bias"]), float(artifact["threshold"])
        if not np.isfinite(bias) or not 0 < threshold < 1 or np.any(scale <= 0):
            raise ValueError("Invalid pulse twin model settings")
        return cls(mean, scale, weights, bias, threshold)

    def probability(self, measurements):
        values = np.array([measurements[key] for key in FEATURES])
        score = (values - self.mean) / self.scale @ self.weights + self.bias
        return float(1 / (1 + np.exp(-np.clip(score, -50, 50))))


def scan_decision(model, measurements, bpm, fixed_duration):
    elapsed = measurements["elapsed_sec"]
    if model is None:
        return ("finish" if elapsed >= fixed_duration else "collect"), None
    if elapsed < MIN_SCAN_SEC:
        return "collect", None
    probability = model.probability(measurements) if bpm > 0 else None
    if probability is not None and probability >= model.threshold:
        return "finish", probability
    if elapsed >= MAX_SCAN_SEC:
        return "retake", probability
    return "extend", probability


def configured_model():
    path = os.getenv("PULSE_TWIN_MODEL")
    return QualityModel.load(path) if path else None
