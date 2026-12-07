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

import { NebulaCanvas } from '../nebula-canvas'

interface CTAProps {
  className?: string
  isAuthenticated?: boolean
}

/** Dark gradient CTA band with a nebula backdrop, like the design. */
export function CTA(props: CTAProps) {
  const { t } = useTranslation()

  if (props.isAuthenticated) {
    return null
  }

  return (
    <section className='relative z-10 px-4 pt-24 pb-28 md:px-6'>
      <AnimateInView
        className='relative mx-auto flex max-w-7xl flex-col items-start justify-between gap-8 overflow-hidden rounded-3xl bg-gradient-to-r from-[#06201e] via-[#0b3b38] to-[#0f766e] px-10 py-14 text-white md:flex-row md:items-center md:px-16 md:py-16'
        animation='scale-in'
      >
        {/* Design-exact #neb2: fixed 640px wide, full height */}
        <NebulaCanvas
          variant='band'
          animated={false}
          className='pointer-events-none absolute top-0 right-0 h-full w-[640px] opacity-90'
        />
        <div className='relative'>
          <h2 className='text-[26px] font-extrabold tracking-tight md:text-[34px]'>
            {t('Start Building Your AI App Today')}
          </h2>
          <p className='mt-2.5 text-base text-white/85'>
            {t('Free trial credits on sign-up — flagship models included')}
          </p>
        </div>
        <Button
          className='relative h-12 rounded-xl bg-white px-8 text-base font-bold text-[#0d3b38] hover:bg-teal-50'
          render={<Link to='/sign-up' />}
        >
          {t('Sign Up Free')}
        </Button>
      </AnimateInView>
    </section>
  )
}
