import Navbar from './sections/Navbar'
import Hero from './sections/Hero'
import Steps from './sections/Steps'
import Doctors from './sections/Doctors'
import Footer from './sections/Footer'
import AppointmentBooking from './pages/AppointmentBooking'
import AppointmentDashboard from './pages/AppointmentDashboard'
import PatientAuth from './pages/PatientAuth'
import ScanHistory from './pages/ScanHistory'
import { clearToken, loadPatient, saveToken, sessionExpired } from './api/session'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'

function App() {
  const location = useLocation()
  const [patient, setPatient] = useState(undefined)

  useEffect(() => {
    const controller = new AbortController()
    const expire = () => setPatient(null)
    window.addEventListener(sessionExpired, expire)
    loadPatient(controller.signal)
      .then((account) => { if (!controller.signal.aborted) setPatient(account) })
      .catch(() => { if (!controller.signal.aborted) setPatient(null) })
    return () => {
      controller.abort()
      window.removeEventListener(sessionExpired, expire)
    }
  }, [])

  useEffect(() => {
    // Enable /#hash navigation to sections on the home page
    if (location.pathname !== '/') return

    if (!location.hash) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }

    const id = location.hash.replace('#', '')
    const el = document.getElementById(id)
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [location.pathname, location.hash, patient])

  if (patient === undefined) return <p className='m-8' role='status'>Checking your session…</p>
  if (!patient) return <PatientAuth onAuthenticated={({ patient: account, access_token }) => {
    saveToken(access_token)
    setPatient(account)
  }} />

  return (
    <div id='home' className='min-h-screen bg-[#f2f6f5] text-slate-900'>
      <div className='mx-auto max-w-7xl px-4 py-5'>
        <Navbar patient={patient} onSignOut={() => {
          clearToken()
          setPatient(null)
        }} />
      </div>

      <Routes>
        <Route
          path='/'
          element={
            <main className='mx-auto max-w-7xl px-4 pb-6'>
              <Hero />
              <Steps />
              <Doctors />
            </main>
          }
        />
        <Route path='/appointment' element={<AppointmentBooking patient={patient} />} />
        <Route path='/appointments' element={<AppointmentDashboard />} />
        <Route path='/scan-history' element={<ScanHistory />} />
        <Route path='*' element={<Navigate to='/' replace />} />
      </Routes>

      <Footer />
    </div>
  )
}

export default App
