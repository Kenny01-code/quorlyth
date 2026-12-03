import { useEffect, useState } from 'react'
import { Logo } from '../lib/Logo'
import '../styles/welcome-experience.css'

/** A brief, skippable opening that uses Quorlyth's warm obsidian and copper identity. */
export function Intro({ replay, onDone }: { replay: number; onDone: () => void }) {
  const [out, setOut] = useState(false)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onDone()
      return
    }
    setOut(false)
    const fadeTimer = window.setTimeout(() => setOut(true), 1850)
    const doneTimer = window.setTimeout(onDone, 2350)
    return () => {
      window.clearTimeout(fadeTimer)
      window.clearTimeout(doneTimer)
    }
  }, [replay, onDone])

  const skip = () => {
    if (out) return
    setOut(true)
    window.setTimeout(onDone, 480)
  }

  return (
    <div id="intro" className={out ? 'out' : ''} role="dialog" aria-modal="true" aria-label="Quorlyth welcome">
      <div className="ib">
        <div className="qth-intro-mark"><Logo size={138} /></div>
        <div className="wm" aria-label="Quorlyth">{'QUORLYTH'.split('').map((letter, index) => <span key={index} style={{ ['--i' as any]: index }}>{letter}</span>)}</div>
        <i className="ln" aria-hidden="true" />
        <p className="sub">An operating system for fanbases</p>
      </div>
      <button className="qth-intro-skip" type="button" autoFocus onClick={skip}>Skip intro</button>
    </div>
  )
}
