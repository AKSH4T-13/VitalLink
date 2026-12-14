import { patientFetch } from './session'

async function appointmentError(response) {
  const body = await response.json().catch(() => null)
  const error = new Error(typeof body?.detail === 'string' ? body.detail : `Appointment request failed (${response.status}).`)
  error.status = response.status
  return error
}

export async function createAppointment(payload) {
  const res = await patientFetch('/api/appointments', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })

  if (!res.ok) {
    throw await appointmentError(res)
  }

  return await res.json()
}

export async function getAppointments() {
  const res = await patientFetch('/api/appointments')
  if (!res.ok) throw new Error(`Request failed (${res.status})`)
  return await res.json()
}

export async function getUpcomingAppointments() {
  const res = await patientFetch('/api/appointments/upcoming')
  if (!res.ok) throw new Error(`Request failed (${res.status})`)
  return await res.json()
}

export async function getAppointmentHistory() {
  const res = await patientFetch('/api/appointments/history')
  if (!res.ok) throw new Error(`Request failed (${res.status})`)
  return await res.json()
}

export async function cancelAppointment(id) {
  const res = await patientFetch(`/api/appointments/${id}/cancel`, { method: 'PATCH' })
  if (!res.ok) {
    throw await appointmentError(res)
  }
  return await res.json()
}

export async function rescheduleAppointment(id, payload) {
  const res = await patientFetch(`/api/appointments/${id}/reschedule`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (!res.ok) {
    throw await appointmentError(res)
  }
  return await res.json()
}

