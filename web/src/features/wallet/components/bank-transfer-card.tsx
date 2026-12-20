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
import { Landmark } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { IconBadge } from '@/components/ui/icon-badge'
import { Skeleton } from '@/components/ui/skeleton'

import type { BankTransferInfo } from '../types'

interface BankTransferCardProps {
  info: BankTransferInfo
  onApply: () => void
}

export function BankTransferCard(props: BankTransferCardProps) {
  const { t } = useTranslation()
  const info = props.info

  const fields: Array<{ label: string; value: string; copyable: boolean }> = [
    {
      label: t('Account Name'),
      value: info.payee_name || '',
      copyable: Boolean(info.payee_name),
    },
    {
      label: t('Bank Account'),
      value: info.payee_account || '',
      copyable: Boolean(info.payee_account),
    },
    {
      label: t('Bank Name'),
      value: info.bank_name || '',
      copyable: Boolean(info.bank_name),
    },
  ].filter((field) => field.value)

  return (
    <Card data-card-hover='false' className='bg-muted/20 py-0'>
      <CardContent className='flex flex-col gap-4 p-3 sm:p-4 lg:flex-row lg:items-center'>
        <div className='flex min-w-0 items-center gap-2.5'>
          <IconBadge tone='chart-2'>
            <Landmark />
          </IconBadge>
          <div className='min-w-0'>
            <h3 className='truncate text-sm font-semibold'>
              {t('Bank Transfer')}
            </h3>
            <p className='text-muted-foreground line-clamp-2 text-xs'>
              {info.description ||
                t(
                  'Transfer to the corporate account below, then submit your bank serial number for review.'
                )}
            </p>
          </div>
        </div>

        <div className='grid min-w-0 flex-1 gap-2 sm:grid-cols-3'>
          {fields.map((field) => (
            <div
              key={field.label}
              className='bg-background/70 border-border/60 min-w-0 rounded-md border px-3 py-2'
            >
              <div className='text-muted-foreground truncate text-[10px] font-medium tracking-wider uppercase'>
                {field.label}
              </div>
              <div className='mt-0.5 flex items-center justify-between gap-1'>
                <span className='truncate font-mono text-sm font-medium'>
                  {field.value}
                </span>
                {field.copyable && (
                  <CopyButton
                    value={field.value}
                    variant='ghost'
                    className='size-6 shrink-0'
                    iconClassName='size-3.5'
                    tooltip={t('Copy')}
                    aria-label={`${t('Copy')} ${field.label}`}
                  />
                )}
              </div>
            </div>
          ))}
        </div>

        <Button onClick={props.onApply} className='h-9 shrink-0 px-3' size='sm'>
          {t('I Have Transferred')}
        </Button>
      </CardContent>
    </Card>
  )
}

export function BankTransferCardSkeleton() {
  return (
    <Card data-card-hover='false' className='bg-muted/20 py-0'>
      <CardContent className='grid gap-4 p-3 sm:p-4 lg:grid-cols-[minmax(220px,1fr)_minmax(320px,1fr)_minmax(120px,0.3fr)] lg:items-center'>
        <div>
          <Skeleton className='h-5 w-32' />
          <Skeleton className='mt-2 h-4 w-56' />
        </div>
        <Skeleton className='h-14 rounded-lg' />
        <Skeleton className='h-9 rounded-lg' />
      </CardContent>
    </Card>
  )
}
