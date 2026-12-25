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
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createInstance } from 'i18next'
import { I18nextProvider } from 'react-i18next'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

import { api } from '@/lib/api'
import { formatQuotaWithCurrency } from '@/lib/currency'

import type { Channel } from '../../types'
import { ChannelsProvider } from '../channels-provider'
import { ChannelsTable } from '../channels-table'

const i18n = createInstance()
await i18n.init({
  lng: 'en',
  resources: { en: { translation: {} } },
  initAsync: false,
})
const clients: QueryClient[] = []

function channel(name: string): Channel {
  return {
    id: 3,
    type: 1,
    key: '',
    status: 1,
    name,
    created_time: 0,
    test_time: 0,
    response_time: 0,
    other: '',
    balance: 0,
    balance_updated_time: 0,
    models: 'gpt-4o',
    group: 'vip',
    used_quota: 4500000,
    today_used_quota: 625000,
    other_info: '',
    remark: '',
    max_input_tokens: 0,
    channel_info: {
      is_multi_key: false,
      multi_key_size: 0,
      multi_key_polling_index: 0,
      multi_key_mode: 'random',
    },
    settings: '{}',
  }
}

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  localStorage.clear()
})

afterEach(async () => {
  cleanup()
  localStorage.clear()
  clients.splice(0).forEach((client) => client.clear())
  vi.useRealTimers()
  vi.restoreAllMocks()
  await i18n.changeLanguage('en')
})

async function renderChannelsPage(
  searchGate: () => Promise<void>,
  items: Channel[] = [channel('prod')],
  initialEntry = '/channels/?filter=prod&group=%5B%22vip%22%5D&status=%5B%22enabled%22%5D&model=gpt-4o'
) {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url) => {
    if (url === '/api/channel/search' || url === '/api/channel') {
      await searchGate()
      return {
        data: {
          success: true,
          data: { items, total: items.length, type_counts: {} },
        },
      }
    }
    return { data: { success: true, data: ['vip'] } }
  })
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  clients.push(client)
  const root = createRootRoute()
  const auth = createRoute({ getParentRoute: () => root, id: '_authenticated' })
  const channelsRoute = createRoute({
    getParentRoute: () => auth,
    path: 'channels/',
    component: () => (
      <ChannelsProvider>
        <ChannelsTable />
      </ChannelsProvider>
    ),
  })
  const router = createRouter({
    routeTree: root.addChildren([auth.addChildren([channelsRoute])]),
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
  })
  await router.load()
  render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </I18nextProvider>
  )
  return get
}

it('shows daily usage alongside the cumulative balance in cards and tables and masks both on Hide', async () => {
  const user = userEvent.setup()
  const get = await renderChannelsPage(() => Promise.resolve())
  const label = await screen.findByText('Used today')
  expect(label.closest('dl')).toHaveClass('flex-wrap')
  expect(screen.getByText('1.25')).toBeVisible()
  expect(screen.getByText('9')).toBeVisible()
  expect(get).toHaveBeenCalledWith('/api/channel/search', {
    params: expect.objectContaining({
      today_start: new Date().setHours(0, 0, 0, 0) / 1000,
    }),
  })

  await user.click(screen.getByRole('button', { name: 'Table view' }))
  const table = within(await screen.findByRole('table'))
  expect(table.getByText('Used today')).toBeVisible()
  expect(table.getByText('Used / Remaining')).toBeVisible()
  expect(table.getByText('$1.25')).toBeVisible()
  expect(table.getByText('$9')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Hide' }))
  expect(table.queryByText('$1.25')).not.toBeInTheDocument()
  expect(table.queryByText('$9')).not.toBeInTheDocument()
  expect(table.queryByTitle('$1.25')).not.toBeInTheDocument()
})

it('sums usage per tag and distinguishes zero usage from incomplete log data', async () => {
  localStorage.setItem('enable-tag-mode', 'true')
  localStorage.setItem('channels:view-mode', 'table')
  await renderChannelsPage(
    () => Promise.resolve(),
    [
      { ...channel('a'), id: 1, tag: 'active' },
      { ...channel('b'), id: 2, tag: 'active', today_used_quota: 375000 },
      { ...channel('c'), id: 3, tag: 'idle', today_used_quota: 0 },
      { ...channel('d'), id: 4, tag: 'partial', today_used_quota: undefined },
      { ...channel('e'), id: 5, tag: 'partial' },
    ]
  )
  expect(await screen.findByRole('row', { name: /active/ })).toHaveTextContent(
    '$2'
  )
  expect(screen.getByRole('row', { name: /idle/ })).toHaveTextContent('$0')
  expect(screen.getByRole('row', { name: /partial/ })).toHaveTextContent('—')
})

it('updates large daily amounts when switching languages and falls back for invalid locales', async () => {
  const quota = 6_172_839_000_000
  await renderChannelsPage(
    () => Promise.resolve(),
    [{ ...channel('prod'), today_used_quota: quota }]
  )
  expect(await screen.findByText('12.3M')).toBeVisible()
  const fallback = formatQuotaWithCurrency(quota, {
    compact: true,
    showSymbol: false,
  })
  for (const [language, expected] of [
    ['zhCN', '1234.6万'],
    ['zhTW', '1234.6萬'],
    ['ja', '1234.6万'],
    ['fr', '12,3 M'],
    ['ru', '12,3 млн'],
    ['vi', '12,3 Tr'],
    ['not a language', fallback],
  ]) {
    await act(async () => {
      await i18n.changeLanguage(language)
    })
    expect(screen.getByText(expected)).toBeVisible()
  }
})

it('refreshes the unfiltered list at local midnight with the new day start', async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 31, 23, 59, 59))
  const get = await renderChannelsPage(
    () => Promise.resolve(),
    [channel('prod')],
    '/channels/'
  )
  expect(get).toHaveBeenCalledWith('/api/channel', {
    params: expect.objectContaining({
      today_start: new Date(2026, 11, 31).getTime() / 1000,
    }),
  })
  await act(() => vi.advanceTimersByTimeAsync(1000))
  expect(get).toHaveBeenCalledWith('/api/channel', {
    params: expect.objectContaining({
      today_start: new Date(2027, 0, 1).getTime() / 1000,
    }),
  })
})

it('refetches the channel list with the current filters and marks Refresh busy while it runs', async () => {
  let gate = Promise.resolve()
  const get = await renderChannelsPage(() => gate)
  expect((await screen.findAllByText('prod')).length).toBeGreaterThan(0)
  const searchCalls = () =>
    get.mock.calls.filter(([url]) => url === '/api/channel/search')
  const refresh = screen.getByRole('button', { name: 'Refresh' })
  expect(searchCalls()).toHaveLength(1)
  expect(refresh).toHaveAttribute('aria-busy', 'false')

  let release!: () => void
  gate = new Promise((resolve) => {
    release = resolve
  })
  refresh.focus()
  await userEvent.setup().keyboard('{Enter}')

  await waitFor(() => expect(searchCalls()).toHaveLength(2))
  expect(searchCalls()[1][1]?.params).toEqual(searchCalls()[0][1]?.params)
  expect(refresh).toHaveAttribute('aria-busy', 'true')
  release()
  await waitFor(() => expect(refresh).toHaveAttribute('aria-busy', 'false'))
})
