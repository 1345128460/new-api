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
import { describe, expect, it } from 'vitest'

import {
  buildTopicTree,
  collectTopicDescendantIds,
  getDocumentTitle,
  getTopicName,
  normalizeDocLanguage,
  pickTranslation,
} from '../lib/document-tree'
import type { DocumentTopic } from '../types'

function makeTopic(
  id: number,
  parent_id: number,
  sort: number,
  name = `Topic ${id}`
): DocumentTopic {
  return { id, parent_id, sort, translations: [{ lang: 'en', name }] }
}

describe('buildTopicTree', () => {
  it('returns an empty tree for an empty topic list', () => {
    expect(buildTopicTree([])).toEqual([])
  })

  it('returns a single root node for a single topic', () => {
    const tree = buildTopicTree([makeTopic(1, 0, 0)])
    expect(tree).toHaveLength(1)
    expect(tree[0].topic.id).toBe(1)
    expect(tree[0].children).toEqual([])
  })

  it('nests child topics under their parent across multiple levels', () => {
    const topics = [makeTopic(1, 0, 0), makeTopic(2, 1, 0), makeTopic(3, 2, 0)]
    const tree = buildTopicTree(topics)
    expect(tree).toHaveLength(1)
    expect(tree[0].topic.id).toBe(1)
    expect(tree[0].children[0].topic.id).toBe(2)
    expect(tree[0].children[0].children[0].topic.id).toBe(3)
  })

  it('orders siblings by sort ascending, then id ascending', () => {
    const topics = [
      makeTopic(3, 0, 1),
      makeTopic(2, 0, 1),
      makeTopic(1, 0, 0),
      makeTopic(5, 2, 0),
      makeTopic(4, 2, 0),
    ]
    const tree = buildTopicTree(topics)
    expect(tree.map((node) => node.topic.id)).toEqual([1, 2, 3])
    expect(tree[1].children.map((node) => node.topic.id)).toEqual([4, 5])
  })

  it('treats topics with a missing parent as roots', () => {
    const topics = [makeTopic(7, 99, 0), makeTopic(1, 0, 0)]
    const tree = buildTopicTree(topics)
    expect(tree.map((node) => node.topic.id).sort()).toEqual([1, 7])
  })
})

describe('collectTopicDescendantIds', () => {
  const topics = [
    makeTopic(1, 0, 0),
    makeTopic(2, 1, 0),
    makeTopic(3, 1, 0),
    makeTopic(4, 2, 0),
  ]

  it('includes the topic itself and all descendants', () => {
    expect(collectTopicDescendantIds(topics, 1)).toEqual(new Set([1, 2, 3, 4]))
  })

  it('includes only the topic itself and its subtree for a mid-level topic', () => {
    expect(collectTopicDescendantIds(topics, 2)).toEqual(new Set([2, 4]))
  })

  it('returns only the id itself for a leaf topic', () => {
    expect(collectTopicDescendantIds(topics, 4)).toEqual(new Set([4]))
  })

  it('returns only the given id when the topic does not exist', () => {
    expect(collectTopicDescendantIds(topics, 42)).toEqual(new Set([42]))
  })
})

describe('normalizeDocLanguage', () => {
  it('passes through the seven supported language codes', () => {
    const supported = ['en', 'zh', 'zh-TW', 'fr', 'ru', 'ja', 'vi']
    for (const code of supported) {
      expect(normalizeDocLanguage(code)).toBe(code)
    }
  })

  it('maps zh-CN to zh', () => {
    expect(normalizeDocLanguage('zh-CN')).toBe('zh')
  })

  it('maps zhTW and zh-TW to zh-TW', () => {
    expect(normalizeDocLanguage('zhTW')).toBe('zh-TW')
    expect(normalizeDocLanguage('zh-TW')).toBe('zh-TW')
    expect(normalizeDocLanguage('zh-Hant')).toBe('zh-TW')
    expect(normalizeDocLanguage('zh-HK')).toBe('zh-TW')
  })

  it('maps regional variants to their base language', () => {
    expect(normalizeDocLanguage('en-US')).toBe('en')
    expect(normalizeDocLanguage('fr-FR')).toBe('fr')
    expect(normalizeDocLanguage('ja-JP')).toBe('ja')
    expect(normalizeDocLanguage('zh_CN')).toBe('zh')
  })

  it('falls back to en for unknown or empty codes', () => {
    expect(normalizeDocLanguage('de-DE')).toBe('en')
    expect(normalizeDocLanguage('klingon')).toBe('en')
    expect(normalizeDocLanguage('')).toBe('en')
  })
})

describe('pickTranslation', () => {
  const translations = [
    { lang: 'zh', name: '中文' },
    { lang: 'en', name: 'English' },
  ]

  it('returns the requested language when present', () => {
    expect(pickTranslation(translations, 'zh')).toEqual({
      lang: 'zh',
      name: '中文',
    })
  })

  it('falls back to the base language when the requested language is missing', () => {
    expect(pickTranslation(translations, 'ja')).toEqual({
      lang: 'en',
      name: 'English',
    })
  })

  it('tolerates a missing, null, or empty translations list', () => {
    expect(pickTranslation(undefined, 'en')).toBeUndefined()
    expect(pickTranslation(null, 'en')).toBeUndefined()
    expect(pickTranslation([], 'en')).toBeUndefined()
  })

  it('returns empty display text when translations are missing', () => {
    expect(getTopicName({ id: 1, parent_id: 0, sort: 0 }, 'en')).toBe('')
    expect(
      getDocumentTitle(
        { id: 1, topic_id: 1, visibility: 1, is_published: true, sort: 0 },
        'en'
      )
    ).toBe('')
  })
})
