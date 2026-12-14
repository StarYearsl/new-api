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
import { beforeEach, expect, test, vi } from 'vitest'

import { getSelfBalance } from '@/lib/api'
import { useAuthStore } from '@/stores/auth-store'

import { useTopNavLinks } from '../use-top-nav-links'

vi.mock('@/hooks/use-status', () => ({
  useStatus: () => ({
    status: {
      HeaderNavModules: JSON.stringify({
        home: true,
        console: true,
        pricing: { enabled: true, requireAuth: false },
        rankings: { enabled: true, requireAuth: false },
        docs: true,
        about: true,
      }),
    },
  }),
}))

vi.mock('@/lib/api', () => ({
  getSelfBalance: vi.fn(),
}))

const mockedGetSelfBalance = vi.mocked(getSelfBalance)

function TopNavHarness() {
  const links = useTopNavLinks()
  return (
    <nav>
      {links.map((link) => (
        <a key={link.id ?? link.href} href={link.href}>
          {link.title}
        </a>
      ))}
    </nav>
  )
}

function renderWithQueryClient() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <TopNavHarness />
    </QueryClientProvider>
  )
}

beforeEach(() => {
  mockedGetSelfBalance.mockReset()
  useAuthStore.getState().auth.reset()
})

test('hides top nav balance and does not call getSelfBalance when unauthenticated', () => {
  renderWithQueryClient()

  expect(screen.queryByRole('link', { name: /Balance/i })).toBeNull()
  expect(mockedGetSelfBalance).not.toHaveBeenCalled()
})

test('shows real-time combined real + bonus balance linking to /wallet when authenticated', async () => {
  useAuthStore.getState().auth.setUser({
    id: 7,
    username: 'alice',
    role: 1,
    quota: 500_000,
    bonus_quota: 0,
  })
  mockedGetSelfBalance.mockResolvedValue({
    success: true,
    data: {
      quota: 1_500_000, // $3.00
      bonus_quota: 500_000, // $1.00 -> total $4.00
    },
  })

  renderWithQueryClient()

  await waitFor(() => {
    expect(mockedGetSelfBalance).toHaveBeenCalledTimes(1)
    const link = screen.getByRole('link', { name: 'Balance $4' })
    expect(link.getAttribute('href')).toBe('/wallet')
  })
})
