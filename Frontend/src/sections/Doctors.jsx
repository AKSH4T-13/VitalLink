const TEAM = [
  { name: 'Akshay Abhishek', role: 'Team Lead' },
  { name: 'Aditya Kumar Singh', role: 'Developer' },
  { name: 'Anish Singh', role: 'Documentation' },
  { name: 'Ashutosh Anand', role: 'Literature Reviewer' },
]

export default function Doctors() {
  return (
    <section id='doctor' className='mt-9'>
      <h2 className='text-xl font-semibold tracking-tight'>Project team</h2>
      <ul className='mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        {TEAM.map(({ name, role }) => (
          <li key={name} className='flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200'>
            <span className='grid size-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-xs font-bold text-teal-900' aria-hidden='true'>
              {name.split(' ').map((part) => part[0]).slice(0, 2).join('')}
            </span>
            <div>
              <div className='text-sm font-semibold'>{name}</div>
              <div className='text-xs text-slate-600'>{role}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
