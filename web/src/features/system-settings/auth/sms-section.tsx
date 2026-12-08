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
import { useMemo } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import * as z from 'zod'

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
import { Switch } from '@/components/ui/switch'

import {
  SettingsForm,
  SettingsSwitchContent,
  SettingsSwitchItem,
} from '../components/settings-form-layout'
import { SettingsPageFormActions } from '../components/settings-page-context'
import { SettingsSection } from '../components/settings-section'
import { useResetForm } from '../hooks/use-reset-form'
import { useUpdateOption } from '../hooks/use-update-option'

const smsSettingsSchema = z.object({
  SmsVerificationEnabled: z.boolean(),
  SmsAccessKeyId: z.string(),
  SmsAccessKeySecret: z.string(),
  SmsSignName: z.string(),
  SmsTemplateCode: z.string(),
  SmsVerificationValidMinutes: z.number().int().min(1).max(15),
})

type SmsSettingsFormValues = z.infer<typeof smsSettingsSchema>

type SmsSettingsSectionProps = {
  defaultValues: SmsSettingsFormValues
}

export function SmsSettingsSection({ defaultValues }: SmsSettingsSectionProps) {
  const { t } = useTranslation()
  const updateOption = useUpdateOption()

  const formDefaults = useMemo<SmsSettingsFormValues>(
    () => ({ ...defaultValues }),
    [defaultValues]
  )

  const form = useForm<SmsSettingsFormValues>({
    resolver: zodResolver(smsSettingsSchema),
    defaultValues: formDefaults,
  })

  useResetForm(form, formDefaults)

  const onSubmit = async (data: SmsSettingsFormValues) => {
    const updates: Array<{ key: string; value: string | boolean }> = []

    Object.entries(data).forEach(([key, value]) => {
      if (value !== defaultValues[key as keyof typeof defaultValues]) {
        updates.push({ key, value })
      }
    })

    for (const update of updates) {
      await updateOption.mutateAsync(update)
    }
  }

  return (
    <SettingsSection title={t('SMS Verification')}>
      <Form {...form}>
        <SettingsForm onSubmit={form.handleSubmit(onSubmit)}>
          <SettingsPageFormActions
            onSave={form.handleSubmit(onSubmit)}
            isSaving={updateOption.isPending}
          />
          <FormField
            control={form.control}
            name='SmsVerificationEnabled'
            render={({ field }) => (
              <SettingsSwitchItem>
                <SettingsSwitchContent>
                  <FormLabel>{t('SMS Verification')}</FormLabel>
                  <FormDescription>
                    {t(
                      'Require a mainland China phone number with SMS verification for registration and sign-in; accounts without a phone will be asked to bind one'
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
            name='SmsAccessKeyId'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('AccessKey ID (Aliyun)')}</FormLabel>
                <FormControl>
                  <Input placeholder='LTAI...' autoComplete='off' {...field} />
                </FormControl>
                <FormDescription>
                  {t('Aliyun RAM access key ID used to call the SMS API')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='SmsAccessKeySecret'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('AccessKey Secret (Aliyun)')}</FormLabel>
                <FormControl>
                  <Input
                    type='password'
                    autoComplete='new-password'
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  {t('Aliyun RAM access key secret used to call the SMS API')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='SmsSignName'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('SMS signature name')}</FormLabel>
                <FormControl>
                  <Input
                    placeholder={t('SMS signature approved in Aliyun')}
                    {...field}
                  />
                </FormControl>
                <FormDescription>
                  {t('The signature name approved in the Aliyun SMS console')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='SmsTemplateCode'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('SMS template code')}</FormLabel>
                <FormControl>
                  <Input placeholder='SMS_12345678' {...field} />
                </FormControl>
                <FormDescription>
                  {t(
                    'The verification code template code; the template must contain the ${code} and ${time} variables (time is the validity in minutes, filled automatically)'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name='SmsVerificationValidMinutes'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('SMS code validity (minutes)')}</FormLabel>
                <FormControl>
                  <Input
                    type='number'
                    min={1}
                    max={15}
                    step={1}
                    {...field}
                    onChange={(e) =>
                      field.onChange(Number.parseInt(e.target.value) || 5)
                    }
                  />
                </FormControl>
                <FormDescription>
                  {t(
                    'How long the SMS verification code stays valid, 1–15 minutes; keep it consistent with the approved template content'
                  )}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        </SettingsForm>
      </Form>
    </SettingsSection>
  )
}
