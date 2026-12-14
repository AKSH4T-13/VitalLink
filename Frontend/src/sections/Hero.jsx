import { useState } from 'react'
import { Link } from 'react-router-dom'
import HeartbeatScanModal from '../components/HeartbeatScanModal'
import HeartbeatResults from '../components/HeartbeatResults'
import ScanGraphic from '../components/ScanGraphic'

export default function Hero() {
  const [scanOpen, setScanOpen] = useState(false)
  const [scanResult, setScanResult] = useState(null)

  return (
    <>
      <section className='grid gap-7 rounded-[2rem] bg-[#112b31] p-4 text-white sm:p-6 lg:grid-cols-2 lg:gap-8'>
        <div className='self-center px-3 py-6 sm:px-7 sm:py-12'>
          <h1 className='max-w-xl text-4xl font-semibold leading-[1.06] tracking-[-0.045em] sm:text-6xl'>
            Check your pulse <span className='text-[#a8efdc]'>without contact.</span>
          </h1>
          <p className='mt-5 max-w-sm leading-relaxed text-slate-200'>
            Look at your laptop camera to estimate your heart rate from subtle changes in your forehead.
          </p>
          <div className='mt-7 flex flex-wrap items-center gap-3'>
            <button
              type='button'
              onClick={() => {
                setScanResult(null)
                setScanOpen(true)
              }}
              className='rounded-full bg-[#a8efdc] px-5 py-3 text-sm font-bold text-[#112b31] hover:bg-teal-100'
            >
              Start pulse scan
            </button>
            <Link to='/appointment' className='rounded-full border border-white/35 px-5 py-3 text-sm font-semibold hover:bg-white/10'>
              Book an appointment
            </Link>
          </div>
        </div>
        <div className='relative isolate hidden min-h-80 overflow-hidden rounded-[1.5rem] border border-white/10 bg-[#142c23] lg:block'>
          <ScanGraphic />
        </div>
      </section>

      <HeartbeatResults result={scanResult} onRetake={() => {
        setScanResult(null)
        setScanOpen(true)
      }} />
      <HeartbeatScanModal open={scanOpen} onClose={() => setScanOpen(false)} onComplete={setScanResult} />
    </>
  )
}
