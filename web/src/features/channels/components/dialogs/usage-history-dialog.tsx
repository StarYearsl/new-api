import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DatePicker } from '@/components/date-picker'
import { Dialog } from '@/components/dialog'
import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import { formatQuotaWithCurrency, getCurrencyLabel } from '@/lib/currency'
import dayjs from '@/lib/dayjs'

import { getChannelUsageHistory } from '../../api'
import type { Channel } from '../../types'

type Period = 7 | 30 | 'custom'

function recentDays(count: number): [Date, Date] {
  const today = dayjs().startOf('day')
  return [today.subtract(count - 1, 'day').toDate(), today.toDate()]
}

function UsageDays(props: { channelId: number; start: Date; end: Date }) {
  const { t } = useTranslation()
  const start = dayjs(props.start)
  const days = dayjs(props.end).diff(start, 'day') + 1
  // Advancing the calendar date preserves local midnight across DST changes.
  const boundaries = Array.from({ length: days + 1 }, (_, index) =>
    start.add(index, 'day').startOf('day').unix()
  )
  const query = useQuery({
    queryKey: ['channels', props.channelId, 'usage-history', boundaries],
    queryFn: ({ signal }) =>
      getChannelUsageHistory(props.channelId, boundaries, signal),
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    meta: { errorToast: false },
  })
  if (query.isPending) return <LoadingState />
  if (query.isError) {
    return (
      <ErrorState
        title={t('Failed to query statistics')}
        onRetry={() => void query.refetch()}
      />
    )
  }
  const quotas = new Map(
    query.data.map((row) => [row.day_index, row.used_quota])
  )
  const total = query.data.reduce((sum, row) => sum + row.used_quota, 0)
  const suffix = getCurrencyLabel() === 'Tokens' ? ' Tokens' : ''
  const amount = (quota: number | undefined) =>
    quota == null
      ? t('No usage records')
      : formatQuotaWithCurrency(quota, { abbreviate: false }) + suffix
  return (
    <dl className='text-sm tabular-nums'>
      <div className='bg-muted flex justify-between gap-2 rounded-lg p-3 font-medium'>
        <dt>{t('Total')}</dt>
        <dd>{amount(quotas.size ? total : undefined)}</dd>
      </div>
      {boundaries
        .slice(0, -1)
        .reverse()
        .map((timestamp, index) => (
          <div
            key={timestamp}
            className='flex justify-between gap-2 border-b px-3 py-2 last:border-0'
          >
            <dt>{dayjs.unix(timestamp).format('YYYY-MM-DD')}</dt>
            <dd>{amount(quotas.get(days - index - 1))}</dd>
          </div>
        ))}
    </dl>
  )
}

export function UsageHistoryDialog(props: {
  channel: Channel
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [period, setPeriod] = useState<Period>(7)
  const [[start, end], setRange] = useState<[Date, Date]>(() => recentDays(7))
  const [selection, setSelection] = useState<
    'draft' | 'invalid' | 'too-long' | 'applied'
  >('draft')
  const options = [
    [7, t('Last 7 days')],
    [30, t('Last 30 days')],
    ['custom', t('Custom')],
  ] as const

  function applyRange() {
    if (start > end || end > new Date() || start.getTime() < 0) {
      setSelection('invalid')
      return
    }
    setSelection(dayjs(end).diff(start, 'day') >= 31 ? 'too-long' : 'applied')
  }
  const applied = period !== 'custom' || selection === 'applied'

  return (
    <Dialog
      open
      onOpenChange={(open) => !open && props.onClose()}
      title={t('Usage history')}
      description={`${props.channel.name} · ID ${props.channel.id}`}
      descriptionClassName='wrap-anywhere'
      contentClassName='sm:max-w-lg'
      bodyClassName='space-y-3'
    >
      <div className='flex flex-wrap gap-2'>
        {options.map(([value, label]) => (
          <Button
            key={value}
            size='sm'
            variant={period === value ? 'default' : 'outline'}
            aria-pressed={period === value}
            onClick={() => {
              setPeriod(value)
              setSelection('draft')
              if (value !== 'custom') setRange(recentDays(value))
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {period === 'custom' && (
        <div className='flex flex-wrap items-center gap-2'>
          {(['start', 'end'] as const).map((field) => (
            <div key={field} className='min-w-36 flex-1 [&>button]:w-full'>
              <DatePicker
                closeOnSelect
                label={field === 'start' ? t('Start Time') : t('End Time')}
                selected={field === 'start' ? start : end}
                onSelect={(next) => {
                  if (!next) return
                  setRange(field === 'start' ? [next, end] : [start, next])
                  setSelection('draft')
                }}
              />
            </div>
          ))}
          <Button onClick={applyRange} disabled={applied}>
            {t('Apply')}
          </Button>
          {(selection === 'invalid' || selection === 'too-long') && (
            <p role='alert' className='text-destructive w-full text-sm'>
              {selection === 'invalid'
                ? t('Invalid date range')
                : t('Select up to 31 days')}
            </p>
          )}
        </div>
      )}
      {applied && (
        <UsageDays channelId={props.channel.id} start={start} end={end} />
      )}
    </Dialog>
  )
}
