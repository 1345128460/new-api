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
import { Info, UserCog } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { formatTimestampToDate } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'

import {
  adminCreateManualVerification,
  adminSetUserKycExempt,
  getUserVerificationRecords,
  type UserVerificationRecord,
} from '../api'
import { kycMethodLabelKey, KYC_STATUSES, KYC_TYPES } from '../constants'
import type { User } from '../types'
import { useUsers } from './users-provider'

type UserKycCellProps = {
  user: User
}

export function UserKycCell({ user }: UserKycCellProps) {
  const { t } = useTranslation()
  const [detailOpen, setDetailOpen] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)

  const config = user.kyc_status ? KYC_STATUSES[user.kyc_status] : undefined
  if (!user.kyc_status || !config) {
    return <span className='text-muted-foreground text-sm'>—</span>
  }

  // A verified badge carries the verification type; admins see the plain
  // exempt badge.
  const typeKey =
    user.kyc_status === 'verified' && user.kyc_type
      ? KYC_TYPES[user.kyc_type]
      : undefined
  const badge = (
    <StatusBadge
      label={t(typeKey ?? config.labelKey)}
      variant={config.variant}
      copyable={false}
      className='font-normal'
    />
  )

  const methodKey = kycMethodLabelKey(user.kyc_method)
  const methodLine = methodKey ? (
    <p className='text-xs'>
      {t('Verification method')}: {t(methodKey)}
    </p>
  ) : null
  let badgeWithTooltip: ReactNode = badge
  if (user.kyc_status === 'verified' && user.kyc_verified_at) {
    badgeWithTooltip = (
      <Tooltip>
        <TooltipTrigger render={<div className='-ml-1.5 cursor-help' />}>
          {badge}
        </TooltipTrigger>
        <TooltipContent>
          <p className='text-xs'>
            {t('Verified at')}: {formatTimestampToDate(user.kyc_verified_at)}
          </p>
          {methodLine}
        </TooltipContent>
      </Tooltip>
    )
  } else if (methodKey && user.kyc_status === 'exempt') {
    badgeWithTooltip = (
      <Tooltip>
        <TooltipTrigger render={<div className='-ml-1.5 cursor-help' />}>
          {badge}
        </TooltipTrigger>
        <TooltipContent>{methodLine}</TooltipContent>
      </Tooltip>
    )
  }

  if (user.kyc_status === 'unverified' || user.kyc_status === 'exempt') {
    return (
      <div className='flex items-center gap-0.5'>
        {badgeWithTooltip}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant='ghost'
                size='icon-sm'
                aria-label={t('Manage identity verification')}
                className='text-muted-foreground'
                onClick={() => setManageOpen(true)}
              />
            }
          >
            <UserCog />
          </TooltipTrigger>
          <TooltipContent>
            <p className='text-xs'>{t('Manage identity verification')}</p>
          </TooltipContent>
        </Tooltip>
        <KycManageDialog
          open={manageOpen}
          onOpenChange={setManageOpen}
          user={user}
        />
      </div>
    )
  }

  return (
    <div className='flex items-center gap-0.5'>
      {badgeWithTooltip}
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant='ghost'
              size='icon-sm'
              aria-label={t('View identity details')}
              className='text-muted-foreground'
              onClick={() => setDetailOpen(true)}
            />
          }
        >
          <Info />
        </TooltipTrigger>
        <TooltipContent>
          <p className='text-xs'>{t('View identity details')}</p>
        </TooltipContent>
      </Tooltip>
      <KycDetailDialog
        open={detailOpen}
        onOpenChange={setDetailOpen}
        userId={user.id}
      />
    </div>
  )
}

type KycDetailDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: number
}

function KycDetailDialog(props: KycDetailDialogProps) {
  const { t } = useTranslation()
  const [loading, setLoading] = useState(false)
  const [record, setRecord] = useState<UserVerificationRecord | null>(null)
  const { open, onOpenChange, userId } = props

  useEffect(() => {
    if (!open) return
    const cancelled = { value: false }
    const load = async () => {
      setLoading(true)
      setRecord(null)
      try {
        const result = await getUserVerificationRecords(userId)
        if (cancelled.value) return
        if (!result.success) {
          handleServerError(result, t('Failed to load'))
          onOpenChange(false)
          return
        }
        setRecord(result.data?.[0] ?? null)
      } catch (error) {
        if (cancelled.value) return
        handleServerError(error, t('Failed to load'))
        onOpenChange(false)
      } finally {
        if (!cancelled.value) setLoading(false)
      }
    }
    load()
    return () => {
      cancelled.value = true
    }
  }, [open, userId, onOpenChange, t])

  const rows: { label: string; value: string }[] = []
  if (record) {
    rows.push({
      label: t('Identity Verification'),
      value: t(KYC_TYPES[record.type as keyof typeof KYC_TYPES] ?? record.type),
    })
    const methodKey = kycMethodLabelKey(record.method)
    if (methodKey) {
      rows.push({ label: t('Verification method'), value: t(methodKey) })
    }
    if (record.real_name) {
      rows.push({ label: t('Name'), value: record.real_name })
    }
    if (record.id_number) {
      rows.push({ label: t('ID number'), value: record.id_number })
    }
    if (record.company_name) {
      rows.push({ label: t('Company name'), value: record.company_name })
    }
    if (record.credit_code) {
      rows.push({
        label: t('Unified social credit code'),
        value: record.credit_code,
      })
    }
    if (record.verified_at) {
      rows.push({
        label: t('Verified at'),
        value: formatTimestampToDate(record.verified_at),
      })
    }
    if (record.fail_reason) {
      rows.push({ label: t('Fail Reason'), value: record.fail_reason })
    }
  }

  let body: ReactNode = (
    <p className='text-muted-foreground py-4 text-center text-sm'>
      {t('No records')}
    </p>
  )
  if (loading) {
    body = (
      <p className='text-muted-foreground py-4 text-center text-sm'>
        {t('Loading...')}
      </p>
    )
  } else if (record) {
    body = (
      <div className='space-y-2'>
        {rows.map((row) => (
          <div
            key={row.label}
            className='flex items-start justify-between gap-4 text-sm'
          >
            <span className='text-muted-foreground flex-shrink-0'>
              {row.label}
            </span>
            <span className='min-w-0 text-end break-all'>{row.value}</span>
          </div>
        ))}
      </div>
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Identity Verification')}
      contentHeight='auto'
      bodyClassName='space-y-1'
      footer={
        <Button variant='outline' onClick={() => props.onOpenChange(false)}>
          {t('Close')}
        </Button>
      }
    >
      {body}
    </Dialog>
  )
}

type KycManageDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: User
}

function KycManageDialog(props: KycManageDialogProps) {
  const { t } = useTranslation()
  const { requestVerification, triggerRefresh } = useUsers()
  const [submitting, setSubmitting] = useState(false)
  const [verifyType, setVerifyType] = useState<'personal' | 'enterprise'>(
    'personal'
  )
  const [realName, setRealName] = useState('')
  const [idNumber, setIdNumber] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [creditCode, setCreditCode] = useState('')
  const [error, setError] = useState('')
  const { open, onOpenChange, user } = props
  const exempted = user.kyc_status === 'exempt'

  useEffect(() => {
    if (!open) return
    setVerifyType('personal')
    setRealName('')
    setIdNumber('')
    setCompanyName('')
    setCreditCode('')
    setError('')
  }, [open])

  const requestProof = async () => {
    const proof = await requestVerification({
      scope: 'admin.user.kyc.manage',
      context: { user_id: user.id },
      title: t('Verify to manage identity verification'),
      description: t(
        'Confirm your identity before recording verification for {{username}}.',
        { username: user.username }
      ),
    })
    if (!proof) return null
    return proof.proof_token
  }

  const handleVerify = async () => {
    const hasIdentity =
      realName !== '' ||
      idNumber !== '' ||
      companyName !== '' ||
      creditCode !== ''
    if (hasIdentity) {
      if (realName === '' || idNumber === '') {
        setError(t('Please provide a valid name and ID number'))
        return
      }
      if (
        verifyType === 'enterprise' &&
        (companyName === '' || creditCode === '')
      ) {
        setError(t('Please provide a valid company name and credit code'))
        return
      }
    }
    setSubmitting(true)
    setError('')
    try {
      const proofToken = await requestProof()
      if (!proofToken) return
      const result = await adminCreateManualVerification(
        {
          user_id: user.id,
          type: verifyType,
          real_name: realName,
          id_number: idNumber,
          company_name: verifyType === 'enterprise' ? companyName : '',
          credit_code: verifyType === 'enterprise' ? creditCode : '',
        },
        proofToken
      )
      if (result.success) {
        toast.success(t('Identity verification recorded'))
        onOpenChange(false)
        triggerRefresh()
      } else {
        handleServerError(result, t('Failed to record identity verification'))
      }
    } catch (e) {
      handleServerError(
        AuthOperationError.from(e),
        t('Failed to record identity verification')
      )
    } finally {
      setSubmitting(false)
    }
  }

  const handleExempt = async (exempt: boolean) => {
    setSubmitting(true)
    setError('')
    try {
      const proofToken = await requestProof()
      if (!proofToken) return
      const result = await adminSetUserKycExempt(user.id, exempt, proofToken)
      if (result.success) {
        toast.success(t('Identity verification exemption updated'))
        onOpenChange(false)
        triggerRefresh()
      } else {
        handleServerError(result, t('Failed to update exemption'))
      }
    } catch (e) {
      handleServerError(
        AuthOperationError.from(e),
        t('Failed to update exemption')
      )
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('Identity verification management')}
      description={exempted ? t('Admin exempted') : t('Unverified')}
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button variant='outline' onClick={() => onOpenChange(false)}>
            {t('Close')}
          </Button>
          <Button
            variant='outline'
            disabled={submitting}
            onClick={() => handleExempt(!exempted)}
          >
            {exempted ? t('Cancel exemption') : t('Grant exemption')}
          </Button>
          <Button disabled={submitting} onClick={handleVerify}>
            {submitting ? t('Processing...') : t('Mark as verified')}
          </Button>
        </>
      }
    >
      <div className='space-y-4'>
        <p className='text-muted-foreground text-sm'>
          {t(
            'Leave all identity fields empty to record the verification without storing identity details.'
          )}
        </p>

        <div className='space-y-2'>
          <Label>{t('Type')}</Label>
          <div className='flex gap-1'>
            {(['personal', 'enterprise'] as const).map((vType) => (
              <Button
                key={vType}
                type='button'
                variant='outline'
                size='sm'
                className={
                  verifyType === vType
                    ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                    : undefined
                }
                onClick={() => setVerifyType(vType)}
              >
                {t(KYC_TYPES[vType])}
              </Button>
            ))}
          </div>
        </div>

        <div className='grid gap-3 sm:grid-cols-2'>
          <div className='space-y-2'>
            <Label>{t('Name')}</Label>
            <Input
              value={realName}
              onChange={(e) => setRealName(e.target.value)}
            />
          </div>
          <div className='space-y-2'>
            <Label>{t('ID number')}</Label>
            <Input
              value={idNumber}
              onChange={(e) => setIdNumber(e.target.value)}
            />
          </div>
          {verifyType === 'enterprise' && (
            <>
              <div className='space-y-2'>
                <Label>{t('Company name')}</Label>
                <Input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              </div>
              <div className='space-y-2'>
                <Label>{t('Unified social credit code')}</Label>
                <Input
                  value={creditCode}
                  onChange={(e) => setCreditCode(e.target.value)}
                />
              </div>
            </>
          )}
        </div>

        {error && <p className='text-destructive text-sm'>{error}</p>}
      </div>
    </Dialog>
  )
}
