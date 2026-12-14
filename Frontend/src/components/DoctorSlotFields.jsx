import { useEffect, useState } from 'react'
import { patientFetch } from '../api/session'

const fieldClass = 'min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm disabled:bg-slate-50'
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function clinicToday() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date())
}

async function load(path, signal) {
  const response = await patientFetch(path, { signal })
  if (!response.ok) throw new Error('Could not load availability.')
  return response.json()
}

export default function DoctorSlotFields({ doctorId, day, time, onChange, fixedDoctor = false, refreshKey = 0 }) {
  const [directory, setDirectory] = useState(null)
  const [availability, setAvailability] = useState(null)
  const slotKey = doctorId && day ? `${doctorId}/${day}/${refreshKey}` : null

  useEffect(() => {
    const controller = new AbortController()
    load('/api/doctors', controller.signal)
      .then((doctors) => { if (!controller.signal.aborted) setDirectory({ doctors }) })
      .catch(() => { if (!controller.signal.aborted) setDirectory({ error: 'Could not load doctors.' }) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!slotKey) return
    const controller = new AbortController()
    load(`/api/doctors/${doctorId}/slots?day=${encodeURIComponent(day)}`, controller.signal)
      .then((slots) => { if (!controller.signal.aborted) setAvailability({ slotKey, slots }) })
      .catch(() => {
        if (!controller.signal.aborted) setAvailability({ slotKey, error: 'Could not load available times.' })
      })
    return () => controller.abort()
  }, [doctorId, day, slotKey])

  const doctor = directory?.doctors?.find((entry) => String(entry.id) === String(doctorId))
  const current = availability?.slotKey === slotKey ? availability : null
  const slots = current?.slots ?? []

  return (
    <>
      {!fixedDoctor && (
        <label className='grid gap-1.5 text-sm font-semibold'>
          Doctor
          <select className={fieldClass} value={doctorId} required
            disabled={!directory?.doctors?.length}
            onChange={(event) => onChange({ doctorId: event.target.value, day, time: '' })}>
            <option value=''>{directory?.doctors?.length ? 'Select a doctor' : 'No doctors listed'}</option>
            {directory?.doctors?.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.name} · {entry.specialty}{entry.is_demo ? ' (Demo)' : ''}</option>
            ))}
          </select>
        </label>
      )}
      {doctor && (
        <p className='text-sm text-slate-600 lg:col-span-2'>
          {doctor.weekdays.map((dayIndex) => weekdays[dayIndex]).join(', ')} · {doctor.opens_at.slice(0, 5)}–{doctor.closes_at.slice(0, 5)} IST
        </p>
      )}
      <label className='grid gap-1.5 text-sm font-semibold'>
        Appointment date
        <input type='date' className={fieldClass} value={day} min={clinicToday()} required disabled={!doctorId}
          onChange={(event) => onChange({ doctorId, day: event.target.value, time: '' })} />
      </label>
      <label className='grid gap-1.5 text-sm font-semibold'>
        Available time (IST)
        <select className={fieldClass} value={slots.includes(time) ? time : ''} required disabled={!slots.length}
          onChange={(event) => onChange({ doctorId, day, time: event.target.value })}>
          <option value=''>{slotKey && !current ? 'Loading times…' : 'Select a time'}</option>
          {slots.map((slot) => <option value={slot} key={slot}>{slot}</option>)}
        </select>
      </label>
      {directory?.error || current?.error ? (
        <p role='alert' className='text-sm text-rose-700 lg:col-span-2'>{directory?.error || current.error}</p>
      ) : directory?.doctors?.length === 0 || current?.slots?.length === 0 ? (
        <p role='status' className='text-sm text-slate-600 lg:col-span-2'>
          {directory?.doctors?.length === 0 ? 'No doctors have been added to the directory yet.' : 'No slots available on this date. Try another date.'}
        </p>
      ) : null}
    </>
  )
}
