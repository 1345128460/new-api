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
import { useNavigate } from '@tanstack/react-router'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  getVerificationStatus,
  type VerificationInfoView,
} from '@/features/verify-identity/api'
import { ROLE } from '@/lib/roles'
import { useAuthStore, resolveKycStatus } from '@/stores/auth-store'

function formatTimestamp(seconds?: number): string {
  if (!seconds) return ''
  return new Date(seconds * 1000).toLocaleString()
}

export function VerificationCard() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const kycStatus = useAuthStore((state) => resolveKycStatus(state.auth.user))
  const isAdmin = useAuthStore(
    (state) => (state.auth.user?.role ?? 0) >= ROLE.ADMIN
  )

  const [info, setInfo] = useState<VerificationInfoView | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    void (async () => {
      try {
        const data = await getVerificationStatus()
        setInfo(data.verification ?? null)
      } catch {
        setInfo(null)
      } finally {
        setLoading(false)
      }
    })()
  }, [])

  const verified = kycStatus === 'verified' && info?.status === 1

  let description: string
  if (kycStatus === 'exempt') {
    description = isAdmin
      ? t('Administrator accounts are exempt from identity verification.')
      : t(
          'Your account has been exempted from identity verification by an administrator.'
        )
  } else if (verified) {
    description = t('Your identity has been verified.')
  } else {
    description = t(
      'Identity verification is required before using this service. Choose one method to verify.'
    )
  }

  let badge: ReactNode = null
  if (kycStatus === 'exempt') {
    badge = <Badge variant='outline'>{t('Exempt')}</Badge>
  } else if (verified) {
    badge = <Badge variant='secondary'>{t('Verified')}</Badge>
  }

  const showDetails = kycStatus !== 'exempt' && verified && info

  let content: ReactNode = null
  if (kycStatus === 'exempt') {
    content = null
  } else if (showDetails && info) {
    content = (
      <CardContent className='space-y-1 text-sm'>
        {info.type === 'enterprise' ? (
          <>
            <div>
              {t('Company name')}: {info.company_name}
            </div>
            <div>
              {t('Unified social credit code')}: {info.credit_code}
            </div>
          </>
        ) : null}
        <div>
          {info.type === 'enterprise'
            ? t('Legal representative name')
            : t('Full name')}
          : {info.real_name}
        </div>
        <div>
          {info.type === 'enterprise'
            ? t('Legal representative ID number')
            : t('ID number')}
          : {info.id_number}
        </div>
        <div className='text-muted-foreground'>
          {t('Verified at')}: {formatTimestamp(info.verified_at)}
        </div>
      </CardContent>
    )
  } else if (kycStatus !== 'verified') {
    content = (
      <CardContent>
        <Button
          variant='outline'
          disabled={loading}
          onClick={() => void navigate({ to: '/verify-identity' })}
        >
          {t('Go to verification')}
        </Button>
      </CardContent>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Identity Verification')}</CardTitle>
        <CardDescription>{description}</CardDescription>
        <CardAction>{badge}</CardAction>
      </CardHeader>
      {content}
    </Card>
  )
}
