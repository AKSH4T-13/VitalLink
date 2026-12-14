import { useState } from 'react'
import DoctorSlotFields from '../components/DoctorSlotFields'
import { createAppointment } from '../api/appointments'
import { useNavigate } from 'react-router-dom'

export default function AppointmentBooking({ patient }) {
  const navigate = useNavigate()

  const [form, setForm] = useState({
    full_name: patient.name,
    phone: '',
    email: patient.email,
    reason: '',
  })
  const [slot, setSlot] = useState({ doctorId: '', day: '', time: '' })
  const [refreshKey, setRefreshKey] = useState(0)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)

  function update(key, value) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  function validate() {
    if (!form.full_name.trim()) return 'Full Name is required.'
    if (!form.phone.trim()) return 'Phone Number is required.'
    if (!form.reason.trim()) return 'Reason for Visit is required.'
    if (!slot.doctorId) return 'Select a doctor.'
    if (!slot.day) return 'Appointment Date is required.'
    if (!slot.time) return 'Appointment Time is required.'

    // Basic phone sanity
    const digits = form.phone.replace(/\D/g, '')
    if (digits.length < 10) return 'Phone Number looks invalid.'

    return null
  }

  async function onSubmit(e) {
    e.preventDefault()
    setError(null)

    const msg = validate()
    if (msg) {
      setError(msg)
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        reason: form.reason.trim(),
        doctor_id: Number(slot.doctorId),
        appointment_date: slot.day,
        appointment_time: slot.time,
      }
      const created = await createAppointment(payload)
      navigate('/appointments', { state: { createdId: created.id } })
    } catch (e2) {
      if (e2.status === 409) {
        setSlot((previous) => ({ ...previous, time: '' }))
        setRefreshKey((previous) => previous + 1)
      }
      setError(e2?.message || 'Failed to submit appointment.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className='mx-auto max-w-7xl px-4 pb-8'>
      <div className='rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-8'>
        <div className='flex flex-wrap items-end justify-between gap-4'>
          <div>
            <h1 className='text-3xl font-semibold tracking-tight text-slate-900'>Book an appointment</h1>
            <p className='mt-2 text-sm text-slate-600'>Enter your visit details and choose a date and time.</p>
          </div>
          <button
            type='button'
            onClick={() => navigate('/')}
            className='rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800'
          >
            Back to Home
          </button>
        </div>

        <form onSubmit={onSubmit} className='mt-8 grid gap-5 lg:grid-cols-2'>
          <label className='grid gap-2'>
            <span className='text-sm font-semibold text-slate-900'>Full Name *</span>
            <input
              value={form.full_name}
              onChange={(e) => update('full_name', e.target.value)}
              className='rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-sky-400'
              placeholder='Your full name'
              autoComplete='name'
            />
          </label>

          <label className='grid gap-2'>
            <span className='text-sm font-semibold text-slate-900'>Phone Number *</span>
            <input
              value={form.phone}
              onChange={(e) => update('phone', e.target.value)}
              className='rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-sky-400'
              placeholder='10-digit phone'
              autoComplete='tel'
            />
          </label>

          <label className='grid gap-2'>
            <span className='text-sm font-semibold text-slate-900'>Email (optional)</span>
            <input
              value={form.email}
              onChange={(e) => update('email', e.target.value)}
              type='email'
              className='rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-sky-400'
              placeholder='you@example.com'
              autoComplete='email'
            />
          </label>

          <label className='grid gap-2 lg:col-span-2'>
            <span className='text-sm font-semibold text-slate-900'>Reason for Visit *</span>
            <textarea
              value={form.reason}
              onChange={(e) => update('reason', e.target.value)}
              className='min-h-28 rounded-2xl bg-white px-4 py-3 text-sm ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-sky-400'
              placeholder='Describe your symptoms or reason'
            />
          </label>

          <DoctorSlotFields {...slot} onChange={setSlot} refreshKey={refreshKey} />

          {error ? (
            <div className='lg:col-span-2 rounded-2xl bg-rose-50 p-4 text-sm font-semibold text-rose-700 ring-1 ring-rose-100'>
              {error}
            </div>
          ) : null}

          <div className='lg:col-span-2 flex items-center justify-end gap-3'>
            <button
              type='submit'
              disabled={submitting || !slot.time}
              className='rounded-full bg-sky-500 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-sky-600 disabled:cursor-not-allowed disabled:opacity-60'
            >
              {submitting ? 'Submitting…' : 'Submit Appointment'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

