import React, { useEffect, useMemo, useState } from 'react'
import { cancelAppointment, getAppointmentHistory, getUpcomingAppointments, rescheduleAppointment } from '../api/appointments'
import { useNavigate } from 'react-router-dom'
import DoctorSlotFields from '../components/DoctorSlotFields'

function StatusBadge({ status }) {
  const map = {
    Upcoming: 'bg-sky-50 text-sky-700 ring-sky-100',
    Completed: 'bg-emerald-50 text-emerald-700 ring-emerald-100',
    Cancelled: 'bg-rose-50 text-rose-700 ring-rose-100',
  }
  const cls = map[status] || 'bg-slate-50 text-slate-700 ring-slate-200'
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ${cls}`}>{status}</span>
}

function AppointmentCard({ appt, onCancel, onReschedule, busy }) {
  const [editing, setEditing] = useState(false)
  const [slot, setSlot] = useState({ doctorId: appt.doctor_id ?? '', day: appt.appointment_date, time: '' })
  const [refreshKey, setRefreshKey] = useState(0)

  async function submit(event) {
    event.preventDefault()
    if (!slot.time) return
    if (await onReschedule(appt.id, {
      doctor_id: Number(slot.doctorId), appointment_date: slot.day, appointment_time: slot.time,
    })) {
      setEditing(false)
    } else {
      setSlot((previous) => ({ ...previous, time: '' }))
      setRefreshKey((previous) => previous + 1)
    }
  }

  return (
    <div className='rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200'>
      <div className='flex flex-wrap items-start justify-between gap-4'>
        <div>
          <div className='text-sm font-semibold text-slate-900'>{appt.doctor || 'Any available doctor'}</div>
          <div className='mt-1 text-xs text-slate-500'>{appt.reason}</div>
          <div className='mt-3 text-sm text-slate-700'>
            <span className='font-semibold'>Date:</span> {appt.appointment_date} &nbsp;|&nbsp;{' '}
            <span className='font-semibold'>Time:</span> {appt.appointment_time}
          </div>
        </div>

        <div className='flex items-center gap-3'>
          <StatusBadge status={appt.status} />
        </div>
      </div>
      {onCancel && (
        <div className='mt-4 flex flex-wrap gap-3'>
          <button type='button' disabled={busy} onClick={() => {
            if (!editing) {
              setSlot({ doctorId: appt.doctor_id ?? '', day: appt.appointment_date, time: '' })
              setRefreshKey((previous) => previous + 1)
            }
            setEditing(!editing)
          }}
            className='rounded-full bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-900 hover:bg-teal-100 disabled:opacity-50'>
            {editing ? 'Close reschedule' : 'Reschedule'}
          </button>
          <button type='button' disabled={busy} onClick={() => onCancel(appt.id)}
            className='rounded-full px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50'>
            Cancel appointment
          </button>
        </div>
      )}
      {editing && (
        <form onSubmit={submit} className='mt-4 grid gap-3 border-t border-slate-100 pt-4 sm:grid-cols-2'>
          <DoctorSlotFields {...slot} onChange={setSlot} fixedDoctor={Boolean(appt.doctor_id)} refreshKey={refreshKey} />
          <button type='submit' disabled={busy || !slot.time} className='justify-self-start rounded-full bg-[#112b31] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 sm:col-span-2'>
            Save changes
          </button>
        </form>
      )}
    </div>
  )
}

export default function AppointmentDashboard() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [upcoming, setUpcoming] = useState([])
  const [history, setHistory] = useState([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  const filteredUpcoming = useMemo(() => {
    if (!query.trim()) return upcoming
    const q = query.toLowerCase()
    return upcoming.filter((a) => (a.reason || '').toLowerCase().includes(q) || (a.doctor || '').toLowerCase().includes(q))
  }, [query, upcoming])

  const filteredHistory = useMemo(() => {
    if (!query.trim()) return history
    const q = query.toLowerCase()
    return history.filter((a) => (a.reason || '').toLowerCase().includes(q) || (a.doctor || '').toLowerCase().includes(q))
  }, [query, history])

  async function load() {
    setLoading(true)
    setError(null)
    try {
      const [u, h] = await Promise.all([getUpcomingAppointments(), getAppointmentHistory()])
      setUpcoming(u)
      setHistory(h)
    } catch (e) {
      setError(e?.message || 'Failed to load appointments.')
    } finally {
      setLoading(false)
    }
  }

  async function saveAppointment(change, message) {
    if (busy) return false
    setBusy(true)
    setError(null)
    setNotice('')
    try {
      await change()
      await load()
      setNotice(message)
      return true
    } catch (e) {
      setError(e?.message || 'Could not update appointment.')
      return false
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  return (
    <main className='mx-auto max-w-7xl px-4 pb-8'>
      <div className='rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-8'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div>
            <h1 className='text-3xl font-semibold tracking-tight text-slate-900'>My appointments</h1>
            <p className='mt-2 text-sm text-slate-600'>View upcoming bookings and your appointment history.</p>
          </div>

          <div className='flex flex-wrap items-center gap-3'>
            <button
              onClick={() => navigate('/appointment')}
              className='rounded-full bg-[#112b31] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#20444b]'
            >
              Book an appointment
            </button>
          </div>
        </div>

        <div className='mt-6 flex flex-wrap items-center justify-between gap-3'>
          <input
            aria-label='Search appointments by doctor or reason'
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className='w-full max-w-md rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-sky-400'
            placeholder='Search by doctor or reason…'
          />
          <button
            onClick={load}
            disabled={busy || loading}
            className='rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-900 ring-1 ring-slate-300 hover:bg-slate-50'
          >
            Refresh
          </button>
        </div>

        {loading ? <div className='mt-8 text-sm font-semibold text-slate-700'>Loading…</div> : null}
        {error ? (
          <div role='alert' className='mt-8 rounded-2xl bg-rose-50 p-4 text-sm font-semibold text-rose-700 ring-1 ring-rose-100'>
            {error}
          </div>
        ) : null}
        {notice && <p role='status' className='mt-4 text-sm font-semibold text-teal-800'>{notice}</p>}

        <div className='mt-10 grid gap-10 lg:grid-cols-2'>
          <div>
            <div className='flex items-center justify-between'>
              <h2 className='text-lg font-semibold text-slate-900'>Upcoming</h2>
              <div className='text-xs text-slate-500'>{filteredUpcoming.length} item(s)</div>
            </div>
            <div className='mt-4 grid gap-4'>
              {filteredUpcoming.length ? (
                filteredUpcoming.map((a) => (
                  <AppointmentCard key={a.id} appt={a} busy={busy}
                    onCancel={(id) => saveAppointment(() => cancelAppointment(id), 'Appointment cancelled.')}
                    onReschedule={(id, changes) => saveAppointment(() => rescheduleAppointment(id, changes), 'Appointment rescheduled.')} />
                ))
              ) : (
                <div className='rounded-2xl bg-slate-50 p-5 text-sm text-slate-600 ring-1 ring-slate-200'>
                  No upcoming appointments.
                </div>
              )}
            </div>
          </div>

          <div>
            <div className='flex items-center justify-between'>
              <h2 className='text-lg font-semibold text-slate-900'>History</h2>
              <div className='text-xs text-slate-500'>{filteredHistory.length} item(s)</div>
            </div>
            <div className='mt-4 grid gap-4'>
              {filteredHistory.length ? (
                filteredHistory.map((a) => <AppointmentCard key={a.id} appt={a} />)
              ) : (
                <div className='rounded-2xl bg-slate-50 p-5 text-sm text-slate-600 ring-1 ring-slate-200'>
                  No past appointments yet.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}

