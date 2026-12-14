export const scanIssue = {
  dim: { label: 'Low lighting', action: 'Face a lamp or window so your forehead is evenly lit.' },
  glare: { label: 'Too much glare', action: 'Move out of direct light or use softer lighting.' },
  face_tracking: { label: 'Face tracking was inconsistent', action: 'Keep your face centered and your forehead visible.' },
  slow_capture: { label: 'Camera frames arrived too slowly', action: 'Close other apps using the camera and try again.' },
  unstable_signal: { label: 'Pulse estimate kept changing', action: 'Sit still and keep your head steady during the scan.' },
  no_pulse: { label: 'No clear pulse signal', action: 'Sit still in even lighting and try another scan.' },
  short_capture: { label: 'Too few usable frames', action: 'Keep your face centered and evenly lit from the start.' },
}
