/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Skeleton } from '@/components/ui/skeleton'
import { NebulaCanvas } from '@/features/home/components/nebula-canvas'
import { HERO_ONLINE_MODELS, HERO_SLIDES } from '@/features/home/constants'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'

type AuthLayoutProps = {
  children: React.ReactNode
}

export function AuthLayout({ children }: AuthLayoutProps) {
  const { t } = useTranslation()
  const { systemName, logo, loading } = useSystemConfig()
  const { status } = useStatus()
  const docsUrl = (status?.docs_link as string | undefined) || ''
  const isExternalDocs = docsUrl.startsWith('http')

  const [slide, setSlide] = useState(0)
  const [paused, setPaused] = useState(false)

  // Pause auto-rotation while the tab is hidden, like the landing hero.
  useEffect(() => {
    const onVis = () => setPaused(document.hidden)
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // Auto-rotate the hero slides every 6s; respects reduced motion.
  useEffect(() => {
    if (paused) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setInterval(
      () => setSlide((s) => (s + 1) % HERO_SLIDES.length),
      6000
    )
    return () => window.clearInterval(id)
  }, [paused, slide])

  const brandLink = (
    <Link
      to='/'
      className='flex items-center gap-2 transition-opacity hover:opacity-80'
    >
      <div className='relative h-8 w-8'>
        {loading ? (
          <Skeleton className='absolute inset-0 rounded-[8px]' />
        ) : (
          <img
            src={logo}
            alt={t('Logo')}
            className='h-8 w-8 rounded-[8px] object-contain'
          />
        )}
      </div>
      {loading ? (
        <Skeleton className='h-6 w-24' />
      ) : (
        <h1 className='text-xl font-medium'>{systemName}</h1>
      )}
    </Link>
  )

  return (
    <div className='grid min-h-svh lg:grid-cols-[1.1fr_1fr]'>
      {/* Brand panel: mirrors the landing page's teal palette and nebula canvas */}
      <aside className='relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between'>
        <div
          aria-hidden
          className='absolute inset-0 bg-gradient-to-br from-teal-50/80 to-teal-100/40 dark:from-teal-950/50 dark:to-teal-900/25'
        />
        <NebulaCanvas
          variant='hero'
          className='pointer-events-none absolute -right-24 -bottom-40 h-[700px] w-[900px] [mask-image:radial-gradient(ellipse_50%_50%_at_50%_50%,black_40%,transparent_100%)] opacity-40 [filter:saturate(.7)]'
        />

        <div className='landing-animate-fade-up relative z-10 p-8 opacity-0 sm:p-10'>
          {brandLink}
        </div>

        <div className='relative z-10 flex flex-col gap-8 px-8 pb-8 sm:px-10'>
          <div>
            <div className='landing-animate-fade-up inline-flex items-center gap-2 rounded-full border border-teal-700/15 bg-white/70 px-3.5 py-1.5 text-[13px] font-medium text-teal-800 opacity-0 backdrop-blur-sm dark:border-teal-400/20 dark:bg-teal-950/40 dark:text-teal-300'>
              <span className='relative inline-flex size-[7px] rounded-full bg-teal-700 shadow-[0_0_0_4px_rgba(15,118,110,0.16)] dark:bg-teal-400 dark:shadow-[0_0_0_4px_rgba(45,212,191,0.16)]' />
              <span>{t('Flagship Models · High-Speed Inference')}</span>
            </div>

            <h2
              className='landing-animate-fade-up mt-6 text-[clamp(2.25rem,4vw,3.25rem)] leading-[1.15] font-extrabold tracking-tight opacity-0'
              style={{ animationDelay: '60ms' }}
            >
              {t('{{name}} Launches', { name: systemName })}
              <br />
              <span
                key={HERO_SLIDES[slide].model}
                className={`landing-animate-fade-up bg-gradient-to-r bg-clip-text text-transparent opacity-0 ${HERO_SLIDES[slide].gradient}`}
                style={{ animationDelay: '160ms' }}
              >
                {HERO_SLIDES[slide].model}
              </span>
            </h2>
            <p
              key={HERO_SLIDES[slide].subtitle}
              className='landing-animate-fade-up text-muted-foreground mt-6 max-w-xl text-[17px] leading-relaxed opacity-0 md:text-lg'
              style={{ animationDelay: '220ms' }}
            >
              {t(HERO_SLIDES[slide].subtitle)}
            </p>
          </div>

          {/* Rotating flagship-model showcase, same slides as the landing hero */}
          <div
            className='flex flex-col gap-5'
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
          >
            <div className='flex items-center gap-1'>
              {HERO_SLIDES.map((s, idx) => (
                <button
                  key={s.model}
                  type='button'
                  aria-label={t('Go to slide {{n}}', { n: idx + 1 })}
                  aria-current={idx === slide}
                  onClick={() => setSlide(idx)}
                  className='group p-1'
                >
                  <span
                    className={`block h-[3px] w-9 rounded-sm transition-colors ${
                      idx === slide
                        ? 'bg-teal-700 dark:bg-teal-400'
                        : 'bg-teal-700/15 group-hover:bg-teal-700/40 dark:bg-teal-400/15 dark:group-hover:bg-teal-400/40'
                    }`}
                  />
                </button>
              ))}
            </div>

            {/* "Online now" model chips, same as the landing hero */}
            <div
              className='landing-animate-fade-up flex flex-wrap items-center gap-2.5 text-[13px] opacity-0'
              style={{ animationDelay: '140ms' }}
            >
              <span className='text-muted-foreground'>{t('Online Now:')}</span>
              {HERO_ONLINE_MODELS.map((model) => (
                <span
                  key={model.name}
                  className='text-foreground/85 inline-flex items-center gap-2 rounded-lg border border-teal-700/10 bg-white/70 px-3 py-1.5 text-[13px] font-semibold backdrop-blur-sm dark:border-teal-400/15 dark:bg-teal-950/30'
                >
                  <i
                    className='inline-block size-2 rounded-[2px]'
                    style={{ background: model.color }}
                  />
                  {model.name}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className='text-muted-foreground relative z-10 flex items-center justify-between px-8 pb-6 text-xs sm:px-10'>
          <span>
            © {new Date().getFullYear()} {systemName}
          </span>
          {docsUrl && (
            <a
              href={docsUrl}
              target={isExternalDocs ? '_blank' : undefined}
              rel={isExternalDocs ? 'noreferrer' : undefined}
              className='hover:text-foreground transition-colors'
            >
              {t('Docs')}
            </a>
          )}
        </div>
      </aside>

      {/* Form panel */}
      <div className='lg:border-border/60 relative flex min-h-svh flex-col lg:border-l'>
        <div className='absolute top-4 left-4 z-10 sm:top-8 sm:left-8 lg:hidden'>
          {brandLink}
        </div>
        <div className='container flex flex-1 items-center pt-16 sm:pt-0'>
          <div className='mx-auto flex w-full flex-col justify-center space-y-2 px-4 py-8 sm:w-[480px] sm:p-8'>
            {children}
          </div>
        </div>
      </div>
    </div>
  )
}
