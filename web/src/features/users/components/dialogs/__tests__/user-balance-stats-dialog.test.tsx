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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'

import { getUserBalanceStats } from '../../../api'
import { UserBalanceStatsDialog } from '../user-balance-stats-dialog'

vi.mock('../../../api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../api')>()
  return {
    ...actual,
    getUserBalanceStats: vi.fn(),
  }
})

const mockedGetUserBalanceStats = vi.mocked(getUserBalanceStats)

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

beforeEach(() => {
  mockedGetUserBalanceStats.mockReset()
})

function renderDialog(open = true) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <UserBalanceStatsDialog open={open} onOpenChange={() => {}} />
    </QueryClientProvider>
  )
}

test('loads and renders exact site-wide real and bonus balances when opened', async () => {
  mockedGetUserBalanceStats.mockResolvedValue({
    success: true,
    data: {
      real_quota: 5_000_000, // $10.00
      bonus_quota: 1_250_000, // $2.50
      total_quota: 6_250_000, // $12.50
    },
  })

  renderDialog(true)

  await waitFor(() => {
    expect(screen.getByText('$10')).toBeTruthy()
    expect(screen.getByText('$2.5')).toBeTruthy()
    expect(screen.getByText('$12.5')).toBeTruthy()
  })
})

test('does not fetch when closed and supports retrying after an error', async () => {
  renderDialog(false)
  expect(mockedGetUserBalanceStats).not.toHaveBeenCalled()

  mockedGetUserBalanceStats
    .mockResolvedValueOnce({
      success: false,
      message: 'database unavailable',
    })
    .mockResolvedValueOnce({
      success: true,
      data: {
        real_quota: 2_000_000,
        bonus_quota: 500_000,
        total_quota: 2_500_000,
      },
    })

  renderDialog(true)

  const retryButton = await screen.findByRole('button', { name: 'Retry' })
  await userEvent.click(retryButton)

  await waitFor(() => {
    expect(screen.getByText('$4')).toBeTruthy()
    expect(screen.getByText('$1')).toBeTruthy()
  })
})
