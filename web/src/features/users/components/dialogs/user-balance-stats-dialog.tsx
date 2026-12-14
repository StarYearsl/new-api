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
import { Gift, RefreshCw, WalletCards } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { IconBadge } from '@/components/ui/icon-badge'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { requireServerSuccess } from '@/lib/server-error-message'
import { useSystemConfigStore } from '@/stores/system-config-store'

import {
  USER_BALANCE_STATS_QUERY_KEY,
  getUserBalanceStats,
} from '../../api'

interface UserBalanceStatsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function formatExactQuota(quota: number): string {
  return formatQuotaWithCurrency(quota, {
    digitsLarge: 2,
    digitsSmall: 4,
    abbreviate: false,
  })
}

export function UserBalanceStatsDialog(props: UserBalanceStatsDialogProps) {
  const { t } = useTranslation()
  useSystemConfigStore((state) => state.config.currency)

  const { data, isLoading, isFetching, isError, refetch } = useQuery({
    queryKey: USER_BALANCE_STATS_QUERY_KEY,
    enabled: props.open,
    staleTime: 0,
    queryFn: async () => {
      const response = requireServerSuccess(await getUserBalanceStats())
      return (
        response.data ?? {
          real_quota: 0,
          bonus_quota: 0,
          total_quota: 0,
        }
      )
    },
    meta: { errorToast: false },
  })

  const realQuota = data?.real_quota ?? 0
  const bonusQuota = data?.bonus_quota ?? 0
  const totalQuota = data?.total_quota ?? realQuota + bonusQuota

  let content: React.ReactNode
  if (isLoading) {
    content = <LoadingState className='min-h-[160px]' />
  } else if (isError) {
    content = (
      <ErrorState
        className='min-h-[180px]'
        title={t('Failed to load balance statistics')}
        onRetry={() => {
          void refetch()
        }}
      />
    )
  } else {
    content = (
      <div className='space-y-3'>
        <div className='grid grid-cols-1 gap-3 sm:grid-cols-2'>
          <div className='bg-muted/30 rounded-lg border p-4'>
            <div className='flex items-center gap-2'>
              <IconBadge tone='success' size='stat'>
                <WalletCards aria-hidden='true' />
              </IconBadge>
              <span className='text-muted-foreground text-xs font-medium'>
                {t('Site-wide Balance')}
              </span>
            </div>
            <div className='text-foreground mt-3 font-mono text-2xl font-bold tracking-tight break-all tabular-nums'>
              {formatExactQuota(realQuota)}
            </div>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t('Negative user balances are excluded from the total')}
            </p>
          </div>

          <div className='bg-muted/30 rounded-lg border p-4'>
            <div className='flex items-center gap-2'>
              <IconBadge tone='warning' size='stat'>
                <Gift aria-hidden='true' />
              </IconBadge>
              <span className='text-muted-foreground text-xs font-medium'>
                {t('Site-wide Bonus Balance')}
              </span>
            </div>
            <div className='text-foreground mt-3 font-mono text-2xl font-bold tracking-tight break-all tabular-nums'>
              {formatExactQuota(bonusQuota)}
            </div>
            <p className='text-muted-foreground mt-1 text-xs'>
              {t('Active unexpired bonus quota across all users')}
            </p>
          </div>
        </div>

        <div className='bg-muted/20 flex items-center justify-between rounded-lg border px-4 py-2.5 text-sm'>
          <span className='text-muted-foreground'>
            {t('Combined Available Balance')}
          </span>
          <span className='font-mono font-semibold tabular-nums'>
            {formatExactQuota(totalQuota)}
          </span>
        </div>
      </div>
    )
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Balance Statistics')}
      description={t('Negative user balances are excluded from the total')}
      contentClassName='sm:max-w-lg'
      contentHeight='auto'
      footer={
        <>
          <Button
            type='button'
            variant='outline'
            onClick={() => {
              void refetch()
            }}
            disabled={isFetching}
          >
            <RefreshCw
              className={isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
              aria-hidden='true'
            />
            {t('Refresh')}
          </Button>
          <Button type='button' onClick={() => props.onOpenChange(false)}>
            {t('Close')}
          </Button>
        </>
      }
    >
      {content}
    </Dialog>
  )
}
