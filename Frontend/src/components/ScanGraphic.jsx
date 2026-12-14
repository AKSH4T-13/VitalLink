export default function ScanGraphic() {
  return (
    <div className='scan-graphic' aria-hidden='true'>
      <div className='scan-orbit scan-orbit-outer' />
      <div className='scan-orbit scan-orbit-middle' />
      <div className='scan-orbit scan-orbit-inner' />
      <div className='scan-graphic-frame scan-reticle' />
      <div className='scan-graphic-beam' />
    </div>
  )
}
