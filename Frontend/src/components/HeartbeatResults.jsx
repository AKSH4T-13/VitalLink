import { scanIssue } from '../api/scanInsights'

const adultPulseReference = 'https://www.heart.org/en/health-topics/high-blood-pressure/the-facts-about-high-blood-pressure/all-about-heart-rate-pulse'

function describePulse(bpm) {
  if (bpm < 60) return 'If you were resting, this estimate is below the typical adult range. Fitness and some medicines can lower resting pulse.'
  if (bpm > 100) return 'If you were resting, this estimate is above the typical adult range. Recent activity or stress can raise your pulse temporarily.'
  return 'If you were resting, this estimate falls within the typical adult range of 60–100 BPM.'
}

export default function HeartbeatResults({ result, onRetake }) {
  if (!result) return null

  const bpm = result.bpm > 0 ? result.bpm : null
  const issues = (result.quality?.issues ?? []).map((id) => scanIssue[id]).filter(Boolean)
  const tracked = result.twin?.measurements?.face_fraction
  const lighting = result.quality?.lighting
  const outsideRange = bpm != null && (bpm < 60 || bpm > 100)

  return (
    <section className='mt-6 rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-8' aria-labelledby='pulse-result-title'>
      <div className='flex flex-wrap items-center justify-between gap-4'>
        <div>
          <h2 id='pulse-result-title' className='text-2xl font-semibold tracking-tight'>{bpm == null ? 'A clearer scan is needed' : 'Your pulse estimate'}</h2>
          <p className='mt-1 text-sm text-slate-600'>{bpm == null ? 'This scan did not produce a usable pulse estimate.' : 'Measured from changes in your forehead on camera.'}</p>
        </div>
        {bpm != null && (
          <div className='rounded-2xl bg-[#152b22] px-5 py-3 text-white'>
            <span className='text-3xl font-semibold tabular-nums'>{bpm.toFixed(1)}</span>
            <span className='ml-2 text-sm text-[#d8f49d]'>BPM</span>
          </div>
        )}
      </div>

      <div className='mt-5 grid gap-3 sm:grid-cols-2'>
        {bpm != null && (
          <div className='rounded-2xl bg-[#f2f6f5] p-4 text-sm leading-relaxed text-slate-700'>
            <h3 className='mb-1 font-semibold text-slate-900'>What it means</h3>
            <p>{describePulse(bpm)}</p>
            {outsideRange && <p className='mt-2'>Try another scan after resting. If it stays outside your usual range while resting, discuss your readings with a clinician.</p>}
            <a className='mt-2 inline-block text-xs font-semibold text-teal-800 underline' href={adultPulseReference}>American Heart Association pulse guide</a>
          </div>
        )}
        <div className='rounded-2xl border border-slate-200 p-4 text-sm text-slate-700'>
          <h3 className='mb-1 font-semibold text-slate-900'>Scan conditions</h3>
          {lighting === 'adequate' && <p>Lighting looked adequate.</p>}
          {lighting === 'unknown' && <p>Lighting could not be assessed reliably.</p>}
          {typeof tracked === 'number' && <p>Your face was tracked in {Math.round(tracked * 100)}% of frames.</p>}
          {issues.length > 0 && (
            <ul className='mt-2 space-y-2'>
              {issues.map(({ label, action }) => <li key={label}><strong>{label}.</strong> {action}</li>)}
            </ul>
          )}
          {bpm == null && !issues.length && <p>Keep your face centered and try again in even lighting.</p>}
        </div>
      </div>
      <div className='mt-4 flex flex-wrap items-center justify-between gap-3'>
        <p className='max-w-lg text-xs text-slate-600'>The webcam estimates pulse rate only. Heart rhythm, blood pressure and oxygen levels require separate measurements.</p>
        {bpm == null && <button type='button' onClick={onRetake} className='rounded-full bg-[#152b22] px-4 py-2 text-sm font-semibold text-white'>Retake scan</button>}
      </div>

      {result.plot_png_base64 && (
        <details className='mt-4 rounded-2xl border border-slate-200 p-4'>
          <summary className='cursor-pointer text-sm font-semibold text-slate-800'>View camera signal plot</summary>
          <img src={`data:image/png;base64,${result.plot_png_base64}`} alt='Forehead intensity and pulse frequency plots' className='mt-3 w-full' />
        </details>
      )}
    </section>
  )
}
