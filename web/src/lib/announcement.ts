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

export interface AnnouncementRecord {
  id?: number | string
  type?: string
  content?: string
  extra?: string
  publishDate?: string | Date
  title?: string
  link?: string
  popup?: boolean
}

const POPUP_SUPPRESSED_PATH_PREFIXES = [
  '/setup',
  '/sign-in',
  '/sign-up',
  '/register',
  '/forgot-password',
  '/reset',
  '/user/reset',
  '/otp',
  '/oauth',
] as const

function computeHash32(input: string): number {
  let hash = 0
  if (!input) return 0

  for (let i = 0; i < input.length; i += 1) {
    const chr = input.charCodeAt(i)
    hash = (hash << 5) - hash + chr
    hash |= 0
  }

  return hash
}

function hashString(input: string): string {
  return (computeHash32(input) >>> 0).toString(36)
}

function legacySignedHashString(input: string): string {
  return computeHash32(input).toString(36)
}

function normalizePublishDate(publishDate?: string | Date): string {
  if (!publishDate) return ''
  return publishDate instanceof Date ? publishDate.toISOString() : publishDate
}

/**
 * Generate a unique key for an announcement in the notification center.
 * Prefer backend id, fall back to a content hash so edits register.
 */
export function getAnnouncementKey(
  item: AnnouncementRecord | Record<string, unknown>
): string {
  if (!item) return ''

  if (item.id !== undefined && item.id !== null) {
    return `id:${String(item.id)}`
  }

  const fingerprint = JSON.stringify({
    publishDate: normalizePublishDate(
      item.publishDate as string | Date | undefined
    ),
    content: ((item.content as string) || '').trim(),
    extra: ((item.extra as string) || '').trim(),
    type: (item.type as string) || '',
    title: ((item.title as string) || '').trim(),
    link: ((item.link as string) || '').trim(),
  })
  return `hash:${hashString(fingerprint)}`
}

function buildPopupAnnouncementFingerprint(item: AnnouncementRecord): {
  prefix: string
  fingerprint: string
} {
  const fingerprint = JSON.stringify({
    id: item.id ?? null,
    publishDate: normalizePublishDate(item.publishDate),
    content: (item.content ?? '').trim(),
    extra: (item.extra ?? '').trim(),
    type: item.type ?? 'default',
  })
  const prefix =
    item.id !== undefined && item.id !== null ? `id:${String(item.id)}:` : ''
  return { prefix, fingerprint }
}

/**
 * Generate a content-aware fingerprint key for popup announcement tracking.
 * Combining id and content ensures edited or recreated announcements display again.
 */
export function getPopupAnnouncementKey(item: AnnouncementRecord): string {
  const { prefix, fingerprint } = buildPopupAnnouncementFingerprint(item)
  return `popup:${prefix}${hashString(fingerprint)}`
}

/**
 * Legacy signed-hash key format kept for backward-compatible seen lookup and
 * automatic migration so previously dismissed announcements do not re-open.
 */
export function getLegacyPopupAnnouncementKey(
  item: AnnouncementRecord
): string {
  const { prefix, fingerprint } = buildPopupAnnouncementFingerprint(item)
  return `popup:${prefix}${legacySignedHashString(fingerprint)}`
}

/**
 * Prune stale popup announcement keys that no longer exist in the current
 * announcements list and migrate matched legacy signed-hash keys to the
 * unsigned key format.
 */
export function pruneSeenPopupAnnouncementKeys(
  announcements: AnnouncementRecord[],
  seenKeys: string[]
): string[] {
  if (seenKeys.length === 0) return seenKeys

  const canonicalByValidKey = new Map<string, string>()
  for (const item of announcements) {
    if (item.popup !== true) continue
    if (!(item.content ?? '').trim()) continue
    const key = getPopupAnnouncementKey(item)
    const legacyKey = getLegacyPopupAnnouncementKey(item)
    canonicalByValidKey.set(key, key)
    if (legacyKey !== key) {
      canonicalByValidKey.set(legacyKey, key)
    }
  }

  const nextKeys: string[] = []
  const added = new Set<string>()
  for (const seenKey of seenKeys) {
    const canonical = canonicalByValidKey.get(seenKey)
    if (!canonical || added.has(canonical)) continue
    added.add(canonical)
    nextKeys.push(canonical)
  }

  return nextKeys
}

/**
 * Return popup-enabled announcements that the user has not seen yet,
 * preserving the order returned by the backend.
 */
export function getUnseenPopupAnnouncements(
  announcements: AnnouncementRecord[],
  seenKeys: string[]
): AnnouncementRecord[] {
  const seenSet = new Set(seenKeys)
  const addedSet = new Set<string>()
  const result: AnnouncementRecord[] = []

  for (const item of announcements) {
    if (item.popup !== true) continue
    if (!(item.content ?? '').trim()) continue
    const key = getPopupAnnouncementKey(item)
    const legacyKey = getLegacyPopupAnnouncementKey(item)
    if (seenSet.has(key) || seenSet.has(legacyKey) || addedSet.has(key)) {
      continue
    }
    addedSet.add(key)
    result.push(item)
  }

  return result
}

/**
 * Check whether popup announcements should be suppressed on the given route.
 * Skips initial setup and authentication routes (login / registration / reset).
 */
export function isPopupSuppressedPath(pathname: string): boolean {
  const normalized = pathname.trim()
  return POPUP_SUPPRESSED_PATH_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  )
}
