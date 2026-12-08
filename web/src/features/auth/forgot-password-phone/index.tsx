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
import { Link } from '@tanstack/react-router'
import { Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { z } from 'zod'

import { PasswordInput } from '@/components/password-input'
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
import { resetPasswordBySms, sendSmsVerification } from '@/features/auth/api'
import { AuthLayout } from '@/features/auth/auth-layout'
import { phoneResetFormSchema } from '@/features/auth/constants'
import { handleServerError } from '@/lib/handle-server-error'
import { AuthOperationError } from '@/lib/secure-verification'
import { createServerError } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

export function ForgotPasswordPhoneForm({
  className,
  ...props
}: React.HTMLAttributes<HTMLFormElement>) {
  const { t } = useTranslation()
  const [isLoading, setIsLoading] = useState(false)
  const [isSendingCode, setIsSendingCode] = useState(false)
  const [secondsLeft, setSecondsLeft] = useState(0)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  useEffect(
    () => () => {
      if (timerRef.current) clearInterval(timerRef.current)
    },
    []
  )

  const form = useForm<z.infer<typeof phoneResetFormSchema>>({
    resolver: zodResolver(phoneResetFormSchema),
    defaultValues: { phone: '', code: '', password: '', confirmPassword: '' },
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
      const res = await sendSmsVerification(phone, 'reset')
      if (res?.success) {
        setSecondsLeft(60)
        if (timerRef.current) clearInterval(timerRef.current)
        timerRef.current = setInterval(() => {
          setSecondsLeft((current) => {
            if (current <= 1) {
              if (timerRef.current) clearInterval(timerRef.current)
              timerRef.current = null
              return 0
            }
            return current - 1
          })
        }, 1000)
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

  async function onSubmit(data: z.infer<typeof phoneResetFormSchema>) {
    setIsLoading(true)
    try {
      const res = await resetPasswordBySms({
        phone: data.phone,
        code: data.code,
        password: data.password,
      })
      if (res?.success) {
        toast.success(t('Password has been reset, please sign in'))
        window.location.replace('/sign-in')
      } else {
        handleServerError(createServerError(res, t('Failed to reset password')))
      }
    } catch (error) {
      handleServerError(
        AuthOperationError.from(error, t('Failed to reset password'))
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
            disabled={isSendingCode || secondsLeft > 0 || !phoneValue}
            onClick={handleSendCode}
          >
            {isSendingCode ? <Loader2 className='h-4 w-4 animate-spin' /> : null}
            {secondsLeft > 0
              ? t('Resend ({{seconds}}s)', { seconds: secondsLeft })
              : t('Send code')}
          </Button>
        </div>

        <FormField
          control={form.control}
          name='password'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('New password')}</FormLabel>
              <FormControl>
                <PasswordInput
                  placeholder={t('Enter password (8–128 characters)')}
                  autoComplete='new-password'
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name='confirmPassword'
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t('Confirm password')}</FormLabel>
              <FormControl>
                <PasswordInput
                  placeholder={t('Confirm password')}
                  autoComplete='new-password'
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <Button type='submit' className='w-full' disabled={isLoading}>
          {isLoading ? <Loader2 className='h-4 w-4 animate-spin' /> : null}
          {t('Reset password')}
        </Button>

        <Link
          to='/forgot-password'
          className='text-muted-foreground text-center text-sm hover:underline'
        >
          {t('Reset with email instead')}
        </Link>
      </form>
    </Form>
  )
}

export function ForgotPasswordPhone() {
  const { t } = useTranslation()
  return (
    <AuthLayout>
      <div className='w-full space-y-8'>
        <div className='space-y-3'>
          <h2 className='text-center text-2xl font-semibold tracking-tight sm:text-left'>
            {t('Forgot password')}
          </h2>
          <p className='text-muted-foreground text-left text-sm sm:text-base'>
            {t(
              'Enter your registered phone number and we will send you a verification code to reset your password.'
            )}
          </p>
        </div>
        <ForgotPasswordPhoneForm className='space-y-0' />
      </div>
    </AuthLayout>
  )
}
