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
import { useLocation, useNavigate } from '@tanstack/react-router'
import { Wallet } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { useIsSidebarModuleVisible } from '@/hooks/use-sidebar-config'
import { getSelf } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { useAuthStore } from '@/stores/auth-store'

/**
 * Header balance area: shows the current account balance and a recharge
 * shortcut to the wallet page. The balance refreshes on every route change.
 */
export function HeaderBalance() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const user = useAuthStore((s) => s.auth.user)
  const setUser = useAuthStore((s) => s.auth.setUser)
  const isWalletVisible = useIsSidebarModuleVisible('/wallet')

  useEffect(() => {
    if (!user) return
    let cancelled = false
    getSelf()
      .then((res) => {
        if (!cancelled && res?.success && res?.data) {
          setUser(res.data)
        }
      })
      .catch(() => {
        // Balance display is best-effort; ignore fetch failures.
      })
    return () => {
      cancelled = true
    }
    // Refresh on route change only; including `user` would re-fetch on every
    // store update and loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.href])

  if (!user || !isWalletVisible) return null

  return (
    <div className='flex items-center gap-2'>
      <div className='hidden items-center gap-1.5 sm:flex'>
        <span className='text-muted-foreground text-xs'>{t('Balance')}</span>
        <span className='text-sm font-medium tabular-nums'>
          {formatQuotaWithCurrency(user.quota)}
        </span>
      </div>
      <Button size='sm' onClick={() => navigate({ to: '/wallet' })}>
        <Wallet className='size-4' />
        <span className='hidden sm:inline'>{t('Recharge')}</span>
      </Button>
    </div>
  )
}
