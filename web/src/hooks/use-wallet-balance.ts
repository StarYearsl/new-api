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
import { useQuery } from '@tanstack/react-query'

import { getSelf } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'
import { useSystemConfigStore } from '@/stores/system-config-store'

export const SELF_WALLET_BALANCE_QUERY_KEY = ['user', 'self', 'balance'] as const

export function getSelfWalletBalanceQueryKey(userId: number) {
  return [...SELF_WALLET_BALANCE_QUERY_KEY, userId] as const
}

export type SelfWalletBalance = {
  quota: number
  bonusQuota: number
  totalQuota: number
}

export function toSelfWalletBalance(
  quota?: number,
  bonusQuota?: number
): SelfWalletBalance {
  const safeQuota = typeof quota === 'number' && Number.isFinite(quota) ? quota : 0
  const safeBonus =
    typeof bonusQuota === 'number' && Number.isFinite(bonusQuota)
      ? bonusQuota
      : 0
  return {
    quota: safeQuota,
    bonusQuota: safeBonus,
    totalQuota: safeQuota + safeBonus,
  }
}

export function useWalletBalance() {
  const user = useAuthStore((state) => state.auth.user)
  useSystemConfigStore((state) => state.config.currency)

  const userId = user?.id ?? 0
  const isAuthenticated = userId > 0
  const fallback = toSelfWalletBalance(user?.quota, user?.bonus_quota)

  const query = useQuery({
    queryKey: getSelfWalletBalanceQueryKey(userId),
    enabled: isAuthenticated,
    queryFn: async (): Promise<SelfWalletBalance> => {
      const response = await getSelf()
      if (!response?.success || !response.data) {
        throw new Error(response?.message || 'Failed to load user balance')
      }
      const data = response.data as { quota?: number; bonus_quota?: number }
      return toSelfWalletBalance(data.quota, data.bonus_quota)
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    refetchOnMount: true,
    meta: { errorToast: false },
  })

  const balance = query.data ?? fallback

  return {
    ...balance,
    isAuthenticated,
    isLoading: query.isLoading,
  }
}
