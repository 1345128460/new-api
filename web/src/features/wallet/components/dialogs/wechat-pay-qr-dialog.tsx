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
import { QRCodeSVG } from 'qrcode.react'
import { useTranslation } from 'react-i18next'

import { AlertDialog, AlertDialogContent } from '@/components/ui/alert-dialog'

interface WechatPayQrDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  codeUrl: string
}

export function WechatPayQrDialog({
  open,
  onOpenChange,
  codeUrl,
}: WechatPayQrDialogProps) {
  const { t } = useTranslation()

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className='max-sm:w-[calc(100vw-1.5rem)] sm:max-w-sm'>
        <div className='flex flex-col items-center gap-4'>
          <h2 className='text-lg font-semibold'>
            {t('WeChat Pay')}
          </h2>
          {codeUrl ? (
            <div className='rounded-lg bg-white p-4'>
              <QRCodeSVG value={codeUrl} size={200} />
            </div>
          ) : null}
          <p className='text-muted-foreground text-center text-sm'>
            {t('Scan the QR code with WeChat to complete the payment')}
          </p>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  )
}
