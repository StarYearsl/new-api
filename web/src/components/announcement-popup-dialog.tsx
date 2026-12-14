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
import { useQuery } from '@tanstack/react-query'
import { useRouterState } from '@tanstack/react-router'
import { Megaphone } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Dialog } from '@/components/dialog'
import { RichContent } from '@/components/rich-content'
import { Button } from '@/components/ui/button'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  getAnnouncementKey,
  getPopupAnnouncementKey,
  getUnseenPopupAnnouncements,
  isPopupSuppressedPath,
  pruneSeenPopupAnnouncementKeys,
  type AnnouncementRecord,
} from '@/lib/announcement'
import { getAnnouncementColorClass } from '@/lib/colors'
import { statusQueryOptions } from '@/lib/status-query'
import { formatDateTimeObject } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'
import { useNotificationStore } from '@/stores/notification-store'

function formatPublishDate(publishDate?: string | Date): string {
  if (!publishDate) return ''
  const parsed = publishDate instanceof Date ? publishDate : new Date(publishDate)
  if (Number.isNaN(parsed.getTime())) return ''
  return formatDateTimeObject(parsed)
}

export function AnnouncementPopupDialog() {
  const { t } = useTranslation()
  const isAuthenticated = useAuthStore((state) => Boolean(state.auth.user))
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const suppressed = isPopupSuppressedPath(pathname)
  const canShowPopup = isAuthenticated && !suppressed

  const { data: status } = useQuery({
    ...statusQueryOptions,
    enabled: canShowPopup,
  })

  const seenPopupAnnouncementKeys = useNotificationStore(
    (state) => state.seenPopupAnnouncementKeys
  )
  const markPopupAnnouncementsSeen = useNotificationStore(
    (state) => state.markPopupAnnouncementsSeen
  )
  const setSeenPopupAnnouncementKeys = useNotificationStore(
    (state) => state.setSeenPopupAnnouncementKeys
  )
  const markAnnouncementsRead = useNotificationStore(
    (state) => state.markAnnouncementsRead
  )

  const [queue, setQueue] = useState<AnnouncementRecord[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const announcementsEnabled = status?.announcements_enabled === true

  useEffect(() => {
    if (!canShowPopup || !announcementsEnabled) {
      if (queue.length > 0) {
        setQueue([])
        setCurrentIndex(0)
      }
      return
    }

    if (!status || !Array.isArray(status.announcements)) return

    const announcements = status.announcements as AnnouncementRecord[]
    const prunedKeys = pruneSeenPopupAnnouncementKeys(
      announcements,
      seenPopupAnnouncementKeys
    )
    const keysChanged =
      prunedKeys.length !== seenPopupAnnouncementKeys.length ||
      prunedKeys.some((key, index) => key !== seenPopupAnnouncementKeys[index])
    if (keysChanged) {
      setSeenPopupAnnouncementKeys(prunedKeys)
    }

    if (queue.length > 0) return

    const unseen = getUnseenPopupAnnouncements(announcements, prunedKeys)
    if (unseen.length > 0) {
      setQueue(unseen)
      setCurrentIndex(0)
    }
  }, [
    announcementsEnabled,
    canShowPopup,
    queue.length,
    seenPopupAnnouncementKeys,
    setSeenPopupAnnouncementKeys,
    status,
  ])

  const total = queue.length
  const safeIndex = total > 0 ? Math.min(currentIndex, total - 1) : 0
  const currentItem = total > 0 ? queue[safeIndex] : null
  const isOpen = canShowPopup && announcementsEnabled && currentItem !== null
  const isFirstPage = safeIndex === 0
  const isLastPage = total > 0 && safeIndex >= total - 1

  const handleClose = useCallback(() => {
    if (!isLastPage) return

    const popupKeys = queue.map((item) => getPopupAnnouncementKey(item))
    const announcementKeys = queue
      .map((item) => getAnnouncementKey(item))
      .filter(Boolean)

    if (popupKeys.length > 0) {
      markPopupAnnouncementsSeen(popupKeys)
    }
    if (announcementKeys.length > 0) {
      markAnnouncementsRead(announcementKeys)
    }

    setQueue([])
    setCurrentIndex(0)
  }, [isLastPage, markAnnouncementsRead, markPopupAnnouncementsSeen, queue])

  const handleOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        handleClose()
      }
    },
    [handleClose]
  )

  const handlePrevious = useCallback(() => {
    setCurrentIndex((prev) => Math.max(prev - 1, 0))
  }, [])

  const handleNext = useCallback(() => {
    setCurrentIndex((prev) => Math.min(prev + 1, Math.max(total - 1, 0)))
  }, [total])

  if (!isOpen || !currentItem) {
    return null
  }

  const publishedText = formatPublishDate(currentItem.publishDate)
  const itemKey = getPopupAnnouncementKey(currentItem)

  return (
    <Dialog
      open={isOpen}
      onOpenChange={handleOpenChange}
      disablePointerDismissal={!isLastPage}
      showCloseButton={isLastPage}
      contentClassName='sm:max-w-lg'
      contentHeight='auto'
      bodyClassName='space-y-4'
      footerClassName='sm:items-center'
      title={
        <span className='flex items-center gap-2'>
          <Megaphone
            className='text-primary size-4 shrink-0'
            aria-hidden='true'
          />
          <span>{t('System Announcements')}</span>
        </span>
      }
      description={
        publishedText ? (
          <span className='inline-flex items-center gap-2'>
            <span
              className={cn(
                'inline-block size-2 shrink-0 rounded-full',
                getAnnouncementColorClass(currentItem.type)
              )}
              aria-hidden='true'
            />
            <span>{`${t('Published:')} ${publishedText}`}</span>
          </span>
        ) : undefined
      }
      footer={
        <div className='flex w-full items-center justify-between gap-2'>
          <div className='text-muted-foreground text-xs tabular-nums'>
            {total > 1 ? `${safeIndex + 1} / ${total}` : null}
          </div>
          <div className='flex items-center gap-2'>
            {total > 1 && !isFirstPage ? (
              <Button type='button' variant='outline' onClick={handlePrevious}>
                {t('Previous page')}
              </Button>
            ) : null}
            {isLastPage ? (
              <Button type='button' onClick={handleClose}>
                {t('Close')}
              </Button>
            ) : (
              <Button type='button' onClick={handleNext}>
                {t('Next page')}
              </Button>
            )}
          </div>
        </div>
      }
    >
      <ScrollArea className='max-h-[min(56vh,480px)] pr-4'>
        <div key={itemKey} className='space-y-4'>
          {currentItem.content ? (
            <div className='text-sm'>
              <RichContent breaks content={currentItem.content} />
            </div>
          ) : null}
          {currentItem.extra ? (
            <div className='border-t pt-3'>
              <h4 className='mb-1.5 text-xs font-medium'>
                {t('Additional Information')}
              </h4>
              <RichContent
                breaks
                content={currentItem.extra}
                className='text-muted-foreground text-xs'
              />
            </div>
          ) : null}
        </div>
      </ScrollArea>
    </Dialog>
  )
}
