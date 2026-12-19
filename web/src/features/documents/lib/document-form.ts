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
import { z } from 'zod'

import {
  DOCUMENT_LANGUAGES,
  DOCUMENT_VISIBILITY,
  type DocLanguage,
} from '../constants'
import type { Document, DocumentTranslation, DocumentTopic } from '../types'

// ============================================================================
// Document Form Schema
// ============================================================================

function titleFieldsSchema(t: TFunction) {
  return z.object({
    en: z.string().min(1, t('English title is required')),
    zh: z.string(),
    'zh-TW': z.string(),
    fr: z.string(),
    ru: z.string(),
    ja: z.string(),
    vi: z.string(),
  })
}

function nameFieldsSchema(t: TFunction) {
  return z.object({
    en: z.string().min(1, t('Topic name is required')),
    zh: z.string(),
    'zh-TW': z.string(),
    fr: z.string(),
    ru: z.string(),
    ja: z.string(),
    vi: z.string(),
  })
}

function contentFieldsSchema() {
  return z.object({
    en: z.string(),
    zh: z.string(),
    'zh-TW': z.string(),
    fr: z.string(),
    ru: z.string(),
    ja: z.string(),
    vi: z.string(),
  })
}

export function getDocumentFormSchema(
  t: TFunction
): z.ZodType<DocumentFormValues, DocumentFormValues> {
  return z.object({
    topic_id: z.string().min(1, t('Please select a topic')),
    visibility: z.enum(['1', '2', '3']),
    is_published: z.boolean(),
    sort: z.number().int().min(0, t('Sort must be a non-negative number')),
    titles: titleFieldsSchema(t),
    contents: contentFieldsSchema(),
  })
}

export type DocumentFormValues = {
  topic_id: string
  visibility: string
  is_published: boolean
  sort: number
  titles: Record<DocLanguage, string>
  contents: Record<DocLanguage, string>
}

export const DOCUMENT_FORM_DEFAULT_VALUES: DocumentFormValues = {
  topic_id: '',
  visibility: String(DOCUMENT_VISIBILITY.PUBLIC),
  is_published: true,
  sort: 0,
  titles: Object.fromEntries(
    DOCUMENT_LANGUAGES.map((lang) => [lang, ''])
  ) as Record<DocLanguage, string>,
  contents: Object.fromEntries(
    DOCUMENT_LANGUAGES.map((lang) => [lang, ''])
  ) as Record<DocLanguage, string>,
}

export function transformDocumentToFormDefaults(
  document: Document
): DocumentFormValues {
  const titles = {} as Record<DocLanguage, string>
  const contents = {} as Record<DocLanguage, string>
  for (const lang of DOCUMENT_LANGUAGES) {
    const translation = document.translations?.find(
      (entry) => entry.lang === lang
    )
    titles[lang] = translation?.title ?? ''
    contents[lang] = translation?.content ?? ''
  }

  return {
    topic_id: String(document.topic_id),
    visibility: String(document.visibility),
    is_published: document.is_published,
    sort: document.sort,
    titles,
    contents,
  }
}

export function transformDocumentFormToPayload(
  values: DocumentFormValues,
  id?: number
) {
  const translations: DocumentTranslation[] = DOCUMENT_LANGUAGES.map(
    (lang) => ({
      lang,
      title: values.titles[lang] ?? '',
      content: values.contents[lang] ?? '',
    })
  )

  return {
    id,
    topic_id: Number(values.topic_id),
    visibility: Number(values.visibility),
    is_published: values.is_published,
    sort: values.sort,
    translations,
  }
}

// ============================================================================
// Topic Form Schema
// ============================================================================

export function getTopicFormSchema(
  t: TFunction
): z.ZodType<TopicFormValues, TopicFormValues> {
  return z.object({
    parent_id: z.string(),
    sort: z.number().int().min(0, t('Sort must be a non-negative number')),
    names: nameFieldsSchema(t),
  })
}

export type TopicFormValues = {
  parent_id: string
  sort: number
  names: Record<DocLanguage, string>
}

export const TOPIC_FORM_DEFAULT_VALUES: TopicFormValues = {
  parent_id: '0',
  sort: 0,
  names: Object.fromEntries(
    DOCUMENT_LANGUAGES.map((lang) => [lang, ''])
  ) as Record<DocLanguage, string>,
}

export function transformTopicToFormDefaults(
  topic: DocumentTopic
): TopicFormValues {
  const names = {} as Record<DocLanguage, string>
  for (const lang of DOCUMENT_LANGUAGES) {
    names[lang] =
      topic.translations?.find((entry) => entry.lang === lang)?.name ?? ''
  }

  return {
    parent_id: String(topic.parent_id),
    sort: topic.sort,
    names,
  }
}

export function transformTopicFormToPayload(
  values: TopicFormValues,
  id?: number
) {
  return {
    id,
    parent_id: Number(values.parent_id),
    sort: values.sort,
    translations: DOCUMENT_LANGUAGES.map((lang) => ({
      lang,
      name: values.names[lang] ?? '',
    })),
  }
}
