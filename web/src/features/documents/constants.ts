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
import type { TFunction } from 'i18next'

import type { StatusBadgeProps } from '@/components/status-badge'

// ============================================================================
// Document Language Configuration
// ============================================================================

export const DOCUMENT_LANGUAGES = [
  'en',
  'zh',
  'zh-TW',
  'fr',
  'ru',
  'ja',
  'vi',
] as const

export type DocLanguage = (typeof DOCUMENT_LANGUAGES)[number]

export const DOCUMENT_BASE_LANGUAGE: DocLanguage = 'en'

// Proper language names are kept untranslated on purpose.
export const DOCUMENT_LANGUAGE_LABELS: Record<DocLanguage, string> = {
  en: 'English',
  zh: '简体中文',
  'zh-TW': '繁體中文',
  fr: 'Français',
  ru: 'Русский',
  ja: '日本語',
  vi: 'Tiếng Việt',
}

// ============================================================================
// Document Visibility Configuration
// ============================================================================

export const DOCUMENT_VISIBILITY = {
  PUBLIC: 1,
  LOGGED_IN: 2,
  ADMIN: 3,
} as const

// labelKey values are i18n keys; use t(config.labelKey) in components
export const DOCUMENT_VISIBILITIES: Record<
  number,
  Pick<StatusBadgeProps, 'variant'> & {
    labelKey: string
    value: number
  }
> = {
  [DOCUMENT_VISIBILITY.PUBLIC]: {
    labelKey: 'Public',
    variant: 'success',
    value: DOCUMENT_VISIBILITY.PUBLIC,
  },
  [DOCUMENT_VISIBILITY.LOGGED_IN]: {
    labelKey: 'Logged-in Users',
    variant: 'warning',
    value: DOCUMENT_VISIBILITY.LOGGED_IN,
  },
  [DOCUMENT_VISIBILITY.ADMIN]: {
    labelKey: 'Administrators',
    variant: 'neutral',
    value: DOCUMENT_VISIBILITY.ADMIN,
  },
} as const

export function getDocumentVisibilityOptions(t: TFunction) {
  return Object.values(DOCUMENT_VISIBILITIES).map((config) => ({
    label: t(config.labelKey),
    value: String(config.value),
  }))
}

// ============================================================================
// Publish State Configuration
// ============================================================================

export const DOCUMENT_PUBLISH_STATES = {
  published: { labelKey: 'Published', variant: 'success' },
  draft: { labelKey: 'Draft', variant: 'neutral' },
} as const

// ============================================================================
// Error Messages
// ============================================================================

// i18n keys; use t(ERROR_MESSAGES.xxx) when displaying.
export const ERROR_MESSAGES = {
  UNEXPECTED: 'An unexpected error occurred',
  LOAD_TOPICS_FAILED: 'Failed to load document topics',
  CREATE_TOPIC_FAILED: 'Failed to create document topic',
  UPDATE_TOPIC_FAILED: 'Failed to update document topic',
  DELETE_TOPIC_FAILED: 'Failed to delete document topic',
  LOAD_DOCUMENTS_FAILED: 'Failed to load documents',
  CREATE_DOCUMENT_FAILED: 'Failed to create document',
  UPDATE_DOCUMENT_FAILED: 'Failed to update document',
  DELETE_DOCUMENT_FAILED: 'Failed to delete document',
} as const

// ============================================================================
// Success Messages (i18n keys; use t(SUCCESS_MESSAGES.xxx) when displaying)
// ============================================================================

export const SUCCESS_MESSAGES = {
  TOPIC_CREATED: 'Topic created successfully',
  TOPIC_UPDATED: 'Topic updated successfully',
  TOPIC_DELETED: 'Topic deleted successfully',
  DOCUMENT_CREATED: 'Document created successfully',
  DOCUMENT_UPDATED: 'Document updated successfully',
  DOCUMENT_DELETED: 'Document deleted successfully',
} as const
