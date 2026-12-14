"""Train and evaluate adaptive stopping with timestamp-aligned reference recordings."""

import argparse
import csv
import json
from pathlib import Path

import cv2
import numpy as np

from api.pulse_twin import (
    FEATURES, FRAME_INTERVAL_SEC, MAX_SCAN_SEC, MIN_SCAN_SEC,
    QualityModel, ScanMeasurements, scan_decision,
)
from lib.processors import findFaceGetPulse


def read_csv(path):
    with path.open(newline="", encoding="utf-8-sig") as source:
        return list(csv.DictReader(source))


def replay(video_path, reference_path):
    reference = read_csv(reference_path)
    times = np.array([float(row["time_sec"]) for row in reference])
    bpms = np.array([float(row["bpm"]) for row in reference])
    if (len(times) < 2 or not np.isfinite(times).all() or not np.isfinite(bpms).all()
            or np.any(np.diff(times) <= 0) or np.any(bpms <= 0) or times[0] > 0):
        raise ValueError(f"Invalid synchronized pulse reference: {reference_path}")

    video = cv2.VideoCapture(str(video_path))
    try:
        if not video.isOpened():
            raise ValueError(f"Cannot open video: {video_path}")
        processor = findFaceGetPulse(bpm_limits=[50, 180], data_spike_limit=2500.0, face_detector_smoothness=10.0)
        processor.find_faces = False
        measured = ScanMeasurements()
        rows = []
        first_time = None
        previous_time = -1.0
        next_sample = FRAME_INTERVAL_SEC
        while True:
            ok, frame = video.read()
            if not ok:
                raise ValueError(f"Need a complete {MAX_SCAN_SEC:g}-second scan in {video_path}")
            timestamp = video.get(cv2.CAP_PROP_POS_MSEC) / 1000
            if first_time is None:
                first_time = timestamp
            elapsed = timestamp - first_time
            if elapsed <= previous_time:
                raise ValueError(f"Video decoder did not provide increasing frame timestamps: {video_path}")
            previous_time = elapsed
            if elapsed + 1e-7 < next_sample:
                continue
            next_sample = (int((elapsed + 1e-7) / FRAME_INTERVAL_SEC) + 1) * FRAME_INTERVAL_SEC
            frame = cv2.resize(frame, (320, 240))
            ok, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
            if not ok:
                raise ValueError(f"JPEG encoding failed: {video_path}")
            processor.frame_in = cv2.imdecode(jpeg, cv2.IMREAD_COLOR)
            processor.run(0, capture_time=elapsed)
            features = measured.update(processor, elapsed)
            if elapsed >= MIN_SCAN_SEC - 1e-7:
                if elapsed > times[-1]:
                    raise ValueError(f"Pulse reference ends before the scan: {reference_path}")
                start = processor.times[0] if processor.times else 0.0
                # Compare against reference samples across the same signal window.
                interior = (times > start) & (times < elapsed)
                grid = np.r_[start, times[interior], elapsed]
                pulse = np.interp(grid, times, bpms)
                reference_bpm = float(np.average(
                    (pulse[:-1] + pulse[1:]) / 2, weights=np.diff(grid),
                )) if elapsed > start else float(pulse[-1])
                rows.append((features, float(processor.bpm), reference_bpm))
            if elapsed >= MAX_SCAN_SEC:
                return rows
    finally:
        video.release()


def train(scans, tolerance, threshold, output):
    from sklearn.linear_model import LogisticRegression
    from sklearn.preprocessing import StandardScaler

    features, labels = [], []
    for _, rows in scans:
        next_checkpoint = MIN_SCAN_SEC
        for values, bpm, reference in rows:
            if values["elapsed_sec"] < next_checkpoint:
                continue
            next_checkpoint += 1
            if bpm > 0:
                features.append([values[key] for key in FEATURES])
                labels.append(int(abs(bpm - reference) <= tolerance))
    if len(set(labels)) < 2:
        raise ValueError("Training requires measured examples both within and outside the BPM tolerance.")
    scaler = StandardScaler()
    classifier = LogisticRegression().fit(scaler.fit_transform(features), labels)
    output.write_text(json.dumps({
        "version": 1, "features": FEATURES, "mean": scaler.mean_.tolist(),
        "scale": scaler.scale_.tolist(), "weights": classifier.coef_[0].tolist(),
        "bias": float(classifier.intercept_[0]), "threshold": threshold,
        "tolerance_bpm": tolerance,
    }, indent=2), encoding="utf-8")


def evaluate(scans, model, output):
    results = []
    for clip, rows in scans:
        for policy, selected_model in (("fixed_12s", None), ("adaptive", model)):
            for measurements, bpm, reference in rows:
                decision, probability = scan_decision(selected_model, measurements, bpm, 12.0)
                if decision in ("finish", "retake"):
                    accepted = decision == "finish" and bpm > 0
                    results.append({
                        "subject": clip["subject"], "video": clip["video"], "policy": policy,
                        "duration_sec": measurements["elapsed_sec"], "accepted": accepted,
                        "bpm": bpm if accepted else None, "reference_bpm": reference,
                        "absolute_error_bpm": abs(bpm - reference) if accepted else None,
                        "predicted_probability": probability,
                    })
                    break
    with output.open("w", newline="", encoding="utf-8") as destination:
        writer = csv.DictWriter(destination, fieldnames=list(results[0]))
        writer.writeheader()
        writer.writerows(results)
    for policy in ("fixed_12s", "adaptive"):
        subset = [row for row in results if row["policy"] == policy]
        errors = [row["absolute_error_bpm"] for row in subset if row["accepted"]]
        mae = f"{np.mean(errors):.2f} BPM" if errors else "unavailable"
        print(f"{policy}: mean duration {np.mean([row['duration_sec'] for row in subset]):.2f}s, "
              f"accepted {len(errors)}/{len(subset)}, accepted-scan MAE {mae}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("manifest", type=Path)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--results", type=Path, required=True)
    parser.add_argument("--tolerance-bpm", type=float, required=True)
    parser.add_argument("--threshold", type=float, required=True)
    args = parser.parse_args()
    if not np.isfinite(args.tolerance_bpm) or args.tolerance_bpm <= 0 or not 0 < args.threshold < 1:
        parser.error("BPM tolerance must be positive and threshold must be between 0 and 1.")
    if args.model.resolve() == args.results.resolve() or any(
        path.resolve() == args.manifest.resolve() for path in (args.model, args.results)
    ):
        parser.error("Manifest, model and results must have distinct paths.")
    clips = read_csv(args.manifest)
    split_by_subject = {}
    for clip in clips:
        subject, split = clip["subject"].strip(), clip["split"].strip()
        if not subject or split not in ("train", "test"):
            parser.error("Each recording needs a subject ID and train or test split.")
        if split_by_subject.setdefault(subject, split) != split:
            parser.error(f"Subject {subject} occurs in both splits.")
        clip["subject"], clip["split"] = subject, split
    if set(split_by_subject.values()) != {"train", "test"}:
        parser.error("Provide both training and held-out test recordings.")
    root = args.manifest.parent
    output_paths = {args.model.resolve(), args.results.resolve()}
    if any((root / clip[key]).resolve() in output_paths for clip in clips for key in ("video", "reference")):
        parser.error("Model and results must have paths distinct from the input recordings and references.")
    scans = [(clip, replay(root / clip["video"], root / clip["reference"])) for clip in clips]
    train([(clip, rows) for clip, rows in scans if clip["split"] == "train"],
          args.tolerance_bpm, args.threshold, args.model)
    evaluate([(clip, rows) for clip, rows in scans if clip["split"] == "test"],
             QualityModel.load(args.model), args.results)


if __name__ == "__main__":
    main()
