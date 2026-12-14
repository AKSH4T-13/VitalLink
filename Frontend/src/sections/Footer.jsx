import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className='mt-8 border-t border-slate-200'>
      <div className='mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-sm text-slate-600'>
        <span className='font-semibold text-slate-900'>VitalLink</span>
        <nav aria-label='Footer' className='flex gap-5'>
          <Link to='/#steps'>Scan guide</Link>
          <Link to='/#doctor'>Project team</Link>
        </nav>
      </div>
    </footer>
  )
}
