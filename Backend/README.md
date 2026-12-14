pip install -r requirements.txt
</br>
python get_pulse.py

# Patient portal

Install dependencies from `Backend` with `python -m pip install -r requirements.txt`, then start FastAPI with `python -m uvicorn api.main:app --reload --port 8000`. Start Vite from `Frontend` with `npm run dev` and open the local URL. Create a patient account or sign in before starting a scan or booking an appointment.

The API signs two-hour JWTs. Set `JWT_SECRET` to a private, high-entropy value if you need tokens to remain valid across restarts. Without it, a new signing secret is generated at startup. On first startup the existing appointment table gains a patient ID. Historical rows without an account association remain in the database and are hidden from patient accounts.

### Doctor directory and appointments

Use the operator's command below from `Backend` to enter each verified doctor and their fixed weekly hours. Enter actual registration numbers, names and specialties, such as cardiology or general medicine. The dropdown remains empty until a doctor is added. There is no public endpoint for adding doctors.

```powershell
python add_doctor.py --registration "<registration number>" --name "<doctor name>" --specialty "<specialty>" --days mon tue wed thu fri --opens 09:00 --closes 17:00
```

Days and hours in the command are examples. Hours use IST and must start and end on a half-hour boundary. Booking and rescheduling only accept available 30-minute slots. Cancellation releases the slot and keeps the appointment in the patient's history. Existing free-text appointments remain under their original accounts. Rescheduling an older appointment requires choosing a doctor from the directory.

For a project demo, run `python seed_demo_doctors.py` from `Backend` against the local SQLite database. It inserts fictional heart-rate-related profiles with different weekly schedules. The app marks these profiles as **Demo**. Running the script again syncs specialty labels while preserving existing profile IDs and working hours.

Each patient's scan history records the attempt, date, outcome and any measured BPM. A weak signal appears as **No reading**. The database stores scan summaries and quality measurements. Camera frames and plots are only used during the scan.

The scan first requests the browser's user-facing camera so first-time users receive the normal camera-permission prompt. It then prefers a device whose label identifies it as built-in; if none can be identified, it uses the system's default user-facing camera. There is no in-app camera picker. To force a specific device, optionally set `VITE_LAPTOP_CAMERA_LABEL` in the frontend environment and restart Vite.

# Forehead pulse digital twin

The browser sends a monotonic timestamp with each sampled webcam frame. The scan API returns live measurements from the forehead signal, including face coverage, sample rate, sample timing variation, spectral peak strength and recent BPM variation. Without a trained model, the browser uses its fixed scan duration.

Live scan progress reflects usable forehead capture. The default fixed scan can finish after 12 seconds once it has enough usable samples. Adaptive mode can finish after 10 seconds if it has enough samples and the model reaches its threshold. Both modes stop capturing at 15 seconds. If capture quality is insufficient, the result shows the measured issue and a retake tip.

## Train and evaluate on recorded scans

From `Backend`, create a manifest CSV with the header `subject,split,video,reference`. Use actual recordings with at least 20 seconds of usable timeline and a timestamp-aligned reference CSV for each clip. Reference CSVs use the header `time_sec,bpm`. Align time zero with the video's first frame and provide reference BPM through the final sampled frame. Use `train` and `test` in the split column, with each subject in only one split. Paths are relative to the manifest.

Install scikit-learn for training, then run the benchmark. Choose the error tolerance and decision threshold before evaluating the test set. The values below are example experiment settings.

```powershell
python -m pip install scikit-learn
python pulse_twin_benchmark.py recordings.csv --model pulse-model.json --results pulse-results.csv --tolerance-bpm 5 --threshold 0.8
$env:PULSE_TWIN_MODEL = (Resolve-Path pulse-model.json).Path
python -m uvicorn api.main:app --reload
```

Both offline policies use the same timestamp-aware signal processor. The benchmark reports mean scan duration, accepted scans and mean absolute error among accepted scans. It writes per-scan results so coverage and error can be compared together. The replay uses recorded frame timestamps, nominal sampling cadence, browser resolution and JPEG quality. Its comparison uses the original timer-based protocol. Live capture additionally checks frame usability and applies the 15-second limit. The repository supplies no participant recordings, fitted model or measured accuracy results.
