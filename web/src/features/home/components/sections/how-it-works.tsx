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
import { useTranslation } from 'react-i18next'

import { AnimateInView } from '@/components/animate-in-view'
import { useSystemConfig } from '@/hooks/use-system-config'

import { HeroTerminalDemo } from '../hero-terminal-demo'

const STEPS: { title: string; description: string }[] = [
  {
    title: 'Register and create a key',
    description: 'Free trial credits for new users, no card required',
  },
  {
    title: 'Swap the base_url',
    description: 'Works out of the box with OpenAI, LangChain, Dify, and more',
  },
  {
    title: 'Pick a model and start calling',
    description: 'Billed by actual token usage, no monthly fee',
  },
]

/** Integration steps + live terminal demo, like the design's code window. */
export function HowItWorks() {
  const { t } = useTranslation()
  const { systemName } = useSystemConfig()

  return (
    <section className='relative z-10 px-4 pt-24 md:px-6'>
      <AnimateInView className='mx-auto grid max-w-7xl items-center gap-12 lg:grid-cols-2'>
        <div>
          <h2 className='text-[26px] font-extrabold tracking-tight md:text-[34px]'>
            {t('Change One Line of Code to Integrate')}
          </h2>
          <p className='text-muted-foreground mt-4 text-base leading-relaxed'>
            {t(
              'Fully OpenAI-compatible: point your existing project at {{name}}, swap the model name, and go.',
              { name: systemName }
            )}
          </p>

          <div className='mt-8 space-y-5'>
            {STEPS.map((step, index) => (
              <div key={step.title} className='flex items-start gap-4'>
                <span className='bg-teal-700/10 text-teal-800 dark:bg-teal-400/10 dark:text-teal-300 flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold'>
                  {index + 1}
                </span>
                <div>
                  <p className='text-base font-semibold'>{t(step.title)}</p>
                  <p className='text-muted-foreground mt-1 text-sm'>
                    {t(step.description)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className='flex justify-center lg:justify-end'>
          <HeroTerminalDemo className='w-full max-w-xl' />
        </div>
      </AnimateInView>
    </section>
  )
}
