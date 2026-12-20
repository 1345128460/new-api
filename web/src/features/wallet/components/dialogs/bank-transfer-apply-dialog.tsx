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
import { Loader2 } from 'lucide-react'
import { useState, useEffect, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { CopyButton } from '@/components/copy-button'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useDebounce } from '@/hooks/use-debounce'
import { handleServerError } from '@/lib/handle-server-error'

import { applyBankTransfer, calculateAmount, isApiSuccess } from '../../api'
import { getPaymentErrorTranslation } from '../../lib/payment'

interface BankTransferApplyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  minTopup: number
  onSuccess: () => void
}

export function BankTransferApplyDialog(
  props: BankTransferApplyDialogProps
) {
  const { t } = useTranslation()
  const [amount, setAmount] = useState(props.minTopup)
  const [money, setMoney] = useState<string | null>(null)
  const [moneyError, setMoneyError] = useState<string | null>(null)
  const [calculating, setCalculating] = useState(false)
  const [bankSerial, setBankSerial] = useState('')
  const [userRemark, setUserRemark] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const debouncedAmount = useDebounce(amount)

  useEffect(() => {
    if (!props.open) return

    let cancelled = false
    setCalculating(true)
    setMoney(null)
    setMoneyError(null)
    calculateAmount({ amount: debouncedAmount })
      .then((response) => {
        if (cancelled) return
        setCalculating(false)
        // Payment endpoints answer with {"message":"success"} instead of the
        // standard {"success":true} shape, so judge via isApiSuccess.
        if (isApiSuccess(response) && response.data) {
          setMoney(String(response.data))
        } else {
          setMoneyError(
            getPaymentErrorTranslation(response) ??
              t('Failed to calculate the transfer amount')
          )
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCalculating(false)
          setMoneyError(t('Failed to calculate the transfer amount'))
        }
      })

    return () => {
      cancelled = true
    }
  }, [debouncedAmount, props.open, t])

  const handleConfirm = async () => {
    if (submitting || !money) return

    setSubmitting(true)
    try {
      const response = await applyBankTransfer({
        amount: debouncedAmount,
        money: Number(money),
        bank_serial: bankSerial.trim(),
        user_remark: userRemark.trim() || undefined,
      })
      if (isApiSuccess(response)) {
        toast.success(t('Bank transfer request submitted'))
        props.onOpenChange(false)
        props.onSuccess()
      } else {
        const reason = getPaymentErrorTranslation(response)
        toast.error(reason ?? t('Failed to submit bank transfer request'))
      }
    } catch (error) {
      handleServerError(error, t('Failed to submit bank transfer request'))
    } finally {
      setSubmitting(false)
    }
  }

  let transferAmountContent: ReactNode
  if (calculating) {
    transferAmountContent = <Skeleton className='h-8 w-28' />
  } else if (money) {
    transferAmountContent = (
      <div className='flex items-center gap-2'>
        <span className='font-mono text-2xl font-semibold'>{money}</span>
        <CopyButton
          value={money}
          variant='outline'
          className='bg-background size-8 shrink-0'
          iconClassName='size-4'
          tooltip={t('Copy transfer amount')}
          aria-label={t('Copy transfer amount')}
        />
      </div>
    )
  } else {
    transferAmountContent = (
      <p className='text-destructive text-sm'>
        {moneyError ?? t('Failed to calculate the transfer amount')}
      </p>
    )
  }

  const canSubmit =
    !submitting &&
    !!money &&
    debouncedAmount >= props.minTopup &&
    bankSerial.trim().length > 0

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Bank Transfer')}
      description={t(
        'Transfer the exact amount to the corporate account, then submit your bank serial number for review'
      )}
      contentClassName='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-md'
      titleClassName='text-xl font-semibold'
      footerClassName='grid grid-cols-2 gap-2 sm:flex'
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button
            variant='outline'
            onClick={() => props.onOpenChange(false)}
            disabled={submitting}
          >
            {t('Cancel')}
          </Button>
          <Button onClick={handleConfirm} disabled={!canSubmit}>
            {submitting && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
            {t('Submit Request')}
          </Button>
        </>
      }
    >
      <div className='space-y-4 py-3 sm:space-y-6 sm:py-4'>
        <div className='space-y-2'>
          <Label
            htmlFor='bank-transfer-amount'
            className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
          >
            {t('Topup Amount')}
          </Label>
          <Input
            id='bank-transfer-amount'
            type='number'
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value))}
            min={props.minTopup}
            className='font-mono'
          />
          <p className='text-muted-foreground text-xs'>
            {t('Minimum:')} {props.minTopup}
          </p>
        </div>

        <div className='space-y-2'>
          <Label className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
            {t('Transfer Amount')}
          </Label>
          {transferAmountContent}
        </div>

        <div className='space-y-2'>
          <Label
            htmlFor='bank-transfer-serial'
            className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
          >
            {t('Bank Serial Number')}
          </Label>
          <Input
            id='bank-transfer-serial'
            value={bankSerial}
            onChange={(e) => setBankSerial(e.target.value)}
            maxLength={128}
            className='font-mono'
          />
          <p className='text-muted-foreground text-xs'>
            {t('The serial number printed on your transfer receipt')}
          </p>
        </div>

        <div className='space-y-2'>
          <Label
            htmlFor='bank-transfer-remark'
            className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
          >
            {t('Remark')}
          </Label>
          <Textarea
            id='bank-transfer-remark'
            value={userRemark}
            onChange={(e) => setUserRemark(e.target.value)}
            maxLength={255}
            rows={2}
          />
        </div>
      </div>
    </Dialog>
  )
}
