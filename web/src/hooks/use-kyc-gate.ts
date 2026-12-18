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
import { useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useSidebar } from '@/components/ui/sidebar'
import { resolveKycStatus, useAuthStore } from '@/stores/auth-store'

/** The single dashboard route reachable while identity verification is pending. */
export const KYC_ALLOWED_PATH = '/verify-identity'

/**
 * Client-side mirror of the backend KYC gate (`middleware/kyc.go`).
 *
 * While the signed-in user is unverified, sidebar navigation is locked:
 * `guard()` reports whether a destination may open and otherwise shows a
 * toast with a jump action. Route-level `beforeLoad` and the backend still
 * enforce the same rule for direct URL access.
 */
export function useKycGate() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { setOpenMobile } = useSidebar()
  const blocked = useAuthStore(
    (state) => resolveKycStatus(state.auth.user) === 'unverified'
  )

  const guard = useCallback(
    (url?: string) => {
      if (!blocked || url === KYC_ALLOWED_PATH) return true
      toast.error(t('Please complete identity verification first'), {
        action: {
          label: t('Go to verification'),
          onClick: () => {
            setOpenMobile(false)
            void navigate({ to: KYC_ALLOWED_PATH })
          },
        },
      })
      return false
    },
    [blocked, navigate, setOpenMobile, t]
  )

  return { blocked, guard }
}
