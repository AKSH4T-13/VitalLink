import { NavLink } from 'react-router-dom'

const links = [
  { to: '/', label: 'Pulse scan' },
  { to: '/scan-history', label: 'Scan history' },
  { to: '/appointments', label: 'My appointments' },
]

export default function Navbar({ patient, onSignOut }) {
  return (
    <header className='flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200 sm:px-6'>
      <NavLink to='/' className='flex items-center gap-2.5 font-semibold tracking-tight text-slate-900'>
        <span className='grid size-9 place-items-center rounded-xl bg-[#132f35] text-sm font-bold text-teal-100' aria-hidden='true'>V</span>
        VitalLink
      </NavLink>
      <nav aria-label='Patient navigation' className='order-last flex w-full gap-1 sm:order-0 sm:w-auto'>
        {links.map(({ to, label }) => (
          <NavLink key={to} to={to} end className={({ isActive }) =>
            `rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-teal-50 text-teal-900' : 'text-slate-600 hover:bg-slate-50'}`
          }>{label}</NavLink>
        ))}
      </nav>
      <div className='ml-auto flex items-center gap-3 text-sm'>
        <span className='hidden max-w-36 truncate font-medium text-slate-700 md:inline'>{patient.name}</span>
        <button type='button' onClick={onSignOut} className='rounded-lg px-2 py-2 font-medium text-slate-600 hover:bg-slate-100'>
          Sign out
        </button>
      </div>
    </header>
  )
}
