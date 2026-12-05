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
import i18next from 'i18next'
import { useState, useCallback } from 'react'
import { toast } from 'sonner'

import { handleServerError } from '@/lib/handle-server-error'

import {
  requestAlipayDirectPayment,
  requestWechatDirectPayment,
  isApiSuccess,
} from '../api'
import { getPaymentErrorTranslation } from '../lib'

/**
 * Hook for the Alipay direct gateway — requests a signed page-pay URL and
 * redirects the current tab to it (Alipay returns the user via return_url).
 */
export function useAlipayDirectPayment() {
  const [processing, setProcessing] = useState(false)

  const processAlipayDirectPayment = useCallback(
    async (topupAmount: number) => {
      setProcessing(true)

      try {
        const response = await requestAlipayDirectPayment({
          amount: Math.floor(topupAmount),
        })

        if (isApiSuccess(response) && response.url) {
          window.location.href = response.url
          toast.success(i18next.t('Redirecting to payment page...'))
          return true
        }

        handleServerError(response, i18next.t('Payment request failed'), {
          title: getPaymentErrorTranslation(response),
        })
        return false
      } catch (error) {
        handleServerError(error, i18next.t('Payment request failed'))
        return false
      } finally {
        setProcessing(false)
      }
    },
    []
  )

  return { processing, processAlipayDirectPayment }
}

/**
 * Hook for the WeChat Pay direct gateway (APIv3 Native) — requests a
 * code_url and exposes it for QR-code rendering.
 */
export function useWechatDirectPayment() {
  const [processing, setProcessing] = useState(false)
  const [codeUrl, setCodeUrl] = useState('')
  const [qrOpen, setQrOpen] = useState(false)

  const processWechatDirectPayment = useCallback(
    async (topupAmount: number) => {
      setProcessing(true)

      try {
        const response = await requestWechatDirectPayment({
          amount: Math.floor(topupAmount),
        })

        if (isApiSuccess(response) && response.data?.code_url) {
          setCodeUrl(response.data.code_url)
          setQrOpen(true)
          toast.success(i18next.t('WeChat Pay QR code generated'))
          return true
        }

        handleServerError(response, i18next.t('Payment request failed'), {
          title: getPaymentErrorTranslation(response),
        })
        return false
      } catch (error) {
        handleServerError(error, i18next.t('Payment request failed'))
        return false
      } finally {
        setProcessing(false)
      }
    },
    []
  )

  return { processing, codeUrl, qrOpen, setQrOpen, processWechatDirectPayment }
}
