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
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'

import { BonusQuotaDialog } from '../components/dialogs/bonus-quota-dialog'
import { WalletStatsCard } from '../components/wallet-stats-card'
import type { BonusQuotaRecord, UserWalletData } from '../types'

const getAnimationsDescriptor = Object.getOwnPropertyDescriptor(
  HTMLElement.prototype,
  'getAnimations'
)

beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
    configurable: true,
    value: () => [],
  })
})

afterAll(() => {
  if (getAnimationsDescriptor) {
    Object.defineProperty(
      HTMLElement.prototype,
      'getAnimations',
      getAnimationsDescriptor
    )
  } else {
    Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
  }
})

const baseUser: UserWalletData = {
  id: 1,
  username: 'alice',
  quota: 1_000_000,
  bonus_quota: 500_000,
  used_quota: 250_000,
  request_count: 12,
  aff_quota: 0,
  aff_history_quota: 0,
  aff_count: 0,
  group: 'default',
}

test('renders Bonus Balance as the second stat card and triggers details callback', async () => {
  const user = userEvent.setup()
  const onOpenBonusDetails = vi.fn()

  render(
    <WalletStatsCard
      user={baseUser}
      onOpenBonusDetails={onOpenBonusDetails}
    />
  )

  const currentLabel = screen.getByText('Current Balance')
  const bonusLabel = screen.getByText('Bonus Balance')
  const usageLabel = screen.getByText('Total Usage')
  const requestsLabel = screen.getByText('API Requests')

  expect(
    currentLabel.compareDocumentPosition(bonusLabel) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  expect(
    bonusLabel.compareDocumentPosition(usageLabel) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()
  expect(
    usageLabel.compareDocumentPosition(requestsLabel) &
      Node.DOCUMENT_POSITION_FOLLOWING
  ).toBeTruthy()

  await user.click(screen.getByRole('button', { name: 'Details' }))
  expect(onOpenBonusDetails).toHaveBeenCalledTimes(1)
})

test('renders active bonus grants table columns inside BonusQuotaDialog', () => {
  const grants: BonusQuotaRecord[] = [
    {
      id: 11,
      user_id: 1,
      total_quota: 500_000,
      remaining_quota: 250_000,
      granted_at: 1765620000,
      expires_at: 1765879200,
    },
  ]

  render(
    <BonusQuotaDialog open onOpenChange={() => undefined} grants={grants} />
  )

  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(screen.getByText('Bonus Balance Details')).toBeInTheDocument()
  expect(screen.getByText('Amount')).toBeInTheDocument()
  expect(screen.getByText('Granted At')).toBeInTheDocument()
  expect(screen.getByText('Expires At')).toBeInTheDocument()
  expect(screen.getByText('Remaining Quota')).toBeInTheDocument()
})
