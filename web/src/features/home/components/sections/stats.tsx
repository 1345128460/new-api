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
import { useTranslation } from 'react-i18next'

interface CounterProps {
  end: number
  suffix?: string
  prefix?: string
  decimals?: number
}

function Counter(props: CounterProps) {
  const { end, suffix = '', prefix = '', decimals = 0, duration = 1600 } = props
  const ref = useRef<HTMLSpanElement>(null)
  const startedRef = useRef(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const format = (v: number) =>
      decimals > 0 ? v.toFixed(decimals) : Math.round(v).toLocaleString()

    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    if (mq.matches) {
      el.textContent = `${prefix}${format(end)}${suffix}`
      return
    }

    let raf = 0
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || startedRef.current) return
        startedRef.current = true
        const start = performance.now()
        const step = (now: number) => {
          const progress = Math.min((now - start) / duration, 1)
          const eased = 1 - Math.pow(1 - progress, 3)
          el.textContent = `${prefix}${format(eased * end)}${suffix}`
          if (progress < 1) raf = requestAnimationFrame(step)
        }
        raf = requestAnimationFrame(step)
        observer.unobserve(el)
      },
      { threshold: 0.5 }
    )
    observer.observe(el)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(raf)
    }
  }, [end, prefix, suffix, decimals, duration])

  return (
    <span ref={ref} className='tabular-nums'>
      {prefix}0{suffix}
    </span>
  )
}

interface StatsProps {
  className?: string
}

interface StatItem {
  value: number
  prefix?: string
  suffix?: string
  decimals?: number
  label: string
  text?: string
}

/** Floating stat card overlapping the hero bottom, like the design. */
export function Stats(_props: StatsProps) {
  const { t } = useTranslation()

  const stats: StatItem[] = [
    { value: 60, suffix: '+', label: t('Mainstream LLMs') },
    {
      value: 200,
      prefix: '< ',
      suffix: 'ms',
      label: t('Avg First-Token Latency'),
    },
    { value: 99.95, decimals: 2, suffix: '%', label: t('Service Availability') },
    { value: 0, text: 'OpenAI', label: t('OpenAI-Compatible API') },
  ]

  return (
    <div className='relative z-20 mx-auto -mt-8 max-w-7xl px-4 md:px-6'>
      <div className='border-border/60 bg-border/60 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border shadow-[0_18px_40px_-20px_rgba(13,59,56,0.25)] md:grid-cols-4'>
        {stats.map((s) => (
          <div
            key={s.label}
            className='bg-card flex flex-col items-center justify-center px-6 py-7 text-center'
          >
            <span className='text-[28px] leading-none font-extrabold tracking-tight md:text-[32px]'>
              {s.text ? (
                s.text
              ) : (
                <Counter
                  end={s.value}
                  prefix={s.prefix}
                  suffix={s.suffix}
                  decimals={s.decimals}
                />
              )}
            </span>
            <span className='text-muted-foreground mt-2.5 text-sm'>
              {s.label}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
