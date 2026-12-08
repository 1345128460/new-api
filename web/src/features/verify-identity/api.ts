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
import { api } from '@/lib/api'

export type VerificationType = 'personal' | 'enterprise'

export interface VerificationSessionView {
  type: VerificationType
  status: number
  certify_url?: string
  expires_at?: number
  fail_reason?: string
}

export interface VerificationInfoView {
  id: number
  user_id: number
  type: VerificationType
  status: number
  method: string
  verified_at: number
  real_name?: string
  id_number?: string
  company_name?: string
  credit_code?: string
}

export interface VerificationStatusData {
  verified: boolean
  kyc_enabled: boolean
  personal_enabled: boolean
  enterprise_enabled: boolean
  session?: VerificationSessionView
  verification?: VerificationInfoView
}

export interface StartVerificationData {
  certify_id: string
  certify_url: string
  expires_at: number
  status: number
}

interface ApiEnvelope<T> {
  success: boolean
  message?: string
  data?: T
}

async function unwrap<T>(promise: Promise<{ data: ApiEnvelope<T> }>): Promise<T> {
  const res = await promise
  const body = res.data
  if (!body.success) {
    throw new Error(body.message || 'Verification request failed')
  }
  return body.data as T
}

export function getVerificationStatus(): Promise<VerificationStatusData> {
  return unwrap<VerificationStatusData>(api.get('/api/user/verification/status'))
}

export interface StartVerificationInput {
  type: VerificationType
  real_name: string
  id_number: string
  company_name?: string
  credit_code?: string
}

// Creates the provider session and returns the certify_url that opens
// directly in Alipay: desktops render it as a QR code, mobiles hand it to
// the Alipay app.
export function startVerification(
  input: StartVerificationInput
): Promise<StartVerificationData> {
  return unwrap<StartVerificationData>(
    api.post('/api/user/verification/start', input)
  )
}
