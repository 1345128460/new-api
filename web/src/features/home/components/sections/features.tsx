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
import {
  ChartLine,
  Coins,
  Network,
  Server,
  ShieldCheck,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AnimateInView } from '@/components/animate-in-view'
import { useSystemConfig } from '@/hooks/use-system-config'

interface FeatureCard {
  icon: LucideIcon
  title: string
  description: string
}

/** Feature cards: 6 items, like the design's "Why choose" grid. */
export function Features() {
  const { t } = useTranslation()
  const { systemName } = useSystemConfig()

  const cards: FeatureCard[] = [
    {
      icon: Zap,
      title: t('Blazing Inference'),
      description: t(
        'Self-built acceleration engine: higher throughput on the same hardware, stable under long context and high concurrency.'
      ),
    },
    {
      icon: Coins,
      title: t('Pay As You Go'),
      description: t(
        'Billed by actual token consumption with no monthly fee or minimum spend; many models are free to call.'
      ),
    },
    {
      icon: Network,
      title: t('Smart Routing'),
      description: t(
        'Multi-region multi-route scheduling with second-level failover — your calls keep flowing.'
      ),
    },
    {
      icon: ShieldCheck,
      title: t('Data Security'),
      description: t(
        'Requests are never stored or used for training; domestic data centers and network isolation supported.'
      ),
    },
    {
      icon: ChartLine,
      title: t('Elastic Scaling'),
      description: t(
        'Auto-scale for traffic peaks; enterprise users can request dedicated concurrency and SLA guarantees.'
      ),
    },
    {
      icon: Server,
      title: t('Private Deployment'),
      description: t(
        'Fine-tune and deploy privately; trained models go live as your dedicated API.'
      ),
    },
  ]

  return (
    <section className='relative z-10 px-4 pt-24 md:px-6'>
      <AnimateInView className='mx-auto max-w-7xl'>
        <div className='mb-11 text-center'>
          <h2 className='text-[26px] font-extrabold tracking-tight md:text-[34px]'>
            {t('Why Choose {{name}}', { name: systemName })}
          </h2>
          <p className='text-muted-foreground mt-3 text-base'>
            {t('Leave deployment, scaling, and acceleration to us')}
          </p>
        </div>

        <div className='grid gap-5 sm:grid-cols-2 lg:grid-cols-3'>
          {cards.map((card) => (
            <div
              key={card.title}
              className='border-border/60 bg-card rounded-2xl border p-7 transition-shadow duration-300 hover:shadow-[0_20px_40px_-30px_rgba(13,59,56,0.35)]'
            >
              <div className='bg-teal-700/10 text-teal-800 dark:bg-teal-400/10 dark:text-teal-300 mb-5 flex size-11 items-center justify-center rounded-xl'>
                <card.icon className='size-5' />
              </div>
              <h3 className='text-lg font-bold'>{card.title}</h3>
              <p className='text-muted-foreground mt-2.5 text-sm leading-relaxed'>
                {card.description}
              </p>
            </div>
          ))}
        </div>
      </AnimateInView>
    </section>
  )
}
