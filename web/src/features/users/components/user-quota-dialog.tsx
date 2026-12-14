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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getCurrencyDisplay, getCurrencyLabel } from '@/lib/currency'
import { formatQuota, parseQuotaFromDollars } from '@/lib/format'
import { handleServerError } from '@/lib/handle-server-error'
import { cn } from '@/lib/utils'

import { adjustUserQuota } from '../api'
import type {
  BonusExpireDays,
  QuotaAdjustMode,
  QuotaAdjustTarget,
} from '../types'

const BONUS_EXPIRE_DAY_OPTIONS: readonly BonusExpireDays[] = [1, 3, 7, 30, 90]

interface UserQuotaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: number
  currentQuota: number
  currentBonusQuota?: number
  onSuccess: () => void
}

export function UserQuotaDialog(props: UserQuotaDialogProps) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<QuotaAdjustMode>('add')
  const [target, setTarget] = useState<QuotaAdjustTarget>('quota')
  const [expireDays, setExpireDays] = useState<BonusExpireDays>(3)
  const [amount, setAmount] = useState('')
  const [loading, setLoading] = useState(false)

  const { meta: currencyMeta } = getCurrencyDisplay()
  const currencyLabel = getCurrencyLabel()
  const tokensOnly = currencyMeta.kind === 'tokens'

  const currentBonus = props.currentBonusQuota ?? 0
  const amountValue = Number.parseFloat(amount) || 0
  const quotaValue = parseQuotaFromDollars(Math.abs(amountValue))
  const isBonusTarget = target === 'bonus'
  const exceedsBonusBalance =
    isBonusTarget && mode === 'subtract' && quotaValue > currentBonus
  const showValiditySelector =
    isBonusTarget && (mode === 'add' || mode === 'override')

  const resetDialogState = () => {
    setAmount('')
    setMode('add')
    setTarget('quota')
    setExpireDays(3)
  }

  const getPreviewText = () => {
    const current = isBonusTarget ? currentBonus : props.currentQuota
    const targetLabel = isBonusTarget ? t('Bonus Quota') : t('Real Quota')
    const val = quotaValue
    switch (mode) {
      case 'add':
        return `${targetLabel}: ${formatQuota(current)}  +${formatQuota(val)} = ${formatQuota(current + val)}`
      case 'subtract':
        return exceedsBonusBalance
          ? `${targetLabel}: ${formatQuota(current)}  -${formatQuota(val)} (${t('Insufficient bonus quota')})`
          : `${targetLabel}: ${formatQuota(current)}  -${formatQuota(val)} = ${formatQuota(current - val)}`
      case 'override': {
        const overrideQuota = parseQuotaFromDollars(
          isBonusTarget ? Math.max(amountValue, 0) : amountValue
        )
        return `${targetLabel}: ${formatQuota(current)} → ${formatQuota(overrideQuota)}`
      }
      default:
        return ''
    }
  }

  const handleConfirm = async () => {
    if (!amount && mode !== 'override') return
    if (quotaValue <= 0 && mode !== 'override') return
    if (exceedsBonusBalance) return

    setLoading(true)
    try {
      const value =
        mode === 'override'
          ? parseQuotaFromDollars(
              isBonusTarget ? Math.max(amountValue, 0) : amountValue
            )
          : Math.abs(quotaValue)
      const result = await adjustUserQuota({
        id: props.userId,
        action: 'add_quota',
        mode,
        target,
        value,
        expire_days: showValiditySelector && value > 0 ? expireDays : undefined,
      })
      if (result.success) {
        toast.success(t('Quota adjusted successfully'))
        resetDialogState()
        props.onOpenChange(false)
        props.onSuccess()
      } else {
        handleServerError(result, t('Failed to adjust quota'))
      }
    } catch (e: unknown) {
      handleServerError(e, t('Failed to adjust quota'))
    } finally {
      setLoading(false)
    }
  }

  const handleCancel = () => {
    resetDialogState()
    props.onOpenChange(false)
  }

  const placeholder = tokensOnly
    ? t('Enter amount in tokens')
    : t('Enter amount in {{currency}}', { currency: currencyLabel })

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        if (!open) {
          resetDialogState()
        }
        props.onOpenChange(open)
      }}
      title={t('Adjust Quota')}
      description={t('Select an operation mode and enter the amount')}
      contentHeight='auto'
      bodyClassName='space-y-4'
      footer={
        <>
          <Button type='button' variant='outline' onClick={handleCancel}>
            {t('Cancel')}
          </Button>
          <Button
            type='button'
            onClick={handleConfirm}
            disabled={loading || exceedsBonusBalance}
          >
            {loading ? t('Processing...') : t('Confirm')}
          </Button>
        </>
      }
    >
      <div className='space-y-4'>
        <div className='bg-muted/40 grid grid-cols-2 gap-3 rounded-lg border px-3 py-2.5 text-sm'>
          <div className='min-w-0'>
            <div className='text-muted-foreground text-xs'>
              {t('Real Quota')}
            </div>
            <div className='mt-0.5 font-mono font-medium tabular-nums'>
              {formatQuota(props.currentQuota)}
            </div>
          </div>
          <div className='min-w-0'>
            <div className='text-muted-foreground text-xs'>
              {t('Bonus Quota')}
            </div>
            <div className='mt-0.5 font-mono font-medium tabular-nums'>
              {formatQuota(currentBonus)}
            </div>
          </div>
        </div>

        <div
          className={cn(
            'text-sm',
            exceedsBonusBalance ? 'text-destructive' : 'text-muted-foreground'
          )}
        >
          {getPreviewText()}
        </div>

        <div className='space-y-2'>
          <Label>{t('Mode')}</Label>
          <div className='flex flex-wrap gap-1'>
            {(['add', 'subtract', 'override'] as const).map((m) => (
              <Button
                key={m}
                type='button'
                variant='outline'
                size='sm'
                className={cn(
                  mode === m &&
                    'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                )}
                onClick={() => {
                  setMode(m)
                  setAmount('')
                }}
              >
                {m === 'add' && t('Add')}
                {m === 'subtract' && t('Subtract')}
                {m === 'override' && t('Override')}
              </Button>
            ))}
          </div>
        </div>

        <div className='space-y-2'>
          <Label>{t('Target')}</Label>
          <div className='flex flex-wrap gap-1'>
            {(['quota', 'bonus'] as const).map((item) => (
              <Button
                key={item}
                type='button'
                variant='outline'
                size='sm'
                className={cn(
                  target === item &&
                    'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                )}
                onClick={() => {
                  setTarget(item)
                  setAmount('')
                }}
              >
                {item === 'quota' ? t('Quota') : t('Bonus')}
              </Button>
            ))}
          </div>
        </div>

        {showValiditySelector ? (
          <div className='space-y-2'>
            <Label>{t('Validity Period')}</Label>
            <div className='flex flex-wrap gap-1'>
              {BONUS_EXPIRE_DAY_OPTIONS.map((days) => (
                <Button
                  key={days}
                  type='button'
                  variant='outline'
                  size='sm'
                  className={cn(
                    expireDays === days &&
                      'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                  )}
                  onClick={() => setExpireDays(days)}
                >
                  {days === 1 ? t('1 day') : t('{{days}} days', { days })}
                </Button>
              ))}
            </div>
          </div>
        ) : null}

        <div className='space-y-2'>
          <Label>
            {t('Amount')} ({currencyLabel})
          </Label>
          <Input
            type='number'
            step={tokensOnly ? 1 : 0.000001}
            min={mode === 'override' && !isBonusTarget ? undefined : 0}
            aria-invalid={exceedsBonusBalance || undefined}
            placeholder={placeholder}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleConfirm()
            }}
          />
          {exceedsBonusBalance ? (
            <p className='text-destructive text-xs' role='alert'>
              {t('Cannot subtract more than current bonus quota')}
            </p>
          ) : null}
        </div>
      </div>
    </Dialog>
  )
}
