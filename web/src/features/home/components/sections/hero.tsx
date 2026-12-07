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
import { Link } from '@tanstack/react-router'
import { ArrowRight, BookOpen } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'
import { useSystemConfig } from '@/hooks/use-system-config'

import { HERO_ONLINE_MODELS, HERO_SLIDES } from '../../constants'
import { NebulaCanvas } from '../nebula-canvas'

interface HeroProps {
  className?: string
  isAuthenticated?: boolean
}

export function Hero(props: HeroProps) {
  const { t } = useTranslation()
  const { status } = useStatus()
  const { systemName } = useSystemConfig()
  const docsUrl =
    (status?.docs_link as string | undefined) || 'https://docs.newapi.pro'
  const isExternalDocs = docsUrl.startsWith('http')
  const [slide, setSlide] = useState(0)
  const [paused, setPaused] = useState(false)

  // Pause auto-rotation while the tab is hidden.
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

  return (
    <section className='relative isolate overflow-hidden'>
      <div
        aria-hidden
        className='pointer-events-none absolute top-0 left-0 size-full bg-gradient-to-br from-teal-50/60 to-transparent dark:from-teal-950/20 dark:to-transparent'
      />

      <div className='relative mx-auto grid min-h-[38rem] max-w-7xl grid-cols-1 items-center gap-10 px-4 pt-10 pb-16 md:px-6 lg:grid-cols-12 lg:pt-12'>
        {/* Nebula canvas background, like the design hero */}
        {/* Design-exact #neb: fixed 900x700, offset right -40 / top -30,
            anchored to the centered content container (as in the design) */}
        <NebulaCanvas
          variant='hero'
          className='pointer-events-none -z-10 absolute top-[-30px] right-[-40px] h-[700px] w-[900px] opacity-40 [mask-image:radial-gradient(ellipse_50%_50%_at_50%_50%,black_40%,transparent_100%)] [filter:saturate(.7)]'
        />
        <div
          className='flex flex-col items-start text-left lg:col-span-7'
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
        >
          {/* Kicker badge */}
          <div className='landing-animate-fade-up inline-flex items-center gap-2 rounded-full border border-teal-700/15 bg-white/70 px-3.5 py-1.5 text-[13px] font-medium text-teal-800 opacity-0 backdrop-blur-sm dark:border-teal-400/20 dark:bg-teal-950/40 dark:text-teal-300'>
            <span className='bg-teal-700 shadow-[0_0_0_4px_rgba(15,118,110,0.16)] relative inline-flex size-[7px] rounded-full dark:bg-teal-400 dark:shadow-[0_0_0_4px_rgba(45,212,191,0.16)]' />
            <span>{t('Flagship Models · High-Speed Inference')}</span>
          </div>

          <h1
            className='landing-animate-fade-up mt-6 text-[clamp(2.5rem,5vw,3.875rem)] leading-[1.15] font-extrabold tracking-tight opacity-0'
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
          </h1>

          <p
            key={HERO_SLIDES[slide].subtitle}
            className='landing-animate-fade-up text-muted-foreground mt-6 max-w-xl text-[17px] leading-relaxed opacity-0 md:text-lg'
            style={{ animationDelay: '220ms' }}
          >
            {t(HERO_SLIDES[slide].subtitle)}
          </p>

          <div
            className='landing-animate-fade-up mt-9 flex flex-wrap items-center gap-3.5 opacity-0'
            style={{ animationDelay: '180ms' }}
          >
            <Button
              size='lg'
              className='group h-14 rounded-xl bg-gradient-to-r from-[#0a1f1e] via-[#0d3b38] to-[#0f766e] px-8 text-lg font-bold text-white shadow-[0_14px_30px_-12px_rgba(13,59,56,0.6)] hover:brightness-110 dark:from-teal-900 dark:via-teal-800 dark:to-teal-600'
              render={
                <Link to={props.isAuthenticated ? '/playground' : '/sign-up'} />
              }
            >
              {t('Try It Now')}
              <ArrowRight className='ml-2 size-5 transition-transform duration-200 group-hover:translate-x-0.5' />
            </Button>
            <Button
              variant='outline'
              className='border-teal-700/20 hover:border-teal-700/40 hover:bg-teal-50/60 h-14 rounded-xl bg-white/80 px-7 text-base font-semibold text-teal-900 backdrop-blur-sm dark:border-teal-400/25 dark:bg-teal-950/30 dark:text-teal-200 dark:hover:bg-teal-900/40'
              render={
                isExternalDocs ? (
                  <a href={docsUrl} target='_blank' rel='noopener noreferrer' />
                ) : (
                  <Link to={docsUrl} />
                )
              }
            >
              <BookOpen className='mr-1.5 size-4' />
              {t('View API Docs')}
            </Button>
          </div>

          {/* "Online now" model chips */}
          <div
            className='landing-animate-fade-up mt-9 flex flex-wrap items-center gap-2.5 text-[13px] opacity-0'
            style={{ animationDelay: '240ms' }}
          >
            <span className='text-muted-foreground'>{t('Online Now:')}</span>
            {HERO_ONLINE_MODELS.map((model) => (
              <span
                key={model.name}
                className='border-teal-700/10 inline-flex items-center gap-2 rounded-lg border bg-white/70 px-3 py-1.5 text-[13px] font-semibold text-foreground/85 backdrop-blur-sm dark:border-teal-400/15 dark:bg-teal-950/30'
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

      {/* Carousel indicator dots, like the design (above the stats overlap) */}
      <div className='absolute bottom-20 left-1/2 hidden -translate-x-1/2 items-center gap-0.5 md:flex'>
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
    </section>
  )
}
