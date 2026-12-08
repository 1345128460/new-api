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
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Spinner } from '@/components/ui/spinner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { getSelf } from '@/lib/api'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import {
  getVerificationStatus,
  startVerification,
  type VerificationStatusData,
  type VerificationType,
} from './api'

declare global {
  interface Window {
    getMetaInfo?: () => unknown
  }
}

// Aliyun's verification trigger script injects window.getMetaInfo(); the
// PC/H5 web scheme refuses to return a CertifyUrl without the MetaInfo it
// produces, so it must be collected on the page in real time.
const META_INFO_SCRIPT_URL =
  'https://o.alicdn.com/yd-cloudauth/cloudauth-cdn/jsvm_all.js'
let metaInfoScriptPromise: Promise<void> | null = null

function loadMetaInfoScript(): Promise<void> {
  if (window.getMetaInfo) return Promise.resolve()
  metaInfoScriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = META_INFO_SCRIPT_URL
    script.async = true
    script.addEventListener('load', () => resolve())
    script.addEventListener('error', () => {
      metaInfoScriptPromise = null
      reject(new Error('Failed to load the verification device script'))
    })
    document.head.appendChild(script)
  })
  return metaInfoScriptPromise
}

type Phase = 'loading' | 'form' | 'verifying' | 'success'

const POLL_INTERVAL_MS = 5000

const SESSION_TERMINAL_STATUSES = new Set([5, 6]) // failed / expired

export function VerifyIdentity() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const setUser = useAuthStore((state) => state.auth.setUser)

  const [phase, setPhase] = useState<Phase>('loading')
  const [status, setStatus] = useState<VerificationStatusData | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [idType, setIdType] = useState('idcard')
  const [personalName, setPersonalName] = useState('')
  const [personalIdNumber, setPersonalIdNumber] = useState('')
  const [enterpriseName, setEnterpriseName] = useState('')
  const [enterpriseIdNumber, setEnterpriseIdNumber] = useState('')
  const [companyName, setCompanyName] = useState('')
  const [creditCode, setCreditCode] = useState('')

  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (pollRef.current) clearInterval(pollRef.current)
    }
  }, [])

  const finishVerified = useCallback(async () => {
    setPhase('success')
    if (pollRef.current) clearInterval(pollRef.current)
    try {
      const res = await getSelf()
      const self = (
        res as {
          data?: { kyc_verified?: boolean; kyc_status?: string }
        }
      ).data
      const user = useAuthStore.getState().auth.user
      if (user && self) {
        setUser({
          ...user,
          kyc_verified: self.kyc_verified ?? true,
          kyc_status: (self.kyc_status as 'verified' | 'exempt') ?? 'verified',
        })
      }
    } catch {
      // The gate re-checks on navigation, so a self refresh failure is not fatal.
    }
    if (!mountedRef.current) return
    setTimeout(() => {
      if (mountedRef.current) void navigate({ to: '/dashboard', replace: true })
    }, 1200)
  }, [navigate, setUser])

  const backToForm = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current)
    setPhase('form')
  }, [])

  const pollStatus = useCallback(async () => {
    try {
      const data = await getVerificationStatus()
      if (!mountedRef.current) return
      if (data.verified) {
        void finishVerified()
        return
      }
      const session = data.session
      if (!session || SESSION_TERMINAL_STATUSES.has(session.status)) {
        backToForm()
        if (session?.fail_reason) setErrorMessage(session.fail_reason)
      }
    } catch {
      // transient polling errors are ignored; the next tick retries
    }
  }, [backToForm, finishVerified])

  const beginPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current)
    pollRef.current = setInterval(() => {
      void pollStatus()
    }, POLL_INTERVAL_MS)
  }, [pollStatus])

  useEffect(() => {
    void (async () => {
      try {
        const data = await getVerificationStatus()
        if (!mountedRef.current) return
        setStatus(data)
        if (data.verified) {
          void finishVerified()
          return
        }
        const active = data.session
        if (
          active &&
          !SESSION_TERMINAL_STATUSES.has(active.status) &&
          active.expires_at &&
          active.expires_at > Date.now() / 1000
        ) {
          setPhase('verifying')
          beginPolling()
          return
        }
        setPhase('form')
      } catch (error) {
        if (!mountedRef.current) return
        setErrorMessage(getServerErrorMessage(error, 'Failed to load verification status'))
        setPhase('form')
      }
    })()
  }, [beginPolling, finishVerified])

  const submit = useCallback(
    async (type: VerificationType) => {
      setSubmitting(true)
      setErrorMessage('')
      try {
        await loadMetaInfoScript()
        // The script's getMetaInfo() returns an object (deviceType/ua/
        // bioMetaInfo/...), while the provider MetaInfo parameter is a JSON
        // string; serialize it so the backend can pass it through unchanged.
        const rawMetaInfo = window.getMetaInfo?.()
        let metaInfo = ''
        if (typeof rawMetaInfo === 'string') {
          metaInfo = rawMetaInfo
        } else if (rawMetaInfo) {
          metaInfo = JSON.stringify(rawMetaInfo)
        }
        if (!metaInfo) {
          setErrorMessage(
            t('Device information is missing, please refresh the page and try again')
          )
          setSubmitting(false)
          return
        }
        const data = await startVerification({
          type,
          real_name: type === 'personal' ? personalName : enterpriseName,
          id_number: type === 'personal' ? personalIdNumber : enterpriseIdNumber,
          ...(type === 'enterprise'
            ? { company_name: companyName, credit_code: creditCode }
            : {}),
          meta_info: metaInfo,
        })
        // Aliyun web flow: load the CertifyUrl in this browser to start face
        // verification. Keep the spinner while the browser navigates away;
        // the provider redirects back to the configured ReturnUrl afterwards.
        window.location.href = data.certify_url
      } catch (error) {
        setErrorMessage(getServerErrorMessage(error, 'Verification request failed'))
        setSubmitting(false)
      }
    },
    [companyName, creditCode, enterpriseIdNumber, enterpriseName, personalIdNumber, personalName, t]
  )

  if (phase === 'loading') {
    return (
      <div className='flex min-h-[60vh] items-center justify-center'>
        <Spinner className='size-8' />
      </div>
    )
  }

  if (phase === 'success') {
    return (
      <div className='flex min-h-[60vh] items-center justify-center px-4'>
        <Card className='w-full max-w-md text-center'>
          <CardHeader>
            <CardTitle>{t('Verification complete')}</CardTitle>
            <CardDescription>{t('Identity verified. Redirecting...')}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    )
  }

  if (phase === 'verifying') {
    return (
      <div className='flex min-h-[60vh] items-center justify-center px-4'>
        <Card className='w-full max-w-md'>
          <CardHeader className='text-center'>
            <CardTitle>{t('Identity Verification')}</CardTitle>
            <CardDescription>
              {t('Waiting for the verification result...')}
            </CardDescription>
          </CardHeader>
          <CardContent className='flex flex-col items-center gap-4'>
            <Spinner className='size-6' />
            <Button variant='outline' onClick={backToForm}>
              {t('Back')}
            </Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className='flex min-h-[60vh] items-center justify-center px-4 py-8'>
      <Card className='w-full max-w-lg'>
        <CardHeader>
          <div className='flex items-center justify-between'>
            <CardTitle>{t('Identity Verification')}</CardTitle>
            {status?.verified ? (
              <Badge variant='secondary'>{t('Verified')}</Badge>
            ) : null}
          </div>
          <CardDescription>
            {t(
              'Identity verification is required before using this service. Choose one method to verify.'
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {errorMessage ? (
            <div className='text-destructive mb-4 text-sm'>{errorMessage}</div>
          ) : null}
          <Tabs defaultValue='personal'>
            <TabsList className='w-full'>
              {status?.personal_enabled ? (
                <TabsTrigger value='personal' className='flex-1'>
                  {t('Personal verification')}
                </TabsTrigger>
              ) : null}
              {status?.enterprise_enabled ? (
                <TabsTrigger value='enterprise' className='flex-1'>
                  {t('Enterprise verification')}
                </TabsTrigger>
              ) : null}
            </TabsList>

            {status?.personal_enabled ? (
              <TabsContent value='personal' className='mt-4 space-y-4'>
                <div className='space-y-2'>
                  <Label>{t('ID type')}</Label>
                  <Select value={idType} onValueChange={setIdType}>
                    <SelectTrigger className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value='idcard'>
                        {t('Resident ID card')}
                      </SelectItem>
                      <SelectItem value='passport' disabled>
                        {t('Passport (not supported yet)')}
                      </SelectItem>
                      <SelectItem value='hmt' disabled>
                        {t('Hong Kong/Macao/Taiwan ID (not supported yet)')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className='space-y-2'>
                  <Label htmlFor='kyc-personal-name'>{t('Full name')}</Label>
                  <Input
                    id='kyc-personal-name'
                    value={personalName}
                    onChange={(event) => setPersonalName(event.target.value)}
                    placeholder={t('Enter the name on your ID card')}
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor='kyc-personal-id'>
                    {t('ID number')}
                  </Label>
                  <Input
                    id='kyc-personal-id'
                    value={personalIdNumber}
                    onChange={(event) => setPersonalIdNumber(event.target.value)}
                    placeholder={t('Enter your 18-digit ID number')}
                  />
                </div>
                <Button
                  className='w-full'
                  disabled={submitting || !personalName || !personalIdNumber}
                  onClick={() => void submit('personal')}
                >
                  {submitting ? <Spinner className='size-4' /> : null}
                  {t('Start verification')}
                </Button>
              </TabsContent>
            ) : null}

            {status?.enterprise_enabled ? (
              <TabsContent value='enterprise' className='mt-4 space-y-4'>
                <p className='text-muted-foreground text-sm'>
                  {t(
                    'The legal representative scans the code with Alipay and completes face verification, then the enterprise information is checked against the registration record.'
                  )}
                </p>
                <div className='space-y-2'>
                  <Label htmlFor='kyc-company-name'>{t('Company name')}</Label>
                  <Input
                    id='kyc-company-name'
                    value={companyName}
                    onChange={(event) => setCompanyName(event.target.value)}
                    placeholder={t('Enter the registered company name')}
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor='kyc-credit-code'>
                    {t('Unified social credit code')}
                  </Label>
                  <Input
                    id='kyc-credit-code'
                    value={creditCode}
                    onChange={(event) => setCreditCode(event.target.value)}
                    placeholder={t('Enter the 18-digit unified social credit code')}
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor='kyc-enterprise-name'>
                    {t('Legal representative name')}
                  </Label>
                  <Input
                    id='kyc-enterprise-name'
                    value={enterpriseName}
                    onChange={(event) => setEnterpriseName(event.target.value)}
                    placeholder={t('Enter the name of the legal representative')}
                  />
                </div>
                <div className='space-y-2'>
                  <Label htmlFor='kyc-enterprise-id'>
                    {t('Legal representative ID number')}
                  </Label>
                  <Input
                    id='kyc-enterprise-id'
                    value={enterpriseIdNumber}
                    onChange={(event) => setEnterpriseIdNumber(event.target.value)}
                    placeholder={t('Enter the legal representative ID number')}
                  />
                </div>
                <Button
                  className='w-full'
                  disabled={
                    submitting ||
                    !companyName ||
                    !creditCode ||
                    !enterpriseName ||
                    !enterpriseIdNumber
                  }
                  onClick={() => void submit('enterprise')}
                >
                  {submitting ? <Spinner className='size-4' /> : null}
                  {t('Start verification')}
                </Button>
              </TabsContent>
            ) : null}
          </Tabs>
        </CardContent>
      </Card>
    </div>
  )
}
