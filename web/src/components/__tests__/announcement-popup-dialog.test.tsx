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
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest'

import {
  getLegacyPopupAnnouncementKey,
  getPopupAnnouncementKey,
} from '@/lib/announcement'
import { ROLE } from '@/lib/roles'
import { STATUS_QUERY_KEY } from '@/lib/status-query'
import { useAuthStore } from '@/stores/auth-store'
import { useNotificationStore } from '@/stores/notification-store'

import { AnnouncementPopupDialog } from '../announcement-popup-dialog'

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

afterEach(() => {
  useAuthStore.setState(useAuthStore.getInitialState(), true)
  useNotificationStore.setState(useNotificationStore.getInitialState(), true)
  window.localStorage.clear()
})

interface RenderPopupOptions {
  authenticated?: boolean
  initialPath?: string
  announcementsEnabled?: boolean
  announcements?: Array<Record<string, unknown>>
}

async function renderPopupDialog(options: RenderPopupOptions = {}) {
  const {
    authenticated = true,
    initialPath = '/dashboard/overview',
    announcementsEnabled = true,
    announcements = [],
  } = options

  if (authenticated) {
    useAuthStore.getState().auth.setUser({
      id: 1,
      username: 'alice',
      role: ROLE.USER,
    })
  }

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  client.setQueryData(STATUS_QUERY_KEY, {
    announcements_enabled: announcementsEnabled,
    announcements,
  })

  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <AnnouncementPopupDialog />,
    }),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  })
  await router.load()

  const rendered = render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
  return { ...rendered, client }
}

test('does not open popup when user is not logged in', async () => {
  await renderPopupDialog({
    authenticated: false,
    announcements: [
      {
        id: 1,
        content: 'Guest should not see this',
        publishDate: '2026-12-13T10:00:00Z',
        type: 'default',
        popup: true,
      },
    ],
  })

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('does not open popup on sign-in or sign-up routes even when logged in', async () => {
  const announcements = [
    {
      id: 1,
      content: 'Auth route suppressed popup',
      publishDate: '2026-12-13T10:00:00Z',
      type: 'default',
      popup: true,
    },
  ]

  const first = await renderPopupDialog({
    authenticated: true,
    initialPath: '/sign-in',
    announcements,
  })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  first.unmount()

  await renderPopupDialog({
    authenticated: true,
    initialPath: '/sign-up',
    announcements,
  })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('does not open popup when announcements panel is disabled or no popup announcements exist', async () => {
  const disabledRender = await renderPopupDialog({
    announcementsEnabled: false,
    announcements: [
      {
        id: 1,
        content: 'Hidden when disabled',
        publishDate: '2026-12-13T10:00:00Z',
        popup: true,
      },
    ],
  })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  disabledRender.unmount()

  await renderPopupDialog({
    announcementsEnabled: true,
    announcements: [
      {
        id: 2,
        content: 'Regular announcement only',
        publishDate: '2026-12-13T10:00:00Z',
        popup: false,
      },
    ],
  })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('opens single unseen popup announcement, allows immediate close, and remembers seen state', async () => {
  const user = userEvent.setup()
  const announcements = [
    {
      id: 1,
      content: 'Single popup announcement',
      extra: 'Extra note',
      publishDate: '2026-12-13T10:00:00Z',
      type: 'info',
      popup: true,
    },
  ]

  const first = await renderPopupDialog({ announcements })

  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  expect(screen.getByText('Single popup announcement')).toBeInTheDocument()
  expect(screen.getByText('Extra note')).toBeInTheDocument()
  expect(
    screen.queryByRole('button', { name: 'Next page' })
  ).not.toBeInTheDocument()

  const closeButton = screen.getAllByRole('button', { name: 'Close' }).at(-1)
  expect(closeButton).toBeDefined()
  if (closeButton) {
    await user.click(closeButton)
  }

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  first.unmount()

  // Re-opening the site with the same announcement should not trigger again.
  await renderPopupDialog({ announcements })
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('paginates multiple unseen popup announcements and only permits closing on the last page', async () => {
  const user = userEvent.setup()
  const announcements = [
    {
      id: 3,
      content: 'First popup page',
      publishDate: '2026-12-13T12:00:00Z',
      type: 'warning',
      popup: true,
    },
    {
      id: 2,
      content: 'Non-popup announcement skipped',
      publishDate: '2026-12-13T11:00:00Z',
      type: 'default',
      popup: false,
    },
    {
      id: 1,
      content: 'Second popup page',
      publishDate: '2026-12-13T10:00:00Z',
      type: 'success',
      popup: true,
    },
  ]

  const first = await renderPopupDialog({ announcements })

  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  expect(screen.getByText('First popup page')).toBeInTheDocument()
  expect(screen.getByText('1 / 2')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

  // Escape must not close the dialog before reaching the last page.
  await user.keyboard('{Escape}')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(screen.getByText('First popup page')).toBeInTheDocument()

  // Advance to the last page.
  await user.click(screen.getByRole('button', { name: 'Next page' }))
  expect(screen.getByText('Second popup page')).toBeInTheDocument()
  expect(screen.getByText('2 / 2')).toBeInTheDocument()

  // Navigating back to the first page still works.
  await user.click(screen.getByRole('button', { name: 'Previous page' }))
  expect(screen.getByText('First popup page')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument()

  // Return to the last page and close.
  await user.click(screen.getByRole('button', { name: 'Next page' }))
  const closeButton = screen.getAllByRole('button', { name: 'Close' }).at(-1)
  expect(closeButton).toBeDefined()
  if (closeButton) {
    await user.click(closeButton)
  }

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
  first.unmount()

  // Updating content of a previously seen popup announcement shows it again.
  const updatedAnnouncements = [
    {
      ...announcements[0],
      content: 'First popup page updated',
    },
    announcements[2],
  ]
  await renderPopupDialog({ announcements: updatedAnnouncements })
  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  expect(screen.getByText('First popup page updated')).toBeInTheDocument()
  expect(screen.queryByText('Second popup page')).not.toBeInTheDocument()
})

test('prunes stale popup keys, uses unsigned hashes, and migrates legacy signed keys without re-opening', async () => {
  const activeAnnouncement = {
    id: 41,
    content: 'Announcement whose legacy signed hash may be negative',
    publishDate: '2026-12-13T10:00:00Z',
    type: 'info',
    popup: true,
  }
  const unsignedKey = getPopupAnnouncementKey(activeAnnouncement)
  const legacyKey = getLegacyPopupAnnouncementKey(activeAnnouncement)

  expect(legacyKey).toMatch(/:-/)
  expect(unsignedKey).not.toMatch(/:-/)
  expect(unsignedKey).not.toBe(legacyKey)

  useNotificationStore
    .getState()
    .setSeenPopupAnnouncementKeys([
      legacyKey,
      'popup:id:999:stale-removed-announcement',
    ])

  await renderPopupDialog({ announcements: [activeAnnouncement] })

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await waitFor(() => {
    expect(useNotificationStore.getState().seenPopupAnnouncementKeys).toEqual([
      unsignedKey,
    ])
  })
})

test('closes open popup dialog immediately when announcements_enabled turns false', async () => {
  const announcements = [
    {
      id: 77,
      content: 'Live popup before global disable',
      publishDate: '2026-12-13T10:00:00Z',
      type: 'warning',
      popup: true,
    },
  ]

  const { client } = await renderPopupDialog({ announcements })

  expect(await screen.findByRole('dialog')).toBeInTheDocument()
  expect(
    screen.getByText('Live popup before global disable')
  ).toBeInTheDocument()

  act(() => {
    client.setQueryData(STATUS_QUERY_KEY, {
      announcements_enabled: false,
      announcements,
    })
  })

  await waitFor(() => {
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
