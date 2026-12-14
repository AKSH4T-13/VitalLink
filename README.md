# VitalLink

### Webcam-based pulse scans and patient appointment management

VitalLink is a patient portal for estimating pulse from subtle forehead colour changes captured by a laptop webcam. Patients can review scan history, see capture-quality guidance, and book appointments with heart-care specialists.

> **Research prototype:** VitalLink is not a medical device. A webcam pulse estimate is not a diagnosis and does not measure blood pressure, oxygen saturation, or heart rhythm. Do not use it for emergencies or treatment decisions.

![React](https://img.shields.io/badge/React-19-149eca?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646cff?logo=vite&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-API-009688?logo=fastapi&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776ab?logo=python&logoColor=white)
![OpenCV](https://img.shields.io/badge/OpenCV-4.x-5c3ee8?logo=opencv&logoColor=white)

---

## Contents

- [What it does](#what-it-does)
- [How a scan works](#how-a-scan-works)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Doctor directory and demo data](#doctor-directory-and-demo-data)
- [API overview](#api-overview)
- [Digital twin and research workflow](#digital-twin-and-research-workflow)
- [Project layout](#project-layout)
- [Troubleshooting](#troubleshooting)
- [Limitations and privacy](#limitations-and-privacy)

## What it does

- **Patient accounts:** Sign up and sign in with JWT-based authentication.
- **Forehead pulse scan:** Use the configured laptop webcam; scans are available after login.
- **Capture feedback:** See scan progress and guidance for lighting, face tracking, and signal quality.
- **Scan history:** Review saved scan attempts, outcomes, and available BPM estimates.
- **Heart-care directory:** Browse cardiology-related doctors and their available appointment times.
- **Appointment management:** Book, view, cancel, or reschedule appointments. Patient records are scoped to the signed-in account, and a doctor cannot be double-booked for the same slot.
- **Digital-twin measurements:** Inspect frame coverage, sample rate, timing variation, signal peak strength, and recent BPM variation during a scan.

The doctor directory starts empty. Demo profiles are optional and are labelled **Demo** in the app.

## How a scan works

```mermaid
flowchart LR
    A[Laptop webcam] --> B[Browser samples frames]
    B --> C[FastAPI session]
    C --> D[OpenCV face tracking]
    D --> E[Forehead region]
    E --> F[Colour signal over time]
    F --> G[Windowing and FFT]
    G --> H[BPM estimate and quality feedback]
    H --> I[Patient scan history]
```

1. The browser requests the configured laptop camera and sends timestamped image frames to the local API.
2. OpenCV detects and tracks a face, then the processor samples the forehead region.
3. The signal is detrended and windowed; a frequency peak in the supported pulse band is converted to an estimated BPM.
4. The scan service evaluates usable capture and signal quality. If the signal is insufficient, it returns a retake reason instead of inventing a reading.

The camera feed is processed for the active scan. The database stores scan summaries and quality information, not the raw webcam frames.

## Technology

| Area | Stack |
| --- | --- |
| Web app | React 19, Vite 8, React Router, Tailwind CSS 4 |
| API | FastAPI, Pydantic, Uvicorn |
| Persistence | SQLite, SQLAlchemy |
| Authentication | JWT bearer tokens, password hashing |
| Vision and signal processing | OpenCV 4, NumPy, FFT, Matplotlib |
| Scan quality | Timestamp-aware capture measurements and an optional trained adaptive stopping model |

## Run locally

You need Python 3.10 or newer, Node.js with npm, and a laptop webcam. Open the app at `localhost` in Chrome or Edge and allow camera access.

### 1. Start the backend

In PowerShell, from the repository root:

```powershell
cd Backend
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn api.main:app --reload --host 127.0.0.1 --port 8000
```

The API documentation is at [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs), and its health endpoint is [http://127.0.0.1:8000/health](http://127.0.0.1:8000/health).

### 2. Start the frontend

Open a second terminal at the repository root:

```powershell
cd Frontend
npm ci
npm run dev
```

Open the local URL printed by Vite, usually [http://localhost:5173](http://localhost:5173). Create a patient account or sign in before scanning or booking appointments.

### Camera access

The scan requests the browser's user-facing camera, then prefers a camera whose device label identifies it as built-in. If the browser does not expose a recognizable built-in camera, it uses the system's default user-facing camera. The app has no camera picker. On first use, the browser prompts for camera permission.

If a deployment needs a specific camera, optionally set `Frontend/.env.local` to its exact browser device label:

```dotenv
VITE_LAPTOP_CAMERA_LABEL=Your laptop camera label
```

Restart Vite after changing the label. Allow camera access for the local site in browser settings; if device names are hidden before permission is granted, allow access and retry.

### JWT secret for development

For a stable login across backend restarts, set a private secret in the same PowerShell terminal before starting Uvicorn:

```powershell
$env:JWT_SECRET = (py -3 -c "import secrets; print(secrets.token_urlsafe(48))")
```

Without `JWT_SECRET`, the API creates a temporary signing secret at startup, so existing tokens stop working after a restart. Never commit a real secret to Git.

The default SQLite database is `Backend/app.db`; it is created or updated when the API starts.

## Doctor directory and demo data

### Add demo profiles

For a local presentation, open a terminal at `Backend` and run:

```powershell
.\.venv\Scripts\python.exe seed_demo_doctors.py
```

This opt-in script adds 11 fictional, heart-care-related profiles with different weekly schedules. They are clearly marked as demo profiles and should not be presented as real clinicians.

### Add a clinic doctor

An operator can add a verified directory entry and its weekly working hours:

```powershell
.\.venv\Scripts\python.exe add_doctor.py `
  --registration "REGISTRATION-ID" `
  --name "Doctor Name" `
  --specialty "Cardiology" `
  --days mon tue wed thu fri `
  --opens 09:00 `
  --closes 17:00
```

Replace the example details with the clinic's actual information. Hours use IST and must align to 30-minute boundaries. Appointment slots are 30 minutes; availability is checked by the API and a database constraint protects against overlapping bookings.

## API overview

Interactive request schemas are available at `/docs` while the backend is running.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/auth/signup` | Create a patient account |
| `POST` | `/api/auth/login` | Sign in and receive a JWT |
| `GET` | `/api/auth/me` | Get the signed-in patient |
| `POST` | `/api/heartbeat/session/start` | Start an authenticated scan |
| `POST` | `/api/heartbeat/session/{id}/frame` | Submit a timestamped camera frame |
| `POST` | `/api/heartbeat/session/{id}/finish` | Finalize and save the scan summary |
| `DELETE` | `/api/heartbeat/session/{id}` | Stop an active scan |
| `GET` | `/api/heartbeat/history` | List the patient's scan history |
| `GET` | `/api/doctors` | List the doctor directory |
| `GET` | `/api/doctors/{id}/slots?day=YYYY-MM-DD` | List available 30-minute slots |
| `POST` | `/api/appointments` | Book an appointment |
| `GET` | `/api/appointments`, `/upcoming`, `/history` | View patient appointments |
| `PATCH` | `/api/appointments/{id}/cancel` | Cancel an appointment |
| `PATCH` | `/api/appointments/{id}/reschedule` | Reschedule an appointment |

Except for signup, login, and health checks, patient API routes require a valid bearer token.

## Digital twin and research workflow

Each scan produces timestamped measurements describing capture and signal quality. If a trained quality classifier is explicitly configured through `PULSE_TWIN_MODEL`, the scan can use an adaptive stopping decision. No trained model, participant recordings, or clinical accuracy claims are bundled with this repository; without a model, the API uses its fixed scan policy.

For offline experiments and benchmark instructions, see [Backend/README.md](Backend/README.md) and `Backend/pulse_twin_benchmark.py`. Research evaluations should use consented recordings and a time-aligned reference, keep participants separated between training and test splits, and report both accepted-scan coverage and BPM error.

## Project layout

```text
.
├── Backend/
│   ├── api/                  # Auth, scans, quality, doctors, appointments
│   ├── lib/                  # Face tracking and pulse signal processor
│   ├── tests/                # Backend checks
│   ├── add_doctor.py         # Add a clinic doctor and work schedule
│   ├── seed_demo_doctors.py  # Optional fictional demo directory
│   ├── pulse_twin_benchmark.py
│   └── requirements.txt
├── Frontend/
│   ├── src/api/              # API clients and authentication
│   ├── src/components/       # Scan, results, and appointment controls
│   ├── src/pages/            # Authentication, history, appointments
│   └── src/sections/         # Portal and landing-page sections
└── README.md
```

## Troubleshooting

| Issue | What to check |
| --- | --- |
| `Address already in use` on port `8000` or `5173` | Stop the other server with `Ctrl+C`, or configure an unused port and update the Vite API proxy if needed. |
| `CascadeClassifier` missing or scan session returns `500` | Install backend dependencies from `Backend` with `.\.venv\Scripts\python.exe -m pip install -r requirements.txt`; OpenCV 5 is not supported by this project. |
| Camera unavailable | Use `localhost` in Chrome or Edge, allow the browser camera prompt, close other camera apps, and check the OS default camera or optional `VITE_LAPTOP_CAMERA_LABEL` override. |
| Doctor dropdown is empty | Run the optional demo seed command or add the clinic's verified doctors. |
| Login expires after backend restart | Set a stable `JWT_SECRET` before starting the API and sign in again. |
| Scan requests a retake | Follow the displayed lighting, centering, or capture-quality hint and retry while sitting still. |

## Limitations and privacy

- The BPM is an experimental webcam estimate, not an ECG or clinical measurement.
- The prototype does not measure blood pressure, oxygen saturation, or diagnose an arrhythmia.
- Results depend on lighting, camera frame rate, face position, motion, and skin-signal quality.
- Do not use real patient data in a public demo. The local SQLite database can contain account, scan-summary, and appointment records; protect it and keep it out of public commits.
- Demo doctor entries are fictional. Clinic listings must be supplied and checked by the deploying organization.

---

**VitalLink — webcam-based pulse screening and patient appointment management.**
