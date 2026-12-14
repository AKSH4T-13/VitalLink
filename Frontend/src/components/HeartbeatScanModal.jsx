import { patientFetch } from '../api/session'
import { scanIssue } from '../api/scanInsights'
import React, { useEffect, useMemo, useRef, useState } from 'react'

function clamp01(x) {
  return Math.max(0, Math.min(1, x))
}

function normalizeCameraLabel(label) {
  return label.replace(/\s*\([a-f\d]{4}:[a-f\d]{4}\)$/i, '').trim().toLowerCase()
}

function isLikelyBuiltInCamera(label) {
  const value = normalizeCameraLabel(label)
  if (/phone|iphone|android|droidcam|ivcam|virtual/i.test(value)) return false
  return /integrated|built[ -]?in|internal|laptop|facetime|wide vision|user facing|front camera/i.test(value)
}

function isPhoneOrVirtualCamera(label) {
  return /phone|iphone|android|droidcam|ivcam|virtual/i.test(normalizeCameraLabel(label))
}

async function openLaptopCamera(media) {
  // Open the system's user-facing camera first. This also prompts for camera
  // permission before device labels are read (labels are often blank before it).
  const defaultStream = await media.getUserMedia({ video: { facingMode: 'user' }, audio: false })
  const defaultId = defaultStream.getVideoTracks()[0]?.getSettings?.().deviceId

  try {
    const devices = (await media.enumerateDevices()).filter((device) => device.kind === 'videoinput')
    const configuredLabel = import.meta.env.VITE_LAPTOP_CAMERA_LABEL?.trim()
    const configuredCamera = configuredLabel
      ? devices.find((device) => normalizeCameraLabel(device.label) === normalizeCameraLabel(configuredLabel))
      : null
    const nonVirtualDevices = devices.filter((device) => !isPhoneOrVirtualCamera(device.label))
    const camera = configuredCamera || devices.find((device) => isLikelyBuiltInCamera(device.label)) ||
      (nonVirtualDevices.length === 1 ? nonVirtualDevices[0] : null)

    // Use a clearly identified built-in laptop camera when available. Otherwise
    // retain the browser's default user-facing camera instead of failing on a
    // device name that belongs to one specific laptop.
    if (!camera?.deviceId) {
      const defaultDevice = devices.find((device) => device.deviceId === defaultId)
      if (defaultDevice && isPhoneOrVirtualCamera(defaultDevice.label)) {
        defaultStream.getTracks().forEach((track) => track.stop())
        throw new Error('Built-in laptop camera was not identified. Check that it is enabled in Windows camera settings.')
      }
      return defaultStream
    }
    if (camera.deviceId === defaultId) return defaultStream
    try {
      const selectedStream = await media.getUserMedia({
        video: { deviceId: { exact: camera.deviceId } },
        audio: false,
      })
      defaultStream.getTracks().forEach((track) => track.stop())
      return selectedStream
    } catch {
      return defaultStream
    }
  } catch (error) {
    if (defaultStream.getTracks().every((track) => track.readyState === 'ended')) throw error
    return defaultStream
  }
}

function HeartPulse() {
  return (
    <div className='relative h-10 w-10'>
      <div className='absolute inset-0 rounded-full bg-sky-400/30 animate-ping' />
      <div className='absolute inset-1 rounded-full bg-sky-500/30' />
      <div className='absolute inset-3 rounded-full bg-sky-600' />
    </div>
  )
}

function ModalShell({ open, onClose, children }) {
  if (!open) return null
  return (
    <div className='fixed inset-0 z-50' onKeyDown={(event) => {
      if (event.key === 'Escape') onClose()
    }}>
      <div className='absolute inset-0 bg-slate-900/50 backdrop-blur-sm' onClick={onClose} />
      <div className='pointer-events-none absolute inset-0 grid place-items-center p-4'>
        <div role='dialog' aria-modal='true' aria-labelledby='heartbeat-scan-title'
          className='pointer-events-auto max-h-[calc(100dvh-2rem)] w-full max-w-4xl overflow-auto rounded-3xl bg-white shadow-2xl ring-1 ring-slate-200'>
          {children}
        </div>
      </div>
    </div>
  )
}

export default function HeartbeatScanModal({ open, onClose, onComplete, durationSec = 12 }) {
  const videoRef = useRef(null)
  const canvasRef = useRef(null)
  const streamRef = useRef(null)
  const sendTimerRef = useRef(null)
  const scanRef = useRef(null)
  const sessionIdRef = useRef(null)

  const [uiState, setUiState] = useState('idle') // idle | requesting_camera | scanning | finishing | error
  const [error, setError] = useState(null)
  const [progress, setProgress] = useState(0)
  const [liveBpm, setLiveBpm] = useState(null)
  const [captureIssue, setCaptureIssue] = useState(null)
  const [twin, setTwin] = useState(null)

  const title = useMemo(() => {
    if (uiState === 'requesting_camera') return 'Starting camera…'
    if (uiState === 'scanning') return 'Scanning your heartbeat…'
    if (uiState === 'finishing') return 'Finalizing results…'
    return 'Check Your Beats'
  }, [uiState])

  function stopCamera() {
    scanRef.current = null
    if (sendTimerRef.current) {
      window.clearInterval(sendTimerRef.current)
      sendTimerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }

  function stopScan() {
    const sid = sessionIdRef.current
    sessionIdRef.current = null
    stopCamera()
    if (sid) {
      patientFetch(`/api/heartbeat/session/${sid}`, { method: 'DELETE' }).catch(() => {})
    }
  }

  async function start() {
    stopScan()
    const scan = {}
    scanRef.current = scan
    setError(null)
    setLiveBpm(null)
    setCaptureIssue(null)
    setProgress(0)
    setTwin(null)
    setUiState('requesting_camera')

    try {
      const account = await patientFetch('/api/auth/me')
      if (scanRef.current !== scan) return
      if (!account.ok) throw new Error('Could not verify your session. Please sign in again.')

      const media = navigator.mediaDevices
      if (!media?.getUserMedia) {
        throw new Error('Camera access is unavailable here. Open this local app in Chrome or Edge.')
      }
      const stream = await openLaptopCamera(media)
      if (scanRef.current !== scan) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      streamRef.current = stream
      if (videoRef.current) {
        videoRef.current.srcObject = stream
        await videoRef.current.play()
      }
    } catch (cameraError) {
      if (scanRef.current !== scan) return
      stopCamera()
      setUiState('error')
      setError(cameraError?.name === 'NotAllowedError'
        ? 'Camera access denied. Allow camera access for this page and try again.'
        : cameraError?.name === 'NotReadableError'
          ? 'This camera is busy or blocked. Close apps using it and try again.'
          : cameraError?.message || 'Camera is unavailable.')
      return
    }

    if (scanRef.current !== scan) return
    let captureTimeout = 15
    try {
      const res = await patientFetch('/api/heartbeat/session/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ duration_sec: durationSec }),
      })
      if (!res.ok) throw new Error(await res.text())
      const data = await res.json()
      if (scanRef.current !== scan) {
        patientFetch(`/api/heartbeat/session/${data.session_id}`, { method: 'DELETE' }).catch(() => {})
        return
      }
      sessionIdRef.current = data.session_id
      captureTimeout = data.capture_timeout_sec ?? captureTimeout
    } catch (e) {
      if (scanRef.current !== scan) return
      stopCamera()
      setUiState('error')
      setError(e?.message || 'Failed to start backend scan session.')
      return
    }

    const startedAt = performance.now()
    let busy = false
    let lastVideoTime = -1
    let lastSentAt = -Infinity
    setUiState('scanning')

    // Send frames periodically.
    sendTimerRef.current = window.setInterval(async () => {
      const sid = sessionIdRef.current
      const video = videoRef.current
      const canvas = canvasRef.current
      if (!sid || busy || scanRef.current !== scan) return
      const now = performance.now()
      const elapsed = (now - startedAt) / 1000
      if (elapsed >= captureTimeout) {
        await finish()
        return
      }
      if (!video || !canvas || now - lastSentAt < 90 ||
          video.readyState < 2 || video.currentTime === lastVideoTime) return
      lastVideoTime = video.currentTime
      lastSentAt = now
      busy = true

      try {
        const w = 320
        const h = 240
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d', { willReadFrequently: false })
        ctx.drawImage(video, 0, 0, w, h)
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.7))
        if (!blob || scanRef.current !== scan) return
        const fd = new FormData()
        fd.append('frame', blob, 'frame.jpg')
        fd.append('capture_time', String(elapsed))
        const r = await patientFetch(`/api/heartbeat/session/${sid}/frame`, { method: 'POST', body: fd })
        if (!r.ok) throw new Error(await r.text())
        const out = await r.json()
        if (scanRef.current !== scan) return
        setLiveBpm(out.bpm > 0 ? out.bpm : null)
        setTwin(out.twin ?? null)
        setCaptureIssue(out.quality?.issues?.[0] ?? null)
        if (typeof out.progress === 'number') setProgress(clamp01(out.progress))

        if (out.status === 'done') {
          await finish()
        }
      } catch (e) {
        if (scanRef.current !== scan) return
        setUiState('error')
        setError(e?.message || 'Error while scanning.')
        stopScan()
      } finally {
        busy = false
      }
    }, 30)
  }

  async function finish() {
    if (uiState === 'finishing') return
    setUiState('finishing')

    const sid = sessionIdRef.current
    stopCamera()
    const finishing = {}
    scanRef.current = finishing

    if (!sid) {
      setUiState('error')
      setError('Scan session missing.')
      return
    }

    try {
      const r = await patientFetch(`/api/heartbeat/session/${sid}/finish`, { method: 'POST' })
      if (!r.ok) throw new Error(await r.text())
      const data = await r.json()
      if (scanRef.current !== finishing) return
      sessionIdRef.current = null
      onComplete?.(data)
      onClose?.()
      setUiState('idle')
    } catch (e) {
      if (scanRef.current !== finishing) return
      setUiState('error')
      setError(e?.message || 'Failed to finalize scan.')
    }
  }

  useEffect(() => {
    if (!open) {
      stopScan()
      setUiState('idle')
      setError(null)
      setProgress(0)
      setLiveBpm(null)
      setCaptureIssue(null)
      setTwin(null)
      return
    }
    start()
    return stopScan
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  return (
    <ModalShell open={open} onClose={() => {
      stopScan()
      onClose?.()
    }}>
      <div className='flex flex-col gap-0 lg:flex-row'>
        <div className='relative aspect-[4/3] min-w-0 flex-1 overflow-hidden bg-[#112b31] lg:aspect-auto'>
          <video ref={videoRef} className='absolute inset-0 h-full w-full scale-x-[-1] object-contain' playsInline muted />
          {uiState === 'scanning' && (
            <div className='scan-reticle pointer-events-none absolute left-1/2 top-1/2 h-[44%] w-[38%] -translate-1/2' aria-hidden='true' />
          )}
          <div className='pointer-events-none absolute left-5 top-5 flex items-center gap-3 rounded-2xl bg-white/10 px-4 py-3 text-white backdrop-blur'>
            <HeartPulse />
            <div>
              <div className='text-sm font-semibold'>{title}</div>
            </div>
          </div>
        </div>

        <div className='w-full p-6 lg:w-[48%]'>
          <div className='flex items-start justify-between gap-4'>
            <div>
              <h2 id='heartbeat-scan-title' className='text-2xl font-semibold tracking-tight text-slate-900'>Pulse scan</h2>
              <p className='mt-2 text-sm text-slate-600'>Keep your face well-lit and centered in the frame.</p>
            </div>
            <button
              type='button'
              autoFocus
              onClick={() => {
                stopScan()
                onClose?.()
              }}
              className='rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800'
            >
              Close
            </button>
          </div>

          {uiState === 'error' && (
            <button type='button' className='mt-3 text-sm font-semibold text-teal-800' onClick={start}>
              Retry camera
            </button>
          )}

          <div className='mt-6 rounded-2xl bg-slate-50 p-5 ring-1 ring-slate-200'>
            <div className='flex items-center justify-between gap-4'>
              <div className='text-sm font-semibold text-slate-900'>Usable capture</div>
              <div className='text-sm font-semibold text-sky-700'>{Math.round(progress * 100)}%</div>
            </div>
            <div role='progressbar' aria-label='Pulse scan progress' aria-valuenow={Math.round(progress * 100)}
              className='mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200'>
              <div className='h-full rounded-full bg-teal-600 transition-[width] duration-300' style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
            <div className='mt-4 flex flex-wrap items-center justify-between gap-3'>
              <div className='text-sm text-slate-700'>
                {uiState === 'error' ? (
                  <span role='alert' className='font-semibold text-rose-700'>{error}</span>
                ) : captureIssue && scanIssue[captureIssue] ? (
                  <span role='status'><strong>{scanIssue[captureIssue].label}.</strong> {scanIssue[captureIssue].action}</span>
                ) : (
                  <span>
                    {twin?.decision === 'extend'
                      ? 'Collecting more signal. Please stay still.'
                      : 'Scanning your heartbeat… Stay still for best results.'}
                  </span>
                )}
              </div>

              <div className='rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-900 ring-1 ring-slate-200'>
                {liveBpm ? `${liveBpm.toFixed(1)} BPM` : '— BPM'}
              </div>
            </div>

            {twin && (
              <div className='mt-2 text-xs text-slate-500'>
                {Math.round(twin.measurements.face_fraction * 100)}% of frames tracked
                {' · '}
                {twin.measurements.sample_rate.toFixed(1)} samples/s
              </div>
            )}
          </div>

        </div>
      </div>

      <canvas ref={canvasRef} className='hidden' />
    </ModalShell>
  )
}

