/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of
the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useEffect, useRef } from 'react'

/**
 * 1:1 port of the landing design's nebula canvas script (pages/index.html),
 * with a light dynamic layer on top: ~10% of the stars twinkle (omitted from
 * the baked base and redrawn each frame) and light pulses travel along the
 * constellation lines. Everything else renders exactly like the design.
 */
type NebulaOptions = {
  seed: number
  arms: number
  cx: number
  cy: number
  size: number
  clouds: number
  blur: number
  alpha: number
  dust: number
  stars: number
  nodes: number
  core: string
  pal: string[]
}

interface TwinkleStar {
  x: number
  y: number
  s: number
  alpha: number
  phase: number
  freq: number
}

function rng(seed: number): () => number {
  return function () {
    seed = (seed * 1664525 + 1013904223) % 4294967296
    return seed / 4294967296
  }
}

interface NebulaMeta {
  twinkleStars: TwinkleStar[]
  nodes: [number, number][]
  pairs: [number, number][]
}

function softNebula(cv: HTMLCanvasElement, opt: NebulaOptions): NebulaMeta {
  const W = cv.clientWidth
  const H = cv.clientHeight
  const dpr = window.devicePixelRatio || 1
  cv.width = W * dpr
  cv.height = H * dpr
  const c = cv.getContext('2d')
  const meta: NebulaMeta = { twinkleStars: [], nodes: [], pairs: [] }
  if (!c) return meta
  c.scale(dpr, dpr)
  const r = rng(opt.seed)
  const pal = opt.pal
  const arms: { ang: number; curl: number; len: number }[] = []
  for (let a = 0; a < opt.arms; a++) {
    arms.push({
      ang: r() * Math.PI * 2,
      curl: 0.8 + r() * 1.4,
      len: 0.6 + r() * 0.5,
    })
  }
  const cx = W * opt.cx
  const cy = H * opt.cy
  const R = Math.min(W, H) * opt.size
  function pt(): [number, number, number] {
    const a = arms[Math.floor(r() * arms.length)]
    const t = Math.pow(r(), 0.8) * a.len
    const th = a.ang + t * a.curl * 2
    const sp = R * (0.12 + 0.25 * t) * (r() - 0.5) * 2
    return [
      cx + Math.cos(th) * t * R + sp * Math.cos(th + 1.57),
      cy + Math.sin(th) * t * R * 0.72 + sp * Math.sin(th + 1.57),
      t,
    ]
  }
  c.filter = `blur(${opt.blur}px)`
  for (let i = 0; i < opt.clouds; i++) {
    const [x, y, t] = pt()
    const rad = R * (0.08 + r() * 0.26) * (1.2 - t * 0.5)
    const col = pal[Math.floor(r() * pal.length)]
    const g = c.createRadialGradient(x, y, 0, x, y, rad)
    g.addColorStop(
      0,
      col.replace('A', (opt.alpha * (0.6 + r() * 0.8)).toFixed(3))
    )
    g.addColorStop(1, col.replace('A', '0'))
    c.fillStyle = g
    c.beginPath()
    c.arc(x, y, rad, 0, 7)
    c.fill()
  }
  if (opt.dust) {
    c.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < opt.dust; i++) {
      const [x, y] = pt()
      const rad = R * (0.03 + r() * 0.08)
      const g = c.createRadialGradient(x, y, 0, x, y, rad)
      g.addColorStop(0, 'rgba(0,0,0,.35)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.beginPath()
      c.arc(x, y, rad, 0, 7)
      c.fill()
    }
    c.globalCompositeOperation = 'source-over'
  }
  c.filter = 'blur(6px)'
  const core = c.createRadialGradient(cx, cy, 0, cx, cy, R * 0.32)
  core.addColorStop(0, 'rgba(255,255,255,.95)')
  core.addColorStop(0.25, opt.core)
  core.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = core
  c.beginPath()
  c.arc(cx, cy, R * 0.32, 0, 7)
  c.fill()
  c.filter = 'none'
  // Every 10th star becomes a twinkler: it is NOT baked into the base (the
  // random sequence is untouched) and is redrawn each frame instead.
  for (let i = 0; i < opt.stars; i++) {
    const [x, y] = r() < 0.75 ? pt() : [r() * W, r() * H]
    const s = r() < 0.04 ? 1.8 : r() * 1.1 + 0.3
    const alpha = 0.35 + r() * 0.65
    if (i % 10 === 9) {
      meta.twinkleStars.push({
        x,
        y,
        s,
        alpha,
        phase: (i * 2.399963) % (Math.PI * 2),
        freq: 0.6 + ((alpha * 7) % 1.6),
      })
      continue
    }
    c.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`
    c.beginPath()
    c.arc(x, y, s, 0, 7)
    c.fill()
    if (s > 1.6) {
      c.strokeStyle = 'rgba(255,255,255,.5)'
      c.lineWidth = 0.6
      c.beginPath()
      c.moveTo(x - 6, y)
      c.lineTo(x + 6, y)
      c.moveTo(x, y - 6)
      c.lineTo(x, y + 6)
      c.stroke()
    }
  }
  const nodes: [number, number][] = []
  let guard = 0
  while (nodes.length < opt.nodes && guard++ < 2000) {
    const [x, y] = pt()
    if (nodes.every((n) => Math.hypot(n[0] - x, n[1] - y) > R * 0.16)) {
      nodes.push([x, y])
    }
  }
  c.lineWidth = 1
  const seen = new Set<string>()
  nodes.forEach((n, i) => {
    nodes
      .map((m, j) => [Math.hypot(m[0] - n[0], m[1] - n[1]), j] as const)
      .filter((e) => e[1] !== i)
      .sort((a, b) => a[0] - b[0])
      .slice(0, 2)
      .forEach(([, j]) => {
        const k = `${Math.min(i, j)}-${Math.max(i, j)}`
        if (seen.has(k)) {
          return
        }
        seen.add(k)
        meta.pairs.push([i, j])
        const m = nodes[j]
        const g = c.createLinearGradient(n[0], n[1], m[0], m[1])
        g.addColorStop(0, 'rgba(255,255,255,.8)')
        g.addColorStop(0.5, 'rgba(255,255,255,.3)')
        g.addColorStop(1, 'rgba(255,255,255,.8)')
        c.strokeStyle = g
        c.beginPath()
        c.moveTo(n[0], n[1])
        c.lineTo(m[0], m[1])
        c.stroke()
      })
  })
  meta.nodes = nodes
  nodes.forEach((n, i) => {
    const big = i % 4 === 0
    c.fillStyle = 'rgba(255,255,255,.22)'
    c.beginPath()
    c.arc(n[0], n[1], big ? 9 : 6, 0, 7)
    c.fill()
    c.fillStyle = '#fff'
    c.beginPath()
    c.arc(n[0], n[1], big ? 3.4 : 2.4, 0, 7)
    c.fill()
  })
  return meta
}

const HERO_OPTIONS: NebulaOptions = {
  seed: 7,
  arms: 3,
  cx: 0.56,
  cy: 0.5,
  size: 0.62,
  clouds: 520,
  blur: 14,
  alpha: 0.12,
  dust: 60,
  stars: 520,
  nodes: 15,
  core: 'rgba(178,240,228,.75)',
  pal: [
    'rgba(15,118,110,A)',
    'rgba(13,148,136,A)',
    'rgba(14,116,144,A)',
    'rgba(8,145,178,A)',
    'rgba(45,212,191,A)',
    'rgba(30,70,90,A)',
    'rgba(17,94,89,A)',
    'rgba(217,119,6,A)',
  ],
}

const BAND_OPTIONS: NebulaOptions = {
  seed: 21,
  arms: 2,
  cx: 0.6,
  cy: 0.5,
  size: 0.9,
  clouds: 260,
  blur: 12,
  alpha: 0.14,
  dust: 20,
  stars: 260,
  nodes: 8,
  core: 'rgba(252,211,77,.35)',
  pal: [
    'rgba(45,212,191,A)',
    'rgba(94,234,212,A)',
    'rgba(34,211,238,A)',
    'rgba(251,191,36,A)',
  ],
}

/** One independent light pulse travelling a line from start to end. */
interface PulseRunnerState {
  /** Pair index currently being travelled, -1 when idle. */
  line: number
  /** Traversal start time in seconds, -1 before the first pick. */
  startedAt: number
}

const PULSE_TRAVEL = 2.2
const PULSE_RUNNERS = 4

/**
 * Dynamic overlay: twinkling stars and light pulses travelling along the
 * baked constellation lines.
 */
function drawDynamic(
  ctx: CanvasRenderingContext2D,
  meta: NebulaMeta,
  t: number,
  runners: PulseRunnerState[]
): void {
  for (const st of meta.twinkleStars) {
    const tw = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(t * st.freq + st.phase))
    const a = st.alpha * tw
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(2)})`
    ctx.beginPath()
    ctx.arc(st.x, st.y, st.s, 0, 7)
    ctx.fill()
    if (st.s > 1.6) {
      ctx.strokeStyle = `rgba(255,255,255,${(a * 0.5).toFixed(2)})`
      ctx.lineWidth = 0.6
      ctx.beginPath()
      ctx.moveTo(st.x - 6, st.y)
      ctx.lineTo(st.x + 6, st.y)
      ctx.moveTo(st.x, st.y - 6)
      ctx.lineTo(st.x, st.y + 6)
      ctx.stroke()
    }
  }
  // Light pulses: 3-4 lines carry a pulse at any moment. Each runner travels
  // one random line from start to end; busy lines are excluded when picking,
  // so a line never carries more than one dot.
  const N = meta.pairs.length
  if (N === 0) return
  const taken = new Set<number>()
  for (let r = 0; r < PULSE_RUNNERS; r++) {
    const rs = runners[r]
    if (rs.line >= 0 && t - rs.startedAt >= PULSE_TRAVEL) {
      rs.line = -1
    }
    if (rs.line < 0) {
      const free: number[] = []
      for (let l = 0; l < N; l++) {
        if (!taken.has(l)) free.push(l)
      }
      if (free.length === 0) continue
      rs.line = free[Math.floor(Math.random() * free.length)]
      // Stagger the first picks so the runners desynchronize.
      rs.startedAt =
        rs.startedAt < 0 ? t - (r * PULSE_TRAVEL) / PULSE_RUNNERS : t
    }
    taken.add(rs.line)
  }
  for (const rs of runners) {
    if (rs.line < 0) continue
    const [i, j] = meta.pairs[rs.line]
    const n = meta.nodes[i]
    const m = meta.nodes[j]
    const prog = Math.min((t - rs.startedAt) / PULSE_TRAVEL, 1)
    const x = n[0] + (m[0] - n[0]) * prog
    const y = n[1] + (m[1] - n[1]) * prog
    ctx.fillStyle = 'rgba(255,255,255,.95)'
    ctx.beginPath()
    ctx.arc(x, y, 2.4, 0, 7)
    ctx.fill()
  }
}

interface NebulaCanvasProps {
  variant: 'hero' | 'band'
  className?: string
  /** Enable twinkle/pulse animation (default true). */
  animated?: boolean
}

/**
 * Paints the design's nebula exactly as the static base, then (unless
 * reduced-motion is preferred) runs a 30fps loop that blits the base and
 * overlays twinkling stars and line pulses. Paused off-screen / on hidden
 * tabs.
 */
export function NebulaCanvas(props: NebulaCanvasProps) {
  const ref = useRef<HTMLCanvasElement>(null)
  const animated = props.animated !== false

  useEffect(() => {
    const cv = ref.current
    if (!cv) return
    const reduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches

    let teardown: (() => void) | undefined
    let sizeObserver: ResizeObserver | undefined

    const setup = () => {
      const meta = softNebula(
        cv,
        props.variant === 'hero' ? HERO_OPTIONS : BAND_OPTIONS
      )
      const ctx = cv.getContext('2d')
      if (!ctx || !animated || reduced) return

      const W = cv.clientWidth
      const H = cv.clientHeight
      if (!W || !H) return
      // Snapshot the just-painted design base for per-frame blitting.
      const layer = document.createElement('canvas')
      layer.width = cv.width
      layer.height = cv.height
      layer.getContext('2d')?.drawImage(cv, 0, 0)

      let raf = 0
      let last = 0
      let running = false
      let inView = true
      let tabVisible = !document.hidden
      const runners: PulseRunnerState[] = Array.from(
        { length: PULSE_RUNNERS },
        () => ({ line: -1, startedAt: -1 })
      )

      const frame = (now: number) => {
        raf = 0
        if (now - last < 33) {
          raf = requestAnimationFrame(frame)
          return
        }
        last = now
        ctx.clearRect(0, 0, W, H)
        ctx.drawImage(layer, 0, 0, W, H)
        drawDynamic(ctx, meta, now / 1000, runners)
        if (running) raf = requestAnimationFrame(frame)
      }
      const start = () => {
        if (running || !inView || !tabVisible) return
        running = true
        raf = requestAnimationFrame(frame)
      }
      const stop = () => {
        running = false
        if (raf) {
          cancelAnimationFrame(raf)
          raf = 0
        }
      }

      const visibilityObserver = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting
        if (inView) start()
        else stop()
      })
      visibilityObserver.observe(cv)
      const onVisibility = () => {
        tabVisible = !document.hidden
        if (tabVisible) start()
        else stop()
      }
      document.addEventListener('visibilitychange', onVisibility)

      start()

      teardown = () => {
        stop()
        visibilityObserver.disconnect()
        document.removeEventListener('visibilitychange', onVisibility)
      }
    }

    if (cv.clientWidth && cv.clientHeight) {
      setup()
    } else {
      // Hidden at mount (e.g. display:none): a zero-size canvas cannot be
      // painted or blitted, so wait for a real size first.
      sizeObserver = new ResizeObserver(() => {
        if (cv.clientWidth && cv.clientHeight) {
          sizeObserver?.disconnect()
          sizeObserver = undefined
          setup()
        }
      })
      sizeObserver.observe(cv)
    }

    return () => {
      sizeObserver?.disconnect()
      teardown?.()
    }
  }, [props.variant, animated])

  return <canvas ref={ref} aria-hidden className={props.className} />
}
