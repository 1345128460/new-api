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
import {
  DOCUMENT_BASE_LANGUAGE,
  DOCUMENT_LANGUAGES,
  type DocLanguage,
} from '../constants'
import type { Document, DocumentTopic } from '../types'

// ============================================================================
// Topic Tree
// ============================================================================

export interface TopicTopicFields {
  id: number
  parent_id: number
  sort: number
}

export interface TopicTreeNode<T extends TopicTopicFields = DocumentTopic> {
  topic: T
  children: TopicTreeNode<T>[]
}

function compareTopics<T extends TopicTopicFields>(a: T, b: T): number {
  if (a.sort !== b.sort) return a.sort - b.sort
  return a.id - b.id
}

/**
 * Build a sorted topic tree from a flat topic list.
 * Nodes are ordered by `sort` ascending then `id` ascending at every level.
 * Topics whose parent is missing (or themselves) are treated as roots.
 */
export function buildTopicTree<T extends TopicTopicFields>(
  topics: T[]
): TopicTreeNode<T>[] {
  const sorted = [...topics].sort(compareTopics)
  const nodeById = new Map<number, TopicTreeNode<T>>()
  const nodes: TopicTreeNode<T>[] = []
  for (const topic of sorted) {
    const node: TopicTreeNode<T> = { topic, children: [] }
    nodeById.set(topic.id, node)
    nodes.push(node)
  }

  const roots: TopicTreeNode<T>[] = []
  for (const node of nodes) {
    const parent = nodeById.get(node.topic.parent_id)
    if (node.topic.parent_id !== node.topic.id && parent) {
      parent.children.push(node)
    } else {
      roots.push(node)
    }
  }

  const sortNodes = (nodes: TopicTreeNode<T>[]) => {
    nodes.sort((a, b) => compareTopics(a.topic, b.topic))
    for (const node of nodes) sortNodes(node.children)
  }
  sortNodes(roots)

  return roots
}

/**
 * Collect the ids of a topic and all its descendants (children, grandchildren,
 * ...). Returns a Set that always contains the given id itself.
 */
export function collectTopicDescendantIds(
  topics: Array<{ id: number; parent_id: number }>,
  topicId: number
): Set<number> {
  const childrenByParent = new Map<number, number[]>()
  for (const topic of topics) {
    const siblings = childrenByParent.get(topic.parent_id)
    if (siblings) {
      siblings.push(topic.id)
    } else {
      childrenByParent.set(topic.parent_id, [topic.id])
    }
  }

  const result = new Set<number>([topicId])
  const queue: number[] = [topicId]
  while (queue.length > 0) {
    const current = queue.pop()
    if (current === undefined) break
    for (const childId of childrenByParent.get(current) ?? []) {
      if (!result.has(childId)) {
        result.add(childId)
        queue.push(childId)
      }
    }
  }

  return result
}

export interface TopicTreeOption {
  value: string
  label: string
  depth: number
}

/** Flatten a topic tree into indented select options (root topics first). */
export function flattenTopicTreeOptions<T extends TopicTopicFields>(
  tree: TopicTreeNode<T>[],
  getLabel: (topic: T) => string
): TopicTreeOption[] {
  const options: TopicTreeOption[] = []
  const walk = (nodes: TopicTreeNode<T>[], depth: number) => {
    for (const node of nodes) {
      options.push({
        value: String(node.topic.id),
        label: `${' '.repeat(depth * 2)}${getLabel(node.topic)}`,
        depth,
      })
      walk(node.children, depth + 1)
    }
  }
  walk(tree, 0)
  return options
}

// ============================================================================
// Language Normalization
// ============================================================================

/**
 * Normalize an i18n language code (e.g. `zh-CN`, `zhTW`, `zh-TW`, `en-US`)
 * into one of the seven supported document languages. Unmatched codes fall
 * back to the base language (`en`).
 */
export function normalizeDocLanguage(code: string): DocLanguage {
  if (!code) return DOCUMENT_BASE_LANGUAGE

  const normalized = code.trim().replaceAll('_', '-')
  if ((DOCUMENT_LANGUAGES as readonly string[]).includes(normalized)) {
    return normalized as DocLanguage
  }

  const lower = normalized.toLowerCase()
  if (lower === 'zhcn' || lower.startsWith('zh-hans')) return 'zh'
  if (
    lower === 'zhtw' ||
    lower === 'zh-tw' ||
    lower === 'zh-hk' ||
    lower === 'zh-mo' ||
    lower.startsWith('zh-hant')
  ) {
    return 'zh-TW'
  }

  const primary = lower.split('-')[0]
  if ((DOCUMENT_LANGUAGES as readonly string[]).includes(primary)) {
    return primary as DocLanguage
  }

  return DOCUMENT_BASE_LANGUAGE
}

// ============================================================================
// Translation Helpers
// ============================================================================

export interface LangText {
  lang: string
}

/**
 * Pick the translation entry for `lang`, falling back to the base language
 * and then to the first available entry. Tolerates a missing/nullish
 * translations list (older payloads may omit the field entirely).
 */
export function pickTranslation<T extends LangText>(
  translations: T[] | null | undefined,
  lang: string
): T | undefined {
  if (!translations || translations.length === 0) return undefined
  return (
    translations.find((entry) => entry.lang === lang) ??
    translations.find((entry) => entry.lang === DOCUMENT_BASE_LANGUAGE) ??
    translations[0]
  )
}

export function getTopicName(topic: DocumentTopic, lang: string): string {
  return pickTranslation(topic.translations, lang)?.name ?? ''
}

export function getDocumentTitle(document: Document, lang: string): string {
  return pickTranslation(document.translations, lang)?.title ?? ''
}
