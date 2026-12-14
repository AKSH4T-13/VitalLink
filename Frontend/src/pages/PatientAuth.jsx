import { useState } from 'react'
import { signIn } from '../api/session'
import ScanGraphic from '../components/ScanGraphic'

const inputClass = 'mt-2 w-full rounded-xl border border-[#d8ddda] bg-white px-4 py-3 text-[15px] font-normal text-[#142820] transition hover:border-[#8c9d92] focus:border-[#49725d]'

export default function PatientAuth({ onAuthenticated }) {
  const [mode, setMode] = useState('login')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const signup = mode === 'signup'

  function changeMode(next) {
    setMode(next)
    setError('')
    setShowPassword(false)
  }

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const details = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      onAuthenticated(await signIn(mode, details))
    } catch (err) {
      setError(err.message || 'Could not sign in.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className='min-h-dvh bg-[#f7f7f0] text-[#142820]'>
      <div className='mx-auto flex min-h-dvh w-full max-w-[1440px] flex-col px-5 sm:px-10 lg:px-14'>
        <header className='flex h-20 shrink-0 items-center justify-between gap-3 border-b border-[#dce2d8]'>
          <div className='flex items-center gap-3 text-xl font-bold tracking-[-0.045em]'>
            <span className='grid size-9 place-items-center rounded-xl bg-[#152b22] font-serif text-lg text-[#d8f49d]' aria-hidden='true'>V</span>
            VitalLink
          </div>
          <span className='text-sm font-medium text-[#4a6053]'>Patient portal</span>
        </header>

        <div className='grid flex-1 items-center gap-10 py-8 lg:grid-cols-[1.1fr_1fr] lg:gap-12 lg:py-10'>
          <aside className='relative isolate hidden min-h-[590px] flex-col overflow-hidden rounded-[2rem] bg-[#142c23] p-10 text-[#f5f8ef] lg:flex xl:p-13'>
            <h2 className='auth-display relative z-10 max-w-[9ch] text-[clamp(3rem,5.2vw,5.25rem)] leading-[0.98]'>
              Your pulse,<br /> <em className='font-normal text-[#d8f49d]'>in view.</em>
            </h2>
            <ScanGraphic />
            <p className='relative z-10 mt-auto max-w-[34ch] text-[15px] leading-relaxed text-[#d9e6dc]'>
              Estimate your heart rate with your laptop camera and manage your doctor appointments in one place.
            </p>
          </aside>

          <section className='mx-auto w-full max-w-[430px] py-4 sm:py-8' aria-labelledby='patient-auth-heading'>
            <div className='mb-8 grid grid-cols-2 gap-1 rounded-xl border border-[#dce2d8] bg-[#edf0e9] p-1 text-sm font-semibold' aria-label='Patient account'>
              {[['login', 'Sign in'], ['signup', 'Create account']].map(([type, label]) => (
                <button key={type} type='button' disabled={busy} aria-pressed={mode === type}
                  onClick={() => changeMode(type)}
                  className={`rounded-lg px-3 py-2.5 transition ${mode === type ? 'bg-white text-[#142820] shadow-sm' : 'text-[#4a6053] hover:bg-white/60'}`}>
                  {label}
                </button>
              ))}
            </div>
            <h1 id='patient-auth-heading' className='auth-display text-5xl leading-none tracking-[-0.045em] sm:text-[3.55rem]'>
              {signup ? 'Create an account' : 'Welcome back'}
            </h1>
            <p className='mt-3 text-sm leading-relaxed text-[#4a6053]'>
              {signup ? 'Create a patient account to start scanning and book visits.' : 'Sign in to your patient account.'}
            </p>

            <form key={mode} className='mt-7 grid gap-4' onSubmit={submit}>
              {signup && (
                <label className='text-sm font-semibold'>
                  Full name
                  <input className={inputClass} name='name' autoComplete='name' maxLength={200} required />
                </label>
              )}
              <label className='text-sm font-semibold'>
                Email address
                <input className={inputClass} name='email' type='email' autoComplete='email' maxLength={254} required />
              </label>
              <div className='relative'>
                <label htmlFor='patient-password' className='text-sm font-semibold'>Password</label>
                <input id='patient-password' className={`${inputClass} pr-17`} name='password' type={showPassword ? 'text' : 'password'}
                  autoComplete={signup ? 'new-password' : 'current-password'} minLength={8} maxLength={128} required
                  aria-describedby={signup ? 'password-hint' : undefined} />
                <button type='button' onClick={() => setShowPassword((shown) => !shown)}
                  className='absolute right-2 top-9 rounded-md px-2 py-1.5 text-xs font-bold text-[#456452] hover:bg-[#edf0e9]'
                  aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? 'Hide' : 'Show'}
                </button>
                {signup && <p id='password-hint' className='mt-2 text-xs text-[#4a6053]'>Use at least 8 characters.</p>}
              </div>
              {error && <p role='alert' className='rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800'>{error}</p>}
              <button type='submit' disabled={busy} className='mt-1 flex items-center justify-between rounded-xl bg-[#152b22] px-5 py-3.5 text-sm font-bold text-white transition hover:bg-[#254633] disabled:opacity-50'>
                {busy ? 'Please wait…' : signup ? 'Create patient account' : 'Sign in to VitalLink'}
                <span aria-hidden='true' className='text-lg leading-none text-[#d8f49d]'>→</span>
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  )
}
