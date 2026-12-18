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
import {
  ArrowLeft,
  Building2,
  ChevronRight,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Alert, AlertTitle } from '@/components/ui/alert'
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
import { Checkbox } from '@/components/ui/checkbox'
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
import { useStatus } from '@/hooks/use-status'
import { getSelf } from '@/lib/api'
import { getServerErrorMessage } from '@/lib/server-error-message'
import { useAuthStore } from '@/stores/auth-store'

import {
  getVerificationStatus,
  startVerification,
  type VerificationStatusData,
  type VerificationType,
} from './api'

function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

const POLL_INTERVAL_MS = 5000

// Session statuses: 4 passed, 5 failed, 6 expired.
const SESSION_TERMINAL_STATUSES = new Set([5, 6])

// Mobile devices jump straight into the Alipay app; desktops show the
// certifyUrl as a QR code for the Alipay scanner.
const isMobileDevice = /android|iphone|ipod|ipad|mobile/i.test(
  navigator.userAgent
)

export function VerifyIdentity() {
  return <DashboardVerificationFlow />
}

function DashboardVerificationFlow() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const setUser = useAuthStore((state) => state.auth.setUser)
  const { status: siteStatus } = useStatus()
  const platformName = siteStatus?.system_name || 'New API'

  const [phase, setPhase] = useState<
    'loading' | 'form' | 'qrcode' | 'verifying' | 'success'
  >('loading')
  const [status, setStatus] = useState<VerificationStatusData | null>(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [submitting, setSubmitting] = useState(false)

  const [verifyType, setVerifyType] = useState<VerificationType>('personal')
  const [selectedType, setSelectedType] = useState<VerificationType | null>(
    null
  )
  const [consented, setConsented] = useState(false)
  const [qrUrl, setQrUrl] = useState('')
  const [qrExpiresAt, setQrExpiresAt] = useState(0)
  const [qrRemaining, setQrRemaining] = useState(0)
  const [checking, setChecking] = useState(false)
  const [manualHint, setManualHint] = useState(false)

  const checkingRef = useRef(false)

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
    setQrUrl('')
    setQrExpiresAt(0)
    setManualHint(false)
    setPhase('form')
  }, [])

  // Returns true when the status call reached a settled outcome (verified or
  // a terminal session); false means "still in flight" or a transient error.
  const pollStatus = useCallback(async (): Promise<boolean> => {
    try {
      const data = await getVerificationStatus()
      if (!mountedRef.current) return false
      if (data.verified) {
        void finishVerified()
        return true
      }
      const session = data.session
      // The provider session may not be visible on the first ticks; keep
      // polling and only leave on a terminal status.
      if (!session) return false
      if (SESSION_TERMINAL_STATUSES.has(session.status)) {
        backToForm()
        if (session.fail_reason) setErrorMessage(session.fail_reason)
        return true
      }
      return false
    } catch {
      // transient polling errors are ignored; the next tick retries
      return false
    }
  }, [backToForm, finishVerified])

  // Manual status check for the "I have completed the verification" button:
  // covers the moment right after the face scan and the poll suspension of
  // backgrounded mobile pages.
  const manualCheck = useCallback(async () => {
    if (checkingRef.current) return
    checkingRef.current = true
    setChecking(true)
    const settled = await pollStatus()
    if (!mountedRef.current) return
    checkingRef.current = false
    setChecking(false)
    if (!settled) {
      setManualHint(true)
      setTimeout(() => {
        if (mountedRef.current) setManualHint(false)
      }, 4000)
    }
  }, [pollStatus])

  // Browsers suspend timers in background pages; refresh immediately when
  // the user comes back from Alipay.
  useEffect(() => {
    if (phase !== 'qrcode' && phase !== 'verifying') return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void pollStatus()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [phase, pollStatus])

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
          // Resume an in-flight session: desktops re-show the QR code,
          // mobiles keep waiting for the Alipay result.
          if (!isMobileDevice && active.certify_url) {
            setQrUrl(active.certify_url)
            setQrExpiresAt(active.expires_at)
            setPhase('qrcode')
          } else {
            setPhase('verifying')
          }
          beginPolling()
          return
        }
        setPhase('form')
      } catch (error) {
        if (!mountedRef.current) return
        setErrorMessage(
          getServerErrorMessage(error, 'Failed to load verification status')
        )
        setPhase('form')
      }
    })()
  }, [beginPolling, finishVerified])

  // QR countdown; the certifyUrl behind it is short-lived.
  useEffect(() => {
    if (phase !== 'qrcode' || !qrExpiresAt) return
    const tick = () => {
      const left = Math.max(0, Math.round(qrExpiresAt - Date.now() / 1000))
      setQrRemaining(left)
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [phase, qrExpiresAt])

  const identityInput = (type: VerificationType) => ({
    type,
    real_name: type === 'personal' ? personalName : enterpriseName,
    id_number: type === 'personal' ? personalIdNumber : enterpriseIdNumber,
    ...(type === 'enterprise'
      ? { company_name: companyName, credit_code: creditCode }
      : {}),
  })

  // Mobile: hand the certifyUrl to the Alipay app, which opens face
  // verification directly. When Alipay is missing the page stays put and
  // the status polling keeps running.
  const startDirect = async (type: VerificationType) => {
    setSubmitting(true)
    setErrorMessage('')
    try {
      const data = await startVerification(identityInput(type))
      setVerifyType(type)
      window.location.href = `alipays://platformapi/startapp?appId=20000067&url=${encodeURIComponent(data.certify_url)}`
      setSubmitting(false)
      setPhase('verifying')
      beginPolling()
    } catch (error) {
      setErrorMessage(
        getServerErrorMessage(error, 'Verification request failed')
      )
      setSubmitting(false)
    }
  }

  // Desktop: show the certifyUrl as a QR code for the Alipay scanner; the
  // scanning phone goes straight into face verification in Alipay.
  const startQr = async (type: VerificationType) => {
    setSubmitting(true)
    setErrorMessage('')
    try {
      const data = await startVerification(identityInput(type))
      if (!mountedRef.current) return
      setVerifyType(type)
      setQrUrl(data.certify_url)
      setQrExpiresAt(data.expires_at)
      setPhase('qrcode')
      beginPolling()
    } catch (error) {
      setErrorMessage(
        getServerErrorMessage(error, 'Verification request failed')
      )
    } finally {
      setSubmitting(false)
    }
  }

  const submit = (type: VerificationType) => {
    void (isMobileDevice ? startDirect(type) : startQr(type))
  }

  // Legal notice shown at the top of the personal verification form.
  const underageNotice = (
    <Alert variant='destructive'>
      <TriangleAlert />
      <AlertTitle>
        {t(
          'According to applicable laws and regulations, online identity verification is not available to individuals under 18 years old.'
        )}
      </AlertTitle>
    </Alert>
  )

  if (phase === 'loading') {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Identity Verification')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='flex min-h-[50vh] items-center justify-center'>
            <Spinner className='size-8' />
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  if (phase === 'success') {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Identity Verification')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='flex min-h-[50vh] items-center justify-center px-4'>
            <Card className='w-full max-w-md text-center'>
              <CardHeader>
                <CardTitle>{t('Verification complete')}</CardTitle>
                <CardDescription>
                  {t('Identity verified. Redirecting...')}
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  if (phase === 'verifying' || phase === 'qrcode') {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Identity Verification')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Content>
          <div className='flex min-h-[50vh] items-center justify-center px-4'>
            <Card className='w-full max-w-md'>
              <CardHeader className='text-center'>
                <CardTitle>{t('Scan with Alipay')}</CardTitle>
                <CardDescription>
                  {t(
                    'Scan the QR code with Alipay to complete face verification'
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className='flex flex-col items-center gap-4'>
                {phase === 'qrcode' && qrUrl ? (
                  <div className='rounded-lg bg-white p-4'>
                    <QRCodeSVG value={qrUrl} size={200} />
                  </div>
                ) : null}
                {phase === 'qrcode' && qrRemaining === 0 ? (
                  <Button
                    variant='outline'
                    onClick={() => void startQr(verifyType)}
                  >
                    {t('Regenerate QR code')}
                  </Button>
                ) : null}
                {phase === 'qrcode' && qrRemaining > 0 ? (
                  <div className='text-muted-foreground text-sm'>
                    {t('Valid for {{time}}', {
                      time: formatCountdown(qrRemaining),
                    })}
                  </div>
                ) : null}
                <div className='flex items-center gap-2 text-sm'>
                  <Spinner className='size-4' />
                  <span>{t('Waiting for the verification result...')}</span>
                </div>
                {manualHint ? (
                  <div className='text-muted-foreground text-xs'>
                    {t(
                      'No verification result yet, please wait a moment and try again'
                    )}
                  </div>
                ) : null}
                <Button
                  variant='outline'
                  disabled={checking}
                  onClick={() => void manualCheck()}
                >
                  {checking ? <Spinner className='size-4' /> : null}
                  {t('I have completed the verification')}
                </Button>
                <Button variant='outline' onClick={backToForm}>
                  {t('Back')}
                </Button>
              </CardContent>
            </Card>
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  const methods: {
    type: VerificationType
    title: string
    description: string
    icon: LucideIcon
  }[] = []
  if (status?.personal_enabled) {
    methods.push({
      type: 'personal',
      title: t('Personal verification'),
      description: t(
        'Verify your legal name and ID number with an Alipay face scan.'
      ),
      icon: UserRound,
    })
  }
  if (status?.enterprise_enabled) {
    methods.push({
      type: 'enterprise',
      title: t('Enterprise verification'),
      description: t(
        'Verify the company and its legal representative with an Alipay face scan.'
      ),
      icon: Building2,
    })
  }

  if (phase === 'form' && !selectedType) {
    return (
      <SectionPageLayout>
        <SectionPageLayout.Title>
          {t('Identity Verification')}
        </SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          {status?.verified ? (
            <Badge variant='secondary'>{t('Verified')}</Badge>
          ) : null}
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <div className='flex flex-col gap-4'>
            {errorMessage ? (
              <div className='text-destructive text-sm'>{errorMessage}</div>
            ) : null}
            <p className='text-muted-foreground text-sm'>
              {t(
                'Complete identity verification to start using the platform features.'
              )}
            </p>
            {methods.length > 0 ? (
              <div className='grid gap-4 sm:grid-cols-2'>
                {methods.map((method) => (
                  <Card
                    key={method.type}
                    className='hover:border-primary/50 hover:bg-accent/50 cursor-pointer transition-colors'
                    onClick={() => {
                      setErrorMessage('')
                      setConsented(false)
                      setSelectedType(method.type)
                    }}
                  >
                    <CardHeader>
                      <div className='flex items-center gap-2'>
                        <method.icon className='text-primary size-5' />
                        <CardTitle className='text-base'>
                          {method.title}
                        </CardTitle>
                      </div>
                      <CardDescription>{method.description}</CardDescription>
                      <CardAction>
                        <ChevronRight className='text-muted-foreground size-4' />
                      </CardAction>
                    </CardHeader>
                  </Card>
                ))}
              </div>
            ) : (
              <p className='text-muted-foreground text-sm'>
                {t(
                  'Identity verification is not currently available. Please contact the administrator.'
                )}
              </p>
            )}
          </div>
        </SectionPageLayout.Content>
      </SectionPageLayout>
    )
  }

  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>
        {selectedType === 'enterprise'
          ? t('Enterprise verification')
          : t('Personal verification')}
      </SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <Button
          variant='outline'
          size='sm'
          onClick={() => setSelectedType(null)}
        >
          <ArrowLeft className='size-4' />
          {t('Back')}
        </Button>
        {status?.verified ? (
          <Badge variant='secondary'>{t('Verified')}</Badge>
        ) : null}
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='flex flex-col gap-4'>
          {errorMessage ? (
            <div className='text-destructive text-sm'>{errorMessage}</div>
          ) : null}
          {selectedType === 'enterprise' ? (
            <div className='max-w-xl space-y-4'>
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
                  placeholder={t('Enter the enterprise or organization name')}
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
                  placeholder={t(
                    'Enter the unified social credit code of the enterprise or organization'
                  )}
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
                  placeholder={t('Enter the legal representative name')}
                />
              </div>
              <div className='space-y-2'>
                <Label htmlFor='kyc-enterprise-id'>
                  {t('Legal representative ID number')}
                </Label>
                <Input
                  id='kyc-enterprise-id'
                  value={enterpriseIdNumber}
                  onChange={(event) =>
                    setEnterpriseIdNumber(event.target.value)
                  }
                  placeholder={t('Enter the legal representative ID number')}
                />
              </div>
              <div className='border-border/60 bg-muted/40 flex items-start gap-3 rounded-md border p-3'>
                <Checkbox
                  id='kyc-consent'
                  checked={consented}
                  onCheckedChange={(checked) => setConsented(checked === true)}
                  className='mt-0.5'
                />
                <Label
                  htmlFor='kyc-consent'
                  className='text-muted-foreground text-left text-xs leading-5 font-normal'
                >
                  {t(
                    'You understand and agree that {{platform_name}} may, by itself or through a third party, review whether the information you provide during identity verification is true, accurate and valid. You bear all consequences of providing false information.',
                    { platform_name: platformName }
                  )}
                </Label>
              </div>
              <Button
                className='w-full sm:w-auto'
                disabled={
                  submitting ||
                  !consented ||
                  !companyName ||
                  !creditCode ||
                  !enterpriseName ||
                  !enterpriseIdNumber
                }
                onClick={() => submit('enterprise')}
              >
                {submitting ? <Spinner className='size-4' /> : null}
                {t('Start verification')}
              </Button>
            </div>
          ) : (
            <>
              {underageNotice}
              <div className='max-w-xl space-y-4'>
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
                  <Label>{t('ID type')}</Label>
                  <Select
                    items={[
                      { value: 'idcard', label: t('Resident ID card') },
                      {
                        value: 'passport',
                        label: t('Passport (not supported yet)'),
                      },
                      {
                        value: 'hmt',
                        label: t(
                          'Hong Kong/Macao/Taiwan ID (not supported yet)'
                        ),
                      },
                    ]}
                    value={idType}
                    onValueChange={(value) => setIdType(value ?? 'idcard')}
                  >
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
                  <Label htmlFor='kyc-personal-id'>{t('ID number')}</Label>
                  <Input
                    id='kyc-personal-id'
                    value={personalIdNumber}
                    onChange={(event) =>
                      setPersonalIdNumber(event.target.value)
                    }
                    placeholder={t('Enter your 18-digit ID number')}
                  />
                </div>
                <div className='border-border/60 bg-muted/40 flex items-start gap-3 rounded-md border p-3'>
                  <Checkbox
                    id='kyc-consent'
                    checked={consented}
                    onCheckedChange={(checked) =>
                      setConsented(checked === true)
                    }
                    className='mt-0.5'
                  />
                  <Label
                    htmlFor='kyc-consent'
                    className='text-muted-foreground text-left text-xs leading-5 font-normal'
                  >
                    {t(
                      'You understand and agree that {{platform_name}} may, by itself or through a third party, review whether the information you provide during identity verification is true, accurate and valid. You bear all consequences of providing false information.',
                      { platform_name: platformName }
                    )}
                  </Label>
                </div>
                <Button
                  className='w-full sm:w-auto'
                  disabled={
                    submitting ||
                    !consented ||
                    !personalName ||
                    !personalIdNumber
                  }
                  onClick={() => submit('personal')}
                >
                  {submitting ? <Spinner className='size-4' /> : null}
                  {t('Start verification')}
                </Button>
              </div>
            </>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
