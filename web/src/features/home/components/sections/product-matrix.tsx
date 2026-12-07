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
import { useTranslation } from 'react-i18next'

import { AnimateInView } from '@/components/animate-in-view'
import { Button } from '@/components/ui/button'
import { useStatus } from '@/hooks/use-status'

/** Constellation line-art decoration used on the product cards. */
function ConstellationDeco({ variant }: { variant: 'light' | 'dark' }) {
  const fill = variant === 'light' ? '#eaf5f3' : '#0f2524'
  const stroke =
    variant === 'light' ? 'rgba(255,255,255,.95)' : 'rgba(45,212,191,.55)'
  return (
    <svg
      aria-hidden
      className='pointer-events-none absolute right-0 bottom-0 opacity-90'
      width='260'
      height='190'
      viewBox='0 0 260 190'
      fill={fill}
      stroke={stroke}
      strokeWidth='2.2'
    >
      <line x1='40' y1='150' x2='95' y2='95' />
      <line x1='95' y1='95' x2='165' y2='125' />
      <line x1='165' y1='125' x2='215' y2='55' />
      <line x1='95' y1='95' x2='130' y2='40' />
      <line x1='130' y1='40' x2='215' y2='55' />
      <line x1='165' y1='125' x2='250' y2='150' />
      <line x1='215' y1='55' x2='250' y2='150' />
      <circle cx='40' cy='150' r='6' />
      <circle cx='95' cy='95' r='8' />
      <circle cx='165' cy='125' r='6' />
      <circle cx='215' cy='55' r='9' />
      <circle cx='250' cy='150' r='7' />
      <circle cx='130' cy='40' r='5' />
    </svg>
  )
}

interface MatrixCard {
  title: string
  description: string
  cta: string
  ctaKind: 'signup' | 'docs' | 'contact'
  variant: 'light' | 'dark'
}

/** Product matrix section: 2 light cards + 3 dark cards, like the design. */
export function ProductMatrix() {
  const { t } = useTranslation()
  const { status } = useStatus()
  const docsUrl =
    (status?.docs_link as string | undefined) || 'https://docs.newapi.pro'

  const cards: MatrixCard[] = [
    {
      title: t('LLM Inference API'),
      description: t(
        'A self-built inference engine unifying chat, image, speech, and embedding models behind one API. Pay for what you use and ship the same day.'
      ),
      cta: t('Try It Now'),
      ctaKind: 'signup',
      variant: 'light',
    },
    {
      title: t('Smart Token Scheduling'),
      description: t(
        'Aggregate multiple providers and route by price and stability automatically, with unified usage, billing, and team management.'
      ),
      cta: t('Try It Now'),
      ctaKind: 'signup',
      variant: 'light',
    },
    {
      title: t('Dedicated Compute Instances'),
      description: t(
        'Reserve exclusive compute for core workloads with guaranteed concurrency and latency at predictable cost.'
      ),
      cta: t('Learn More'),
      ctaKind: 'docs',
      variant: 'dark',
    },
    {
      title: t('Inference Acceleration'),
      description: t(
        'Bring your own or open-source models — faster first tokens and higher throughput.'
      ),
      cta: t('Contact Us'),
      ctaKind: 'docs',
      variant: 'dark',
    },
    {
      title: t('Private Deployment'),
      description: t(
        'Deploy models in your own data center or cloud; data never leaves your network, delivered end to end.'
      ),
      cta: t('Learn More'),
      ctaKind: 'docs',
      variant: 'dark',
    },
  ]

  const renderCta = (card: MatrixCard, dark: boolean) => {
    const className = dark
      ? 'bg-primary text-primary-foreground hover:bg-primary/90 h-9 rounded-lg px-4 text-[13px] font-semibold'
      : 'bg-primary text-primary-foreground hover:bg-primary/90 h-11 rounded-xl px-6 text-sm font-semibold'
    const target =
      card.ctaKind === 'signup' ? '/sign-up' : docsUrl
    if (target.startsWith('http')) {
      return (
        <Button className={className} render={<a href={target} target='_blank' rel='noopener noreferrer' />}>
          {card.cta}
        </Button>
      )
    }
    return (
      <Button className={className} render={<Link to={target} />}>
        {card.cta}
      </Button>
    )
  }

  const [light1, light2, dark1, dark2, dark3] = cards

  return (
    <section className='relative z-10 px-4 pt-24 md:px-6'>
      <AnimateInView className='mx-auto max-w-7xl'>
        <div className='mb-11 text-center'>
          <h2 className='text-[26px] font-extrabold tracking-tight md:text-[34px]'>
            {t('One Platform for Every Step of Shipping AI Apps')}
          </h2>
          <p className='text-muted-foreground mt-3 text-base'>
            {t(
              'From your first model call to dedicated services for core workloads — pick where you are.'
            )}
          </p>
        </div>

        <div className='grid gap-5'>
          {/* Top row: light cards */}
          <div className='grid gap-5 md:grid-cols-2'>
            {[light1, light2].map((card) => (
              <div
                key={card.title}
                className='relative flex min-h-80 flex-col overflow-hidden rounded-2xl border border-teal-800/10 bg-gradient-to-br from-teal-50 to-cyan-50/70 p-10 md:p-12 dark:border-teal-400/10 dark:from-teal-950/40 dark:to-cyan-950/20'
              >
                <ConstellationDeco variant='light' />
                <h3 className='relative text-2xl font-bold tracking-wide md:text-3xl'>
                  {card.title}
                </h3>
                <p className='text-muted-foreground relative mt-4 max-w-[33rem] leading-relaxed'>
                  {card.description}
                </p>
                <div className='relative mt-auto pt-6'>{renderCta(card, false)}</div>
              </div>
            ))}
          </div>

          {/* Bottom row: dark cards */}
          <div className='grid gap-5 md:grid-cols-3'>
            {[dark1, dark2, dark3].map((card) => (
              <div
                key={card.title}
                className='relative flex min-h-72 flex-col overflow-hidden rounded-2xl bg-gradient-to-b from-[#10292a] to-[#0b1817] p-8 text-teal-50 dark:from-[#0d2021] dark:to-[#091312]'
              >
                <ConstellationDeco variant='dark' />
                <h3 className='relative text-[23px] font-bold'>{card.title}</h3>
                <p className='relative mt-3.5 text-sm leading-relaxed text-teal-100/70'>
                  {card.description}
                </p>
                <div className='relative mt-auto pt-6'>{renderCta(card, true)}</div>
              </div>
            ))}
          </div>
        </div>
      </AnimateInView>
    </section>
  )
}
