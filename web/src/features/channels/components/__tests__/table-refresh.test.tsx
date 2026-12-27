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
import { ChannelsDialogs } from '../channels-dialogs'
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
  initialEntry = '/channels/?filter=prod&group=%5B%22vip%22%5D&status=%5B%22enabled%22%5D&model=gpt-4o',
  history?: (url: string, boundaries: string) => Promise<unknown>
) {
  const get = vi.spyOn(api, 'get').mockImplementation(async (url, config) => {
    if (history && url.endsWith('/usage-history')) {
      const params = config?.params as { boundaries: string }
      return { data: await history(url, params.boundaries) }
    }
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
        {history && <ChannelsDialogs />}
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
  const cardHistory = screen.getByRole('button', { name: /Usage history/ })
  expect(cardHistory).toHaveClass('max-w-full')
  expect(cardHistory).not.toHaveClass('-ml-1.5')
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
  const history = table.getByRole('button', { name: /Usage history/ })
  expect(history).toHaveClass('max-w-full', '-ml-1.5')
  expect(within(history).getByTitle('$1.25')).not.toHaveClass('-ml-1.5')
  expect(within(history).getByText('$1.25')).toHaveClass('truncate')
  expect(table.getByText('$9')).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Hide' }))
  expect(table.queryByText('$1.25')).not.toBeInTheDocument()
  expect(table.queryByText('$9')).not.toBeInTheDocument()
  expect(table.queryByTitle('$1.25')).not.toBeInTheDocument()
  expect(table.queryByRole('button', { name: /Usage history/ })).toBeNull()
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
  expect(screen.queryByRole('button', { name: /Usage history/ })).toBeNull()
})

it('opens a zero-cost card by keyboard and shows local days, zero and gaps separately', async () => {
  vi.setSystemTime(new Date(2026, 2, 10, 15))
  const user = userEvent.setup()
  const history = vi.fn(async () => ({
    success: true,
    data: [
      { day_index: 5, used_quota: 500000 },
      { day_index: 6, used_quota: 0 },
      { day_index: 1, used_quota: 625000 },
    ],
  }))
  await renderChannelsPage(
    async () => {},
    [{ ...channel('prod'), today_used_quota: 0 }],
    undefined,
    history
  )
  const trigger = await screen.findByRole('button', {
    name: /Usage history.*prod.*0/,
  })
  expect(history).not.toHaveBeenCalled()
  trigger.focus()
  await user.keyboard('{Enter}')
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Usage history' })
  )
  expect(dialog.getByText('prod · ID 3')).toBeVisible()
  expect(await dialog.findByText('$2.25')).toBeVisible()
  expect(
    dialog.getAllByRole('definition').map((node) => node.textContent)
  ).toEqual([
    '$2.25',
    '$0',
    '$1',
    'No usage records',
    'No usage records',
    'No usage records',
    '$1.25',
    'No usage records',
  ])
  expect(history).toHaveBeenCalledWith(
    '/api/channel/3/usage-history',
    [4, 5, 6, 7, 8, 9, 10, 11]
      .map((day) => new Date(2026, 2, day).getTime() / 1000)
      .join(',')
  )
  await user.click(dialog.getByRole('button', { name: 'Last 30 days' }))
  expect(await dialog.findByText('2026-02-09')).toBeVisible()
  expect(dialog.getAllByRole('definition')).toHaveLength(31)
  await user.click(dialog.getByRole('button', { name: 'Custom' }))
  expect(dialog.queryByText('Total')).toBeNull()
  expect(history).toHaveBeenCalledTimes(2)
  await user.click(dialog.getByRole('button', { name: 'Apply' }))
  expect(await dialog.findByText('Total')).toBeVisible()
  expect(history).toHaveBeenCalledTimes(3)
})

it('rejects reversed and overlong custom dates and queries an inclusive month only on Apply', async () => {
  vi.setSystemTime(new Date(2026, 2, 31, 15))
  const user = userEvent.setup()
  const history = vi.fn(async () => ({ success: true, data: [] }))
  await renderChannelsPage(async () => {}, undefined, undefined, history)
  await user.click(await screen.findByRole('button', { name: /Usage history/ }))
  const dialog = within(
    await screen.findByRole('dialog', { name: 'Usage history' })
  )
  await user.click(dialog.getByRole('button', { name: 'Custom' }))
  const apply = dialog.getByRole('button', { name: 'Apply' })
  await user.click(dialog.getByRole('button', { name: /End Time/ }))
  await user.click(within(await screen.findByRole('grid')).getByText('20'))
  expect(screen.queryByRole('grid')).toBeNull()
  await user.click(apply)
  expect(dialog.getByRole('alert')).toHaveTextContent('Invalid date range')
  await user.click(dialog.getByRole('button', { name: 'Last 7 days' }))
  await user.click(dialog.getByRole('button', { name: 'Custom' }))
  await user.click(dialog.getByRole('button', { name: /Start Time/ }))
  await user.click(
    await screen.findByRole('button', { name: /previous month/i })
  )
  await user.click(within(screen.getByRole('grid')).getByText('28'))
  await user.click(dialog.getByRole('button', { name: 'Apply' }))
  expect(dialog.getByRole('alert')).toHaveTextContent('Select up to 31 days')
  await user.click(dialog.getByRole('button', { name: /Start Time/ }))
  await user.click(within(await screen.findByRole('grid')).getAllByText('1')[0])
  expect(history).toHaveBeenCalledTimes(2)
  await user.click(dialog.getByRole('button', { name: 'Apply' }))
  expect(await dialog.findAllByRole('definition')).toHaveLength(32)
  expect(history).toHaveBeenCalledTimes(3)
})

it('opens unavailable table amounts, retries failures and clears previous channel results', async () => {
  localStorage.setItem('channels:view-mode', 'table')
  const user = userEvent.setup()
  const history = vi
    .fn()
    .mockResolvedValueOnce({ success: false, message: 'offline' })
    .mockResolvedValueOnce({
      success: true,
      data: [{ day_index: 0, used_quota: 5000000 }],
    })
    .mockResolvedValueOnce({ success: true, data: [] })
  await renderChannelsPage(
    async () => {},
    [
      { ...channel('prod'), today_used_quota: undefined },
      { ...channel('second'), id: 4 },
    ],
    undefined,
    history
  )
  await user.click(
    await screen.findByRole('button', { name: /Usage history.*prod.*—/ })
  )
  await user.click(await screen.findByRole('button', { name: 'Retry' }))
  expect(await screen.findAllByText('$10')).toHaveLength(2)
  await user.keyboard('{Escape}')
  await user.click(
    await screen.findByRole('button', { name: /Usage history.*second/ })
  )
  expect(await screen.findAllByText('No usage records')).toHaveLength(8)
  expect(screen.queryByText('$10')).toBeNull()
  expect(history).toHaveBeenLastCalledWith(
    '/api/channel/4/usage-history',
    expect.any(String)
  )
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
