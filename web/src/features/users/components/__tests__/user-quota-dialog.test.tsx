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
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, beforeAll, beforeEach, expect, test, vi } from 'vitest'

import { adjustUserQuota } from '../../api'
import { UserQuotaDialog } from '../user-quota-dialog'

vi.mock('../../api', () => ({
  adjustUserQuota: vi.fn(),
}))

const mockedAdjustUserQuota = vi.mocked(adjustUserQuota)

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
  mockedAdjustUserQuota.mockReset()
  mockedAdjustUserQuota.mockResolvedValue({ success: true })
})

test('shows real and bonus quotas, toggles validity options by target/mode, and submits bonus grant', async () => {
  const user = userEvent.setup()
  const onOpenChange = vi.fn()
  const onSuccess = vi.fn()

  render(
    <UserQuotaDialog
      open
      onOpenChange={onOpenChange}
      userId={7}
      currentQuota={1_000_000}
      currentBonusQuota={500_000}
      onSuccess={onSuccess}
    />
  )

  expect(screen.getByText('Real Quota')).toBeInTheDocument()
  expect(screen.getByText('Bonus Quota')).toBeInTheDocument()
  expect(screen.queryByText('Validity Period')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Bonus' }))
  expect(screen.getByText('Validity Period')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '1 day' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '3 days' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '7 days' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '30 days' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: '90 days' })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Subtract' }))
  expect(screen.queryByText('Validity Period')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Add' }))
  await user.click(screen.getByRole('button', { name: '7 days' }))
  const input = screen.getByRole('spinbutton')
  await user.clear(input)
  await user.type(input, '2')
  await user.click(screen.getByRole('button', { name: 'Confirm' }))

  await waitFor(() => {
    expect(mockedAdjustUserQuota).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 7,
        action: 'add_quota',
        mode: 'add',
        target: 'bonus',
        expire_days: 7,
      })
    )
  })
  expect(onSuccess).toHaveBeenCalledTimes(1)
})

test('blocks submitting bonus subtraction exceeding current bonus quota and avoids negative preview', async () => {
  const user = userEvent.setup()

  render(
    <UserQuotaDialog
      open
      onOpenChange={vi.fn()}
      userId={7}
      currentQuota={1_000_000}
      currentBonusQuota={500_000} // $1
      onSuccess={vi.fn()}
    />
  )

  await user.click(screen.getByRole('button', { name: 'Bonus' }))
  await user.click(screen.getByRole('button', { name: 'Subtract' }))

  const input = screen.getByRole('spinbutton')
  await user.clear(input)
  await user.type(input, '2') // $2 > $1 bonus

  expect(
    screen.getByRole('alert')
  ).toHaveTextContent('Cannot subtract more than current bonus quota')
  expect(screen.queryByText(/= -\$/)).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()

  await user.keyboard('{Enter}')
  expect(mockedAdjustUserQuota).not.toHaveBeenCalled()

  // Lowering within bonus balance clears the error and re-enables Confirm.
  await user.clear(input)
  await user.type(input, '0.5')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()
})
