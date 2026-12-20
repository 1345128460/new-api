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
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { handleServerError } from '@/lib/handle-server-error'

import { applyInvoiceRequest, isApiSuccess } from '../../api'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface InvoiceApplyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  tradeNo: string
  amount: number
  description?: string
  onSuccess: () => void
}

export function InvoiceApplyDialog(props: InvoiceApplyDialogProps) {
  const { t } = useTranslation()
  const [title, setTitle] = useState('')
  const [taxNo, setTaxNo] = useState('')
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (props.open) {
      setTitle('')
      setTaxNo('')
      setEmail('')
    }
  }, [props.open])

  const canSubmit =
    !submitting &&
    title.trim().length > 0 &&
    taxNo.trim().length > 0 &&
    EMAIL_PATTERN.test(email.trim())

  const handleConfirm = async () => {
    if (submitting || !canSubmit) return

    setSubmitting(true)
    try {
      const response = await applyInvoiceRequest({
        trade_no: props.tradeNo,
        title: title.trim(),
        tax_no: taxNo.trim(),
        email: email.trim(),
      })
      if (isApiSuccess(response)) {
        toast.success(t('Invoice request submitted successfully'))
        props.onOpenChange(false)
        props.onSuccess()
      } else {
        toast.error(
          response.message || t('Failed to submit invoice request')
        )
      }
    } catch (error) {
      handleServerError(error, t('Failed to submit invoice request'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Apply for Invoice')}
      description={t(
        'The invoice will be issued as an e-VAT ordinary invoice and sent to your email'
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
          <Label className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
            {t('Order Number')}
          </Label>
          <p className='font-mono text-sm font-medium'>{props.tradeNo}</p>
          <p className='text-muted-foreground text-xs'>
            {t('Payment')}:{' '}
            <span className='font-medium'>{props.amount.toFixed(2)}</span>
          </p>
        </div>

        <div className='space-y-2'>
          <Label
            htmlFor='invoice-title'
            className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
          >
            {t('Invoice Title')}
          </Label>
          <Input
            id='invoice-title'
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={255}
          />
        </div>

        <div className='space-y-2'>
          <Label
            htmlFor='invoice-tax-no'
            className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
          >
            {t('Tax Number')}
          </Label>
          <Input
            id='invoice-tax-no'
            value={taxNo}
            onChange={(e) => setTaxNo(e.target.value)}
            maxLength={100}
            className='font-mono'
          />
        </div>

        <div className='space-y-2'>
          <Label
            htmlFor='invoice-email'
            className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
          >
            {t('Email')}
          </Label>
          <Input
            id='invoice-email'
            type='email'
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={255}
          />
          <p className='text-muted-foreground text-xs'>
            {t('The invoice will be delivered to this email address')}
          </p>
        </div>

        {props.description && (
          <div className='space-y-2'>
            <Label className='text-muted-foreground text-xs font-medium tracking-wider uppercase'>
              {t('Notes')}
            </Label>
            <Textarea
              value={props.description}
              readOnly
              rows={2}
              className='resize-none'
            />
          </div>
        )}
      </div>
    </Dialog>
  )
}
