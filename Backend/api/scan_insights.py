"""Screening rules for webcam capture quality, independent of the fitted twin."""

import cv2
import numpy as np


def exposure(frame, tracker=None):
    height, width = frame.shape[:2]
    if tracker is None:
        region = frame[height // 4:3 * height // 4, width // 4:3 * width // 4]
    else:
        x, y, w, h = tracker.get_subface_coord(0.5, 0.18, 0.25, 0.15)
        region = frame[max(0, y):min(height, y + h), max(0, x):min(width, x + w)]
    if not region.size:
        return "unknown"
    gray = cv2.cvtColor(region, cv2.COLOR_BGR2GRAY)
    if np.median(gray) < 45:
        return "dim"
    if np.mean(gray >= 245) >= 0.25:
        return "glare"
    return "adequate" if tracker is not None else "unknown"


def scan_quality(lighting, measurements, bpm, *, face_visible=True, enough_capture=True, final=False):
    issues = []
    if lighting in ("dim", "glare"):
        issues.append(lighting)
    if not face_visible:
        issues.append("face_tracking")
    if final and not enough_capture:
        issues.append("short_capture")
    if final and measurements is not None:
        if measurements["sample_rate"] < max(2.5, bpm / 60 * 2.0) and measurements["sample_count"] > 1:
            issues.append("slow_capture")
        if bpm > 0 and measurements["bpm_variation"] > 15:
            issues.append("unstable_signal")
    if final and bpm <= 0 and not issues:
        issues.append("no_pulse")
    return {"lighting": lighting, "issues": issues, "status": "retake" if final and issues else
            "needs_adjustment" if issues else "usable" if final else "collecting"}
