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
import { useTranslation } from 'react-i18next'

import { StaticDataTable } from '@/components/data-table/static/static-data-table'
import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { formatQuota } from '@/lib/format'
import { formatDateTimeObject } from '@/lib/time'

import type { BonusQuotaRecord } from '../../types'

interface BonusQuotaDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  grants: BonusQuotaRecord[]
}

function formatUnixSeconds(timestamp: number): string {
  if (!timestamp) return '-'
  return formatDateTimeObject(new Date(timestamp * 1000))
}

export function BonusQuotaDialog(props: BonusQuotaDialogProps) {
  const { t } = useTranslation()

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Bonus Balance Details')}
      description={t('Active bonus grants ordered by earliest expiration')}
      contentClassName='sm:max-w-3xl'
      contentHeight='auto'
      footer={
        <Button type='button' onClick={() => props.onOpenChange(false)}>
          {t('Close')}
        </Button>
      }
    >
      <StaticDataTable
        data={props.grants}
        getRowKey={(grant) => grant.id}
        emptyContent={t('No bonus balance available')}
        columns={[
          {
            id: 'total-quota',
            header: t('Amount'),
            cellClassName: 'font-mono tabular-nums',
            cell: (grant) => formatQuota(grant.total_quota),
          },
          {
            id: 'granted-at',
            header: t('Granted At'),
            cellClassName: 'text-muted-foreground tabular-nums',
            cell: (grant) => formatUnixSeconds(grant.granted_at),
          },
          {
            id: 'expires-at',
            header: t('Expires At'),
            cellClassName: 'text-muted-foreground tabular-nums',
            cell: (grant) => formatUnixSeconds(grant.expires_at),
          },
          {
            id: 'remaining-quota',
            header: t('Remaining Quota'),
            cellClassName: 'font-mono font-medium tabular-nums',
            cell: (grant) => formatQuota(grant.remaining_quota),
          },
        ]}
      />
    </Dialog>
  )
}
