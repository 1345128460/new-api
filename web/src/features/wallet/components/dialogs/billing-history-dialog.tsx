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
import {
  Search,
  Copy,
  Check,
  ChevronLeft,
  ChevronRight,
  Receipt,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { StatusBadge } from '@/components/status-badge'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard'
import { formatCurrencyFromUSD } from '@/lib/currency'
import { formatNumber } from '@/lib/format'

import { useBillingHistory } from '../../hooks/use-billing-history'
import {
  getStatusConfig,
  getPaymentMethodName,
  formatTimestamp,
} from '../../lib/billing'
import { getMyInvoices, isApiSuccess } from '../../api'
import type { InvoiceRequestRecord } from '../../types'
import { InvoiceApplyDialog } from './invoice-apply-dialog'
import { InvoicesDialog } from './invoices-dialog'

interface BillingHistoryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Whether invoice requests are enabled (from topup info) */
  enableInvoiceRequest?: boolean
  /** Minimum order payment amount eligible for invoicing */
  invoiceMinAmount?: number
  /** Invoice instructions shown in the apply dialog */
  invoiceDescription?: string
}

interface ReviewTarget {
  tradeNo: string
  action: 'approve' | 'reject'
}

interface InvoiceApplyTarget {
  tradeNo: string
  amount: number
}

export function BillingHistoryDialog({
  open,
  onOpenChange,
  enableInvoiceRequest,
  invoiceMinAmount,
  invoiceDescription,
}: BillingHistoryDialogProps) {
  const { t } = useTranslation()
  const {
    records,
    total,
    page,
    pageSize,
    keyword,
    loading,
    completing,
    isAdmin,
    handlePageChange,
    handlePageSizeChange,
    handleSearch,
    handleCompleteOrder,
    handleReviewOrder,
    refresh,
  } = useBillingHistory()

  const [confirmTradeNo, setConfirmTradeNo] = useState<string | null>(null)
  const [confirmReview, setConfirmReview] = useState<ReviewTarget | null>(null)
  const [rejectNote, setRejectNote] = useState('')
  const { copyToClipboard, copiedText } = useCopyToClipboard({ notify: false })

  // Invoice status of each order, keyed by trade_no (latest request wins).
  const [invoicesOpen, setInvoicesOpen] = useState(false)
  const [applyTarget, setApplyTarget] = useState<InvoiceApplyTarget | null>(
    null
  )
  const [invoiceByTradeNo, setInvoiceByTradeNo] = useState<
    Record<string, InvoiceRequestRecord>
  >({})

  const fetchInvoiceStatuses = useCallback(async () => {
    if (!enableInvoiceRequest) return
    try {
      const response = await getMyInvoices(1, 100)
      if (isApiSuccess(response) && response.data) {
        const map: Record<string, InvoiceRequestRecord> = {}
        for (const item of response.data.items || []) {
          if (!map[item.trade_no]) {
            map[item.trade_no] = item
          }
        }
        setInvoiceByTradeNo(map)
      }
    } catch {
      // Invoice badges are best-effort; billing history itself still renders.
    }
  }, [enableInvoiceRequest])

  // The dialog stays mounted on the wallet page, so the hook only fetches on
  // mount and on page/keyword changes. Refetch every time it opens so freshly
  // submitted bank transfer requests and admin reviews show up immediately.
  const refreshRef = useRef(refresh)
  const invoiceFetchRef = useRef(fetchInvoiceStatuses)
  useEffect(() => {
    refreshRef.current = refresh
    invoiceFetchRef.current = fetchInvoiceStatuses
  }, [refresh, fetchInvoiceStatuses])
  useEffect(() => {
    if (open) {
      refreshRef.current()
      invoiceFetchRef.current()
    }
  }, [open])

  const totalPages = Math.ceil(total / pageSize)

  const handleConfirmComplete = async () => {
    if (confirmTradeNo) {
      const success = await handleCompleteOrder(confirmTradeNo)
      if (success) {
        setConfirmTradeNo(null)
      }
    }
  }

  const openReviewDialog = (target: ReviewTarget) => {
    setRejectNote('')
    setConfirmReview(target)
  }

  const handleConfirmReview = async () => {
    if (!confirmReview) return
    const success = await handleReviewOrder(
      confirmReview.tradeNo,
      confirmReview.action,
      confirmReview.action === 'reject' ? rejectNote.trim() : undefined
    )
    if (success) {
      setConfirmReview(null)
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t('Billing History')}
        description={t(
          'View your topup transaction records and payment history'
        )}
        contentClassName='flex max-h-(--dialog-available-height) flex-col max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:p-4 sm:max-w-4xl'
        contentHeight='auto'
        bodyClassName='space-y-3'
      >
        <div className='min-h-0 space-y-3'>
          {/* Search and Filter Bar */}
          <div className='flex items-center gap-2'>
            <div className='relative flex-1'>
              <Search className='text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2' />
              <Input
                placeholder={t('Search by order number...')}
                value={keyword}
                onChange={(e) => handleSearch(e.target.value)}
                className='h-9 pl-10'
              />
            </div>
            <Select
              items={[
                { value: '10', label: t('10 / page') },
                { value: '20', label: t('20 / page') },
                { value: '50', label: t('50 / page') },
                { value: '100', label: t('100 / page') },
              ]}
              value={pageSize.toString()}
              onValueChange={(value) =>
                value !== null && handlePageSizeChange(Number.parseInt(value))
              }
            >
              <SelectTrigger className='h-9 w-[92px] sm:w-32'>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                <SelectGroup>
                  <SelectItem value='10'>{t('10 / page')}</SelectItem>
                  <SelectItem value='20'>{t('20 / page')}</SelectItem>
                  <SelectItem value='50'>{t('50 / page')}</SelectItem>
                  <SelectItem value='100'>{t('100 / page')}</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            {enableInvoiceRequest && (
              <Button
                variant='outline'
                size='sm'
                className='h-9 shrink-0'
                onClick={() => setInvoicesOpen(true)}
              >
                <Receipt className='h-4 w-4' />
                {isAdmin ? t('Invoice Requests') : t('My Invoices')}
              </Button>
            )}
          </div>

          {/* Records List */}
          <div className='max-h-[min(54vh,520px)] overflow-y-auto pr-1'>
            {loading && (
              <div className='space-y-3'>
                {['first', 'second', 'third', 'fourth', 'fifth'].map(
                  (placeholder) => (
                    <div
                      key={placeholder}
                      className='rounded-lg border p-3 sm:p-4'
                    >
                      <div className='flex items-start justify-between'>
                        <div className='flex-1 space-y-2'>
                          <Skeleton className='h-4 w-48' />
                          <Skeleton className='h-3 w-32' />
                        </div>
                        <Skeleton className='h-5 w-16' />
                      </div>
                      <div className='mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4'>
                        <Skeleton className='h-3 w-full' />
                        <Skeleton className='h-3 w-full' />
                        <Skeleton className='h-3 w-full' />
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
            {!loading && records.length === 0 && (
              <div className='text-muted-foreground flex min-h-40 flex-col items-center justify-center py-10 text-center'>
                <p className='text-sm font-medium'>
                  {t('No billing records found')}
                </p>
                <p className='mt-1 text-xs'>
                  {keyword
                    ? t('Try adjusting your search')
                    : t('Your transaction history will appear here')}
                </p>
              </div>
            )}
            {!loading && records.length > 0 && (
              <div className='space-y-3'>
                {records.map((record) => {
                  const statusConfig = getStatusConfig(record.status)
                  const latestInvoice = invoiceByTradeNo[record.trade_no]
                  let invoiceBadge: ReactNode = null
                  if (
                    latestInvoice &&
                    (latestInvoice.status === 'pending' ||
                      latestInvoice.status === 'issued')
                  ) {
                    invoiceBadge = (
                      <StatusBadge
                        label={
                          latestInvoice.status === 'pending'
                            ? t('Invoice Pending')
                            : t('Issued')
                        }
                        variant={
                          latestInvoice.status === 'pending'
                            ? 'warning'
                            : 'success'
                        }
                        showDot
                        copyable={false}
                      />
                    )
                  }
                  const invoiceEligible =
                    record.status === 'success' &&
                    (invoiceMinAmount === undefined ||
                      invoiceMinAmount <= 0 ||
                      record.money >= invoiceMinAmount)
                  return (
                    <div
                      key={record.id}
                      className='rounded-lg border p-3 sm:p-4'
                    >
                      {/* Header Row */}
                      <div className='flex items-start justify-between gap-2'>
                        <div className='flex-1 space-y-1'>
                          <div className='flex min-w-0 items-center gap-2'>
                            <code className='text-foreground truncate font-mono text-sm'>
                              {record.trade_no}
                            </code>
                            <Button
                              variant='ghost'
                              size='sm'
                              className='h-5 w-5 p-0'
                              onClick={() => copyToClipboard(record.trade_no)}
                            >
                              {copiedText === record.trade_no ? (
                                <Check className='h-3 w-3' />
                              ) : (
                                <Copy className='h-3 w-3' />
                              )}
                            </Button>
                            {isAdmin && record.user_id != null && (
                              <StatusBadge
                                label={`${t('User ID')}: ${record.user_id}`}
                                variant='neutral'
                                size='sm'
                                copyText={String(record.user_id)}
                              />
                            )}
                          </div>
                          <div className='text-muted-foreground text-xs'>
                            {formatTimestamp(record.create_time)}
                          </div>
                        </div>
                        <StatusBadge
                          label={t(statusConfig.label)}
                          variant={statusConfig.variant}
                          showDot
                          copyable={false}
                        />
                        {invoiceBadge}
                      </div>

                      {/* Details Grid */}
                      <div className='mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:grid-cols-3 sm:gap-4'>
                        <div className='space-y-1'>
                          <Label className='text-muted-foreground text-xs'>
                            {t('Payment Method')}
                          </Label>
                          <div className='text-sm font-medium'>
                            {getPaymentMethodName(record.payment_method, t)}
                          </div>
                        </div>
                        <div className='space-y-1'>
                          <Label className='text-muted-foreground text-xs'>
                            {t('Amount')}
                          </Label>
                          <div className='text-sm font-semibold'>
                            {formatCurrencyFromUSD(record.amount, {
                              digitsLarge: 2,
                              digitsSmall: 2,
                              abbreviate: false,
                            })}
                          </div>
                        </div>
                        <div className='space-y-1'>
                          <Label className='text-muted-foreground text-xs'>
                            {t('Payment')}
                          </Label>
                          <div className='text-sm font-semibold text-red-600'>
                            {formatNumber(record.money)}
                          </div>
                        </div>
                        {record.bank_serial && (
                          <div className='space-y-1'>
                            <Label className='text-muted-foreground text-xs'>
                              {t('Bank Serial Number')}
                            </Label>
                            <div className='flex items-center gap-1'>
                              <code className='truncate font-mono text-sm font-medium'>
                                {record.bank_serial}
                              </code>
                              <Button
                                variant='ghost'
                                size='sm'
                                className='h-5 w-5 shrink-0 p-0'
                                onClick={() => {
                                  if (!record.bank_serial) return
                                  copyToClipboard(record.bank_serial)
                                }}
                              >
                                {copiedText === record.bank_serial ? (
                                  <Check className='h-3 w-3' />
                                ) : (
                                  <Copy className='h-3 w-3' />
                                )}
                              </Button>
                            </div>
                          </div>
                        )}
                        {record.user_remark && (
                          <div className='space-y-1'>
                            <Label className='text-muted-foreground text-xs'>
                              {t('Remark')}
                            </Label>
                            <div className='text-sm break-all'>
                              {record.user_remark}
                            </div>
                          </div>
                        )}
                        {record.review_note && (
                          <div className='col-span-2 space-y-1 sm:col-span-3'>
                            <Label className='text-muted-foreground text-xs'>
                              {t('Review Note')}
                            </Label>
                            <div className='text-sm break-all'>
                              {record.review_note}
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Invoice Actions */}
                      {!isAdmin &&
                        enableInvoiceRequest &&
                        invoiceEligible &&
                        (!latestInvoice ||
                          latestInvoice.status === 'rejected') && (
                          <div className='mt-4 flex justify-end'>
                            <Button
                              size='sm'
                              variant='outline'
                              onClick={() =>
                                setApplyTarget({
                                  tradeNo: record.trade_no,
                                  amount: record.money,
                                })
                              }
                            >
                              <Receipt className='mr-2 h-4 w-4' />
                              {t('Apply for Invoice')}
                            </Button>
                          </div>
                        )}

                      {/* Admin Actions */}
                      {isAdmin && record.status === 'pending' && (
                        <div className='mt-4 flex justify-end'>
                          <Button
                            size='sm'
                            variant='outline'
                            onClick={() => setConfirmTradeNo(record.trade_no)}
                            disabled={completing}
                          >
                            {t('Complete Order')}
                          </Button>
                        </div>
                      )}
                      {isAdmin && record.status === 'pending_review' && (
                        <div className='mt-4 flex justify-end gap-2'>
                          <Button
                            size='sm'
                            variant='outline'
                            onClick={() =>
                              openReviewDialog({
                                tradeNo: record.trade_no,
                                action: 'reject',
                              })
                            }
                            disabled={completing}
                          >
                            {t('Reject')}
                          </Button>
                          <Button
                            size='sm'
                            onClick={() =>
                              openReviewDialog({
                                tradeNo: record.trade_no,
                                action: 'approve',
                              })
                            }
                            disabled={completing}
                          >
                            {t('Approve')}
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Pagination */}
          {!loading && records.length > 0 && (
            <div className='flex flex-col items-center gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between'>
              <div className='text-muted-foreground text-xs sm:text-sm'>
                {t('Showing')} {(page - 1) * pageSize + 1}-
                {Math.min(page * pageSize, total)} {t('of')} {total}
              </div>
              <div className='flex items-center gap-2'>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page <= 1}
                  className='h-8 w-8 p-0'
                >
                  <ChevronLeft className='h-4 w-4' />
                </Button>
                <div className='text-muted-foreground flex items-center gap-1 text-sm'>
                  <span className='font-medium'>{page}</span>
                  <span>/</span>
                  <span>{totalPages}</span>
                </div>
                <Button
                  variant='outline'
                  size='sm'
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page >= totalPages}
                  className='h-8 w-8 p-0'
                >
                  <ChevronRight className='h-4 w-4' />
                </Button>
              </div>
            </div>
          )}
        </div>
      </Dialog>

      {/* Confirm Complete Order Dialog */}
      <AlertDialog
        open={!!confirmTradeNo}
        onOpenChange={(open) => !open && setConfirmTradeNo(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('Complete Order')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                'Are you sure you want to manually complete this order? The user will be credited with the corresponding quota.'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={completing}>
              {t('Cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmComplete}
              disabled={completing}
            >
              {completing ? t('Processing...') : t('Confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Review Bank Transfer Order Dialog */}
      <AlertDialog
        open={!!confirmReview}
        onOpenChange={(open) => !open && setConfirmReview(null)}
      >
        <AlertDialogContent className='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-md'>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmReview?.action === 'approve'
                ? t('Approve Bank Transfer')
                : t('Reject Bank Transfer')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmReview?.action === 'approve'
                ? t(
                    'Confirm that the transfer has arrived in the corporate account. The user will be credited with the corresponding quota.'
                  )
                : t(
                    'The request will be rejected and the user will see the rejection reason.'
                  )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {confirmReview?.action === 'reject' && (
            <div className='space-y-2'>
              <Label
                htmlFor='bank-transfer-reject-note'
                className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
              >
                {t('Rejection Reason')}
              </Label>
              <Textarea
                id='bank-transfer-reject-note'
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                maxLength={255}
                rows={3}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={completing}>
              {t('Cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmReview}
              disabled={
                completing ||
                (confirmReview?.action === 'reject' &&
                  rejectNote.trim().length === 0)
              }
            >
              {completing ? t('Processing...') : t('Confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Invoice Apply Dialog */}
      <InvoiceApplyDialog
        open={!!applyTarget}
        onOpenChange={(nextOpen) => !nextOpen && setApplyTarget(null)}
        tradeNo={applyTarget?.tradeNo ?? ''}
        amount={applyTarget?.amount ?? 0}
        description={invoiceDescription}
        onSuccess={() => {
          setApplyTarget(null)
          invoiceFetchRef.current()
        }}
      />

      {/* Invoice Requests Dialog */}
      <InvoicesDialog open={invoicesOpen} onOpenChange={setInvoicesOpen} />
    </>
  )
}
