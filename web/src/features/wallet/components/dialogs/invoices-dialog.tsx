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
import { ChevronLeft, ChevronRight, Search } from 'lucide-react'
import i18next from 'i18next'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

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
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { useDebounce } from '@/hooks/use-debounce'
import { useIsAdmin } from '@/hooks/use-admin'
import { handleServerError } from '@/lib/handle-server-error'

import { getAllInvoices, getMyInvoices, isApiSuccess, reviewInvoice } from '../../api'
import type { InvoiceRequestRecord, InvoiceStatus } from '../../types'
import { formatTimestamp } from '../../lib/billing'

const INVOICE_STATUS_CONFIG: Record<
  InvoiceStatus,
  { variant: 'success' | 'warning' | 'danger'; label: string }
> = {
  pending: { variant: 'warning', label: 'Pending' },
  issued: { variant: 'success', label: 'Issued' },
  rejected: { variant: 'danger', label: 'Rejected' },
}

function getInvoiceStatusConfig(status: InvoiceStatus) {
  return INVOICE_STATUS_CONFIG[status] ?? INVOICE_STATUS_CONFIG.pending
}

interface ReviewTarget {
  invoice: InvoiceRequestRecord
  action: 'approve' | 'reject'
}

interface InvoicesDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function InvoicesDialog({ open, onOpenChange }: InvoicesDialogProps) {
  const { t } = useTranslation()
  const isAdmin = useIsAdmin()

  const [records, setRecords] = useState<InvoiceRequestRecord[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [pageSize] = useState(10)
  const [keyword, setKeyword] = useState('')
  const debouncedKeyword = useDebounce(keyword)
  const [loading, setLoading] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [reviewTarget, setReviewTarget] = useState<ReviewTarget | null>(null)
  const [invoiceNo, setInvoiceNo] = useState('')
  const [rejectNote, setRejectNote] = useState('')
  const requestIdRef = useRef(0)

  const fetchInvoices = useCallback(async () => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    try {
      const response = isAdmin
        ? await getAllInvoices(page, pageSize, debouncedKeyword)
        : await getMyInvoices(page, pageSize)
      if (requestId !== requestIdRef.current) return
      if (isApiSuccess(response) && response.data) {
        setRecords(response.data.items || [])
        setTotal(response.data.total || 0)
      } else {
        handleServerError(response, i18next.t('Failed to load invoice requests'))
        setRecords([])
        setTotal(0)
      }
    } catch (error) {
      if (requestId !== requestIdRef.current) return
      handleServerError(error, i18next.t('Failed to load invoice requests'))
      setRecords([])
      setTotal(0)
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false)
      }
    }
  }, [debouncedKeyword, isAdmin, page, pageSize])

  // The dialog stays mounted, so refetch every time it opens.
  const fetchRef = useRef(fetchInvoices)
  useEffect(() => {
    fetchRef.current = fetchInvoices
  }, [fetchInvoices])
  useEffect(() => {
    if (open) {
      fetchRef.current()
    }
  }, [open, fetchInvoices])

  const totalPages = Math.ceil(total / pageSize)

  const openReviewDialog = (target: ReviewTarget) => {
    setInvoiceNo('')
    setRejectNote('')
    setReviewTarget(target)
  }

  const handleConfirmReview = async () => {
    if (!reviewTarget) return
    setReviewing(true)
    try {
      const response = await reviewInvoice({
        id: reviewTarget.invoice.id,
        action: reviewTarget.action,
        invoice_no:
          reviewTarget.action === 'approve' ? invoiceNo.trim() : undefined,
        review_note:
          reviewTarget.action === 'reject' ? rejectNote.trim() : undefined,
      })
      if (isApiSuccess(response)) {
        toast.success(
          reviewTarget.action === 'approve'
            ? t('Invoice request approved successfully')
            : t('Invoice request rejected successfully')
        )
        setReviewTarget(null)
        fetchRef.current()
      } else {
        handleServerError(response, t('Failed to review invoice request'))
      }
    } catch (error) {
      handleServerError(error, t('Failed to review invoice request'))
    } finally {
      setReviewing(false)
    }
  }

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}
        title={t('Invoice Requests')}
        description={
          isAdmin
            ? t('Review invoice applications from users')
            : t('Track the status of your invoice requests')
        }
        contentClassName='flex max-h-(--dialog-available-height) flex-col max-sm:w-screen max-sm:max-w-none max-sm:rounded-none max-sm:p-4 sm:max-w-3xl'
        contentHeight='auto'
        bodyClassName='space-y-3'
      >
        <div className='min-h-0 space-y-3'>
          {isAdmin && (
            <div className='relative'>
              <Search className='text-muted-foreground absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2' />
              <Input
                placeholder={t('Search by order number, title or email...')}
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value)
                  setPage(1)
                }}
                className='h-9 pl-10'
              />
            </div>
          )}

          <div className='max-h-[min(54vh,520px)] overflow-y-auto pr-1'>
            {loading && (
              <div className='space-y-3'>
                {['first', 'second', 'third'].map((placeholder) => (
                  <div key={placeholder} className='rounded-lg border p-4'>
                    <div className='flex items-start justify-between'>
                      <Skeleton className='h-4 w-48' />
                      <Skeleton className='h-5 w-16' />
                    </div>
                    <Skeleton className='mt-3 h-3 w-full' />
                    <Skeleton className='mt-2 h-3 w-2/3' />
                  </div>
                ))}
              </div>
            )}
            {!loading && records.length === 0 && (
              <div className='text-muted-foreground flex min-h-40 flex-col items-center justify-center py-10 text-center'>
                <p className='text-sm font-medium'>
                  {t('No invoice requests found')}
                </p>
                <p className='mt-1 text-xs'>
                  {t('Submit an invoice request from a completed order in the billing history')}
                </p>
              </div>
            )}
            {!loading && records.length > 0 && (
              <div className='space-y-3'>
                {records.map((invoice) => {
                  const statusConfig = getInvoiceStatusConfig(invoice.status)
                  return (
                    <div key={invoice.id} className='rounded-lg border p-3 sm:p-4'>
                      <div className='flex items-start justify-between gap-2'>
                        <div className='flex-1 space-y-1'>
                          <div className='flex min-w-0 items-center gap-2'>
                            <code className='text-foreground truncate font-mono text-sm'>
                              {invoice.trade_no}
                            </code>
                            {isAdmin && (
                              <StatusBadge
                                label={`${t('User ID')}: ${invoice.user_id}`}
                                variant='neutral'
                                size='sm'
                                copyText={String(invoice.user_id)}
                              />
                            )}
                          </div>
                          <div className='text-muted-foreground text-xs'>
                            {formatTimestamp(invoice.create_time)}
                          </div>
                        </div>
                        <StatusBadge
                          label={t(statusConfig.label)}
                          variant={statusConfig.variant}
                          showDot
                          copyable={false}
                        />
                      </div>

                      <div className='mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:grid-cols-3 sm:gap-4'>
                        <div className='space-y-1'>
                          <Label className='text-muted-foreground text-xs'>
                            {t('Invoice Title')}
                          </Label>
                          <div className='text-sm font-medium break-all'>
                            {invoice.title}
                          </div>
                        </div>
                        <div className='space-y-1'>
                          <Label className='text-muted-foreground text-xs'>
                            {t('Tax Number')}
                          </Label>
                          <div className='text-sm font-medium font-mono break-all'>
                            {invoice.tax_no}
                          </div>
                        </div>
                        <div className='space-y-1'>
                          <Label className='text-muted-foreground text-xs'>
                            {t('Email')}
                          </Label>
                          <div className='text-sm break-all'>
                            {invoice.email}
                          </div>
                        </div>
                        <div className='space-y-1'>
                          <Label className='text-muted-foreground text-xs'>
                            {t('Payment')}
                          </Label>
                          <div className='text-sm font-semibold'>
                            {invoice.amount.toFixed(2)}
                          </div>
                        </div>
                        {invoice.invoice_no && (
                          <div className='space-y-1'>
                            <Label className='text-muted-foreground text-xs'>
                              {t('Invoice Number')}
                            </Label>
                            <code className='font-mono text-sm font-medium'>
                              {invoice.invoice_no}
                            </code>
                          </div>
                        )}
                        {invoice.review_note && (
                          <div className='col-span-2 space-y-1 sm:col-span-1'>
                            <Label className='text-muted-foreground text-xs'>
                              {t('Review Note')}
                            </Label>
                            <div className='text-sm break-all'>
                              {invoice.review_note}
                            </div>
                          </div>
                        )}
                      </div>

                      {isAdmin && invoice.status === 'pending' && (
                        <div className='mt-4 flex justify-end gap-2'>
                          <Button
                            size='sm'
                            variant='outline'
                            onClick={() =>
                              openReviewDialog({
                                invoice,
                                action: 'reject',
                              })
                            }
                            disabled={reviewing}
                          >
                            {t('Reject')}
                          </Button>
                          <Button
                            size='sm'
                            onClick={() =>
                              openReviewDialog({
                                invoice,
                                action: 'approve',
                              })
                            }
                            disabled={reviewing}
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
                  onClick={() => setPage(page - 1)}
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
                  onClick={() => setPage(page + 1)}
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

      <AlertDialog
        open={!!reviewTarget}
        onOpenChange={(open) => !open && setReviewTarget(null)}
      >
        <AlertDialogContent className='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-md'>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {reviewTarget?.action === 'approve'
                ? t('Approve Invoice Request')
                : t('Reject Invoice Request')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {reviewTarget?.action === 'approve'
                ? t('Enter the invoice number after issuing the e-VAT ordinary invoice. It will be delivered to the user by email.')
                : t('The request will be rejected and the user can submit a new request for the same order.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {reviewTarget?.action === 'approve' && (
            <div className='space-y-2'>
              <Label
                htmlFor='invoice-approve-number'
                className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
              >
                {t('Invoice Number')}
              </Label>
              <Input
                id='invoice-approve-number'
                value={invoiceNo}
                onChange={(e) => setInvoiceNo(e.target.value)}
                maxLength={255}
                className='font-mono'
              />
            </div>
          )}
          {reviewTarget?.action === 'reject' && (
            <div className='space-y-2'>
              <Label
                htmlFor='invoice-reject-note'
                className='text-muted-foreground text-xs font-medium tracking-wider uppercase'
              >
                {t('Rejection Reason')}
              </Label>
              <Textarea
                id='invoice-reject-note'
                value={rejectNote}
                onChange={(e) => setRejectNote(e.target.value)}
                maxLength={255}
                rows={3}
              />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={reviewing}>
              {t('Cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmReview}
              disabled={
                reviewing ||
                (reviewTarget?.action === 'approve' &&
                  invoiceNo.trim().length === 0) ||
                (reviewTarget?.action === 'reject' &&
                  rejectNote.trim().length === 0)
              }
            >
              {reviewing ? t('Processing...') : t('Confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
