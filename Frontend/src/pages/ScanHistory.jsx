import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { patientFetch } from '../api/session'
import { scanIssue } from '../api/scanInsights'

const dateLabel = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const outcomes = {
  completed: 'Completed',
  no_reading: 'No reading',
  interrupted: 'Interrupted',
  running: 'In progress',
}

export default function ScanHistory() {
  const [scans, setScans] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const controller = new AbortController()
    patientFetch('/api/heartbeat/history', { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error('Could not load scan history.')
        return response.json()
      })
      .then((rows) => { if (!controller.signal.aborted) setScans(rows) })
      .catch(() => { if (!controller.signal.aborted) setError('Could not load scan history.') })
    return () => controller.abort()
  }, [])

  return (
    <main className='mx-auto max-w-7xl px-4 pb-8'>
      <section className='rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-8'>
        <div className='flex flex-wrap items-center justify-between gap-4'>
          <h1 className='text-3xl font-semibold tracking-tight'>My scan history</h1>
          <Link to='/' className='rounded-full bg-[#152b22] px-4 py-2.5 text-sm font-semibold text-white'>Go to pulse scan</Link>
        </div>
        {error && <p role='alert' className='mt-6 text-sm text-rose-700'>{error}</p>}
        {!scans && !error && <p role='status' className='mt-6 text-sm text-slate-600'>Loading scans…</p>}
        {scans?.length === 0 && <p className='mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-600'>Your scans will appear here after you start using the pulse scanner.</p>}
        {scans?.length > 0 && (
          <ul className='mt-6 divide-y divide-slate-200'>
            {scans.map((scan) => (
              <li key={scan.id} className='flex flex-wrap items-center justify-between gap-3 py-4'>
                <div>
                  <time dateTime={scan.started_at} className='font-semibold'>{dateLabel.format(new Date(scan.started_at))}</time>
                  <p className='mt-1 text-sm text-slate-600'>
                    {outcomes[scan.outcome]}{scan.duration_sec != null && ` · ${scan.duration_sec.toFixed(1)} s`}
                    {scanIssue[scan.quality?.issues?.[0]] && ` · ${scanIssue[scan.quality.issues[0]].label}`}
                  </p>
                </div>
                <div className='text-sm font-semibold text-teal-900'>
                  {scan.bpm != null ? `${scan.bpm.toFixed(1)} BPM` : '—'}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}
