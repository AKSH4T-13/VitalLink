export default function Steps() {
  return (
    <section id='steps' className='mt-8'>
      <h2 className='text-xl font-semibold tracking-tight text-slate-900'>Before you scan</h2>
      <ul className='mt-3 grid gap-3 sm:grid-cols-3'>
        <li className='rounded-2xl bg-white p-5 text-sm text-slate-700 ring-1 ring-slate-200'>
          <strong className='mb-1 block text-slate-900'>Face the light</strong>
          Use even lighting across your forehead.
        </li>
        <li className='rounded-2xl bg-white p-5 text-sm text-slate-700 ring-1 ring-slate-200'>
          <strong className='mb-1 block text-slate-900'>Center your face</strong>
          Keep your forehead visible in the camera.
        </li>
        <li className='rounded-2xl bg-white p-5 text-sm text-slate-700 ring-1 ring-slate-200'>
          <strong className='mb-1 block text-slate-900'>Stay still</strong>
          Hold your position until the scan finishes.
        </li>
      </ul>
    </section>
  )
}
