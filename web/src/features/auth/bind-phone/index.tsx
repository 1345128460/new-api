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
import { Loader2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { z } from 'zod'

import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { bindPhone, startPhoneBinding } from '@/features/auth/api'
import { AuthLayout } from '@/features/auth/auth-layout'
import { phoneBindFormSchema } from '@/features/auth/constants'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'
import { createServerError } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

export function BindPhoneForm({
  className,
  ...props
}: React.HTMLAttributes<HTMLFormElement>) {
  const { t } = useTranslation()
  const [isLoading, setIsLoading] = useState(false)
  const [isSendingCode, setIsSendingCode] = useState(false)

  const form = useForm<z.infer<typeof phoneBindFormSchema>>({
    resolver: zodResolver(phoneBindFormSchema),
    defaultValues: { phone: '', code: '' },
  })
  const phoneValue = form.watch('phone')

  async function handleSendCode() {
    const phone = form.getValues('phone')
    if (!phone) {
      toast.error(t('Please enter your phone number first'))
      return
    }
    setIsSendingCode(true)
    try {
      const res = await startPhoneBinding(phone)
      if (res?.success) {
        toast.success(t('Verification code sent'))
      } else {
        handleServerError(
          createServerError(res, t('Failed to send verification code'))
        )
      }
    } catch (error) {
      handleServerError(
        AuthOperationError.from(error, t('Failed to send verification code'))
      )
    } finally {
      setIsSendingCode(false)
    }
  }

  async function onSubmit(data: z.infer<typeof phoneBindFormSchema>) {
    setIsLoading(true)
    try {
      const res = await bindPhone({ phone: data.phone, code: data.code })
      if (res?.success) {
        toast.success(t('Phone number bound successfully'))
        window.location.replace('/dashboard')
      } else {
        handleServerError(
          createServerError(res, t('Failed to bind phone number'))
        )
      }
    } catch (error) {
      handleServerError(
        AuthOperationError.from(error, t('Failed to bind phone number'))
      )
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className={cn('grid gap-4', className)}
        {...props}
      >
        <FormField
          control={form.control}
          name='phone'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Phone number')}</FormLabel>
              <FormControl>
                <Input
                  placeholder={t('Enter your phone number')}
                  type='tel'
                  inputMode='numeric'
                  autoComplete='tel'
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className='flex items-end gap-2'>
          <div className='flex-1'>
            <FormField
              control={form.control}
              name='code'
              render={({ field }) => (
                <FormItem>
                  <FormControl>
                    <Input
                      placeholder={t('SMS verification code')}
                      inputMode='numeric'
                      maxLength={6}
                      autoComplete='one-time-code'
                      {...field}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
          <Button
            variant='outline'
            type='button'
            disabled={isSendingCode || !phoneValue}
            onClick={handleSendCode}
          >
            {isSendingCode ? (
              <Loader2 className='h-4 w-4 animate-spin' />
            ) : (
              t('Send code')
            )}
          </Button>
        </div>

        <Button type='submit' className='w-full' disabled={isLoading}>
          {isLoading ? <Loader2 className='h-4 w-4 animate-spin' /> : null}
          {t('Bind phone number')}
        </Button>
      </form>
    </Form>
  )
}

export function BindPhone() {
  const { t } = useTranslation()
  return (
    <AuthLayout>
      <div className='w-full space-y-8'>
        <div className='space-y-3'>
          <h2 className='text-center text-2xl font-semibold tracking-tight sm:text-left'>
            {t('Bind phone number')}
          </h2>
          <p className='text-muted-foreground text-left text-sm sm:text-base'>
            {t(
              'Please bind a phone number to secure your account and continue.'
            )}
          </p>
        </div>
        <BindPhoneForm className='space-y-0' />
      </div>
    </AuthLayout>
  )
}
