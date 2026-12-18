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
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { api } from '@/lib/api'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useUpdateOption } from '../hooks/use-update-option'

interface KycConfigStatus {
  provider: string
  aliyun_credentials: boolean
  pii_key: boolean
  scene_id: boolean
  biz_check: boolean
}

const kycSchema = z.object({
  KYCEnabled: z.boolean(),
  KYCPersonalEnabled: z.boolean(),
  KYCEnterpriseEnabled: z.boolean(),
  KYCSceneId: z.string(),
  KYCMaxAttemptsPerDay: z.number().int().min(1).max(1000),
  KYCBizCheckEnabled: z.boolean(),
  KYCBizCheckSceneCode: z.string(),
  KYCBizCheckVerifyType: z.string(),
  KYCAccessKeyId: z.string(),
  KYCAccessKeySecret: z.string(),
  KYCAesKey: z.string(),
  KYCProvider: z.string(),
})

type KycFormValues = z.infer<typeof kycSchema>

type KycSectionProps = {
  defaultValues: KycFormValues
}

function StatusRow({
  label,
  ok,
  okText,
  failText,
}: {
  label: string
  ok: boolean | undefined
  okText: string
  failText: string
}) {
  let statusText = failText
  if (ok === undefined) {
    statusText = '—'
  } else if (ok) {
    statusText = okText
  }

  return (
    <div className='flex items-center justify-between py-1 text-sm'>
      <span>{label}</span>
      <span className={ok ? 'text-emerald-600' : 'text-destructive'}>
        {statusText}
      </span>
    </div>
  )
}

export function KycSettingsSection({ defaultValues }: KycSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()
  const [status, setStatus] = useState<KycConfigStatus | null>(null)

  useEffect(() => {
    void (async () => {
      try {
        const res = await api.get('/api/option/kyc/config/status')
        const body = res.data as {
          success: boolean
          data?: KycConfigStatus
        }
        if (body.success && body.data) setStatus(body.data)
      } catch {
        setStatus(null)
      }
    })()
  }, [])

  const form = useForm<KycFormValues>({
    resolver: zodResolver(kycSchema),
    mode: 'onChange',
    defaultValues,
  })

  useEffect(() => {
    form.reset(defaultValues)
  }, [defaultValues, form])

  const enabled = form.watch('KYCEnabled')
  const enterpriseEnabled = form.watch('KYCEnterpriseEnabled')

  const credentialsReady =
    !!status?.aliyun_credentials && !!status?.pii_key && !!status?.scene_id

  const onSubmit = async (values: KycFormValues) => {
    const updates = Object.entries(values).filter(
      ([key, value]) => value !== defaultValues[key as keyof KycFormValues]
    )
    for (const [key, value] of updates) {
      await updateOption.mutateAsync({ key, value: value ?? '' })
    }
  }

  return (
    <SettingsSection title={t('Identity Verification')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
            saveLabel='Save identity verification settings'
          />

          <div className='rounded-lg border p-3'>
            <div className='mb-1 text-sm font-medium'>
              {t('Configuration status')}
            </div>
            <StatusRow
              label={t('Aliyun credentials')}
              ok={status?.aliyun_credentials}
              okText={t('Configured')}
              failText={t('Not configured')}
            />
            <StatusRow
              label={t('PII encryption key')}
              ok={status?.pii_key}
              okText={t('Configured')}
              failText={t('Not configured')}
            />
            <StatusRow
              label={t('Verification scene ID')}
              ok={status?.scene_id}
              okText={t('Configured')}
              failText={t('Not configured')}
            />
          </div>

          {enabled && !credentialsReady ? (
            <Alert variant='destructive'>
              <AlertDescription>
                {t(
                  'Identity verification cannot be enabled safely: configure the Aliyun credentials, the PII encryption key and the verification scene ID first.'
                )}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className='space-y-4 rounded-lg border p-3'>
            <div className='text-sm font-medium'>
              {t('Credential configuration')}
            </div>
            <FormField
              control={form.control}
              name='KYCAccessKeyId'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Aliyun Access Key ID')}</FormLabel>
                  <FormControl>
                    <Input {...field} />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'The AccessKey ID of a RAM sub-account granted only the Cloudauth permissions.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='KYCAccessKeySecret'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Aliyun Access Key Secret')}</FormLabel>
                  <FormControl>
                    <Input type='password' {...field} />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Stored in the system configuration, never displayed in plaintext.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name='KYCAesKey'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('PII encryption key')}</FormLabel>
                  <FormControl>
                    <Input type='password' {...field} />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Encrypts the stored identity data. Set it once and never change it: switching the key makes previously stored data undecryptable.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <FormField
            control={form.control}
            name='KYCEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Enable identity verification gate')}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'Unverified accounts are blocked from every authenticated API and the dashboard until they complete verification.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='KYCPersonalEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t('Enable personal verification (Alipay face scan)')}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'The user scans the code with Alipay and completes face verification against the authority database.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <FormField
            control={form.control}
            name='KYCEnterpriseEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>
                    {t(
                      'Enable enterprise verification (legal representative face scan)'
                    )}
                  </FormLabel>
                  <FormDescription>
                    {t(
                      'The legal representative completes face verification, then the enterprise registration information is checked.'
                    )}
                  </FormDescription>
                </SettingsSwitchContent>
                <FormControl>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </FormControl>
              </SettingsSwitchItem>
            )}
          />

          <div className='grid gap-4 md:grid-cols-2'>
            <FormField
              control={form.control}
              name='KYCSceneId'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('Verification scene ID (SceneId)')}</FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={1}
                      {...field}
                      onChange={(e) => field.onChange(e.target.value)}
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'The numeric scene ID from the Aliyun Cloudauth console.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name='KYCMaxAttemptsPerDay'
              render={({ field }) => (
                <FormItem>
                  <FormLabel>
                    {t('Max verification attempts per day')}
                  </FormLabel>
                  <FormControl>
                    <Input
                      type='number'
                      min={1}
                      step={1}
                      {...field}
                      onChange={(e) =>
                        field.onChange(Number.parseInt(e.target.value) || 1)
                      }
                    />
                  </FormControl>
                  <FormDescription>
                    {t(
                      'Daily per-user limit on verification sessions, guarding against ID enumeration and provider billing abuse.'
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {enterpriseEnabled ? (
            <>
              <FormField
                control={form.control}
                name='KYCBizCheckEnabled'
                render={({ field }) => (
                  <SettingsSwitchItem>
                    <SettingsSwitchContent>
                      <FormLabel>
                        {t('Enable enterprise business check')}
                      </FormLabel>
                      <FormDescription>
                        {t(
                          'After the face scan, the legal representative is checked against the enterprise registration record via a marketplace API.'
                        )}
                      </FormDescription>
                    </SettingsSwitchContent>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </SettingsSwitchItem>
                )}
              />

              <div className='grid gap-4 md:grid-cols-2'>
                <FormField
                  control={form.control}
                  name='KYCBizCheckSceneCode'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Business check scene code')}</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder='enterprise_kyc' />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Custom scene code for the enterprise identity verification API, letters, digits and underscores only.'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name='KYCBizCheckVerifyType'
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('Enterprise element verification type')}
                      </FormLabel>
                      <FormControl>
                        <Select
                          items={[
                            {
                              value: 'ENT_4META',
                              label: t(
                                'Four elements (name + credit code + legal person name + legal person ID)'
                              ),
                            },
                            {
                              value: 'ENT_3META',
                              label: t(
                                'Three elements (name + credit code + legal person name)'
                              ),
                            },
                            {
                              value: 'ENT_2META',
                              label: t('Two elements (name + credit code)'),
                            },
                          ]}
                          value={field.value}
                          onValueChange={field.onChange}
                        >
                          <SelectTrigger className='w-full'>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value='ENT_4META'>
                              {t(
                                'Four elements (name + credit code + legal person name + legal person ID)'
                              )}
                            </SelectItem>
                            <SelectItem value='ENT_3META'>
                              {t(
                                'Three elements (name + credit code + legal person name)'
                              )}
                            </SelectItem>
                            <SelectItem value='ENT_2META'>
                              {t('Two elements (name + credit code)')}
                            </SelectItem>
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormDescription>
                        {t(
                          'Number of enterprise registration elements verified against the authority database; four elements also checks the legal person ID number.'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </>
          ) : null}
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
