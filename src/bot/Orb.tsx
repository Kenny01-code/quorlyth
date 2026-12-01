import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { RobotApi } from './Robot'

type OrbRendererModule = typeof import('./orb3d')
let orbRendererPromise: Promise<OrbRendererModule> | null = null

/** Warm the lazy Three.js chunk before a user opens Live Talk. */
export function preloadOrbRenderer(): Promise<OrbRendererModule> {
  if (!orbRendererPromise) {
    orbRendererPromise = import('./orb3d').catch(error => {
      orbRendererPromise = null
      throw error
    })
  }
  return orbRendererPromise
}

/** High-end Three.js voice orb. It shares RobotApi so live voice actions stay in sync. */
export const Orb = forwardRef<RobotApi | null, { theme?: string; calm?: boolean; drag?: boolean; defer?: boolean; active?: boolean; onReady?: () => void }>(function Orb({ theme = 'burnished', calm, drag, defer = false, active = true, onReady }, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const apiRef = useRef<RobotApi | null>(null)
  const pendingApiCallsRef = useRef<Map<string, unknown[]>>(new Map())
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const activeRef = useRef(active)
  const themeRef = useRef(theme)
  const calmRef = useRef(calm)
  const dragRef = useRef(drag)
  activeRef.current = active
  themeRef.current = theme
  calmRef.current = calm
  dragRef.current = drag
  const [state, setState] = useState<'loading' | 'ok' | 'fail'>('loading')
  const [attempt, setAttempt] = useState(0)

  useImperativeHandle(ref, () => new Proxy({} as RobotApi, {
    get: (_target, key: string) => (...args: unknown[]) => {
      const api = apiRef.current as any
      if (typeof api?.[key] === 'function') return api[key](...args)
      // Keep the last requested state per control while the WebGL chunk is loading.
      // Audio can begin before Three.js; its animation command must not be lost.
      pendingApiCallsRef.current.set(key, args)
    },
  }), [])

  useEffect(() => {
    setState('loading')
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    let dispose: (() => void) | null = null
    let deferTimer: number | null = null

    const initialize = () => {
      if (cancelled) return
      void preloadOrbRenderer().then(({ orb3d }) => {
        if (cancelled) return
        try {
          const orb = orb3d(canvas, {
            drag: !!dragRef.current,
            theme: themeRef.current,
            onerror: () => { if (!cancelled) setState('fail') },
            onready: () => {
              if (cancelled) return
              setState('ok')
              onReadyRef.current?.()
            },
          })
          if (cancelled) { orb.dispose(); return }
          apiRef.current = orb as RobotApi
          orb.active(activeRef.current)
          orb.calm(!!calmRef.current)
          for (const [method, args] of pendingApiCallsRef.current) {
            const action = (orb as any)[method]
            if (typeof action === 'function') action(...args)
          }
          pendingApiCallsRef.current.clear()
          dispose = () => {
            orb.dispose()
            if (apiRef.current === (orb as RobotApi)) apiRef.current = null
          }
        } catch {
          if (!cancelled) setState('fail')
        }
      }).catch(() => { if (!cancelled) setState('fail') })
    }

    // The voice controls remain interactive before the WebGL chunk is requested.
    if (defer) deferTimer = window.setTimeout(initialize, 220)
    else initialize()

    return () => {
      cancelled = true
      if (deferTimer !== null) window.clearTimeout(deferTimer)
      dispose?.()
    }
  }, [attempt, defer])

  useEffect(() => { apiRef.current?.theme(theme) }, [theme])
  useEffect(() => { apiRef.current?.calm(!!calm) }, [calm])
  useEffect(() => { apiRef.current?.active(active) }, [active])

  return (
    <>
      <div className={state === 'ok' ? 'qbot-orb-fallback is-ready' : 'qbot-orb-fallback'} aria-hidden="true" />
      <canvas ref={canvasRef} aria-label="QuorlythBot animated voice orb" role="img" />
      {state === 'fail' && (
        <button
          className="qbot-orb-retry"
          type="button"
          aria-label="Retry the voice orb renderer"
          onClick={() => setAttempt(value => value + 1)}
        />
      )}
    </>
  )
})
