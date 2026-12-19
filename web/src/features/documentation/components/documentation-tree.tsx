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
import { ChevronDown, ChevronRight, FileText } from 'lucide-react'
import { useMemo, useState } from 'react'

import {
  buildTopicTree,
  type TopicTreeNode,
} from '@/features/documents/lib/document-tree'
import type {
  PublicDocumentSummary,
  PublicTopic,
} from '@/features/documents/types'
import { cn } from '@/lib/utils'

type DocumentationTreeProps = {
  topics: PublicTopic[]
  documents: PublicDocumentSummary[]
  selectedDocId: number | null
  onSelectDocument: (docId: number) => void
}

function compareById<T extends { id: number; sort: number }>(a: T, b: T) {
  if (a.sort !== b.sort) return a.sort - b.sort
  return a.id - b.id
}

function TopicBranch(props: {
  node: TopicTreeNode<PublicTopic>
  documentsByTopic: Map<number, PublicDocumentSummary[]>
  visibleTopicIds: Set<number>
  selectedDocId: number | null
  onSelectDocument: (docId: number) => void
  collapsed: Set<number>
  onToggle: (topicId: number) => void
}) {
  const topic = props.node.topic
  if (!props.visibleTopicIds.has(topic.id)) return null

  const documents = props.documentsByTopic.get(topic.id) ?? []
  const hasChildren = props.node.children.length > 0
  const isExpanded = !props.collapsed.has(topic.id)

  return (
    <li>
      {hasChildren ? (
        <button
          type='button'
          className='hover:bg-muted/60 flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-start text-sm font-medium'
          onClick={() => props.onToggle(topic.id)}
          aria-expanded={isExpanded}
        >
          {isExpanded ? (
            <ChevronDown className='text-muted-foreground size-3.5 shrink-0' />
          ) : (
            <ChevronRight className='text-muted-foreground size-3.5 shrink-0' />
          )}
          <span className='truncate'>{topic.name}</span>
        </button>
      ) : (
        <div className='flex items-center gap-1.5 px-2 py-1.5 text-sm font-medium'>
          <span className='truncate'>{topic.name}</span>
        </div>
      )}
      {isExpanded ? (
        <ul className='ml-3 border-l pl-1'>
          {props.node.children.map((child) => (
            <TopicBranch
              key={child.topic.id}
              node={child}
              documentsByTopic={props.documentsByTopic}
              visibleTopicIds={props.visibleTopicIds}
              selectedDocId={props.selectedDocId}
              onSelectDocument={props.onSelectDocument}
              collapsed={props.collapsed}
              onToggle={props.onToggle}
            />
          ))}
          {documents.map((doc) => (
            <li key={doc.id}>
              <button
                type='button'
                className={cn(
                  'flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-start text-sm hover:bg-muted/60',
                  props.selectedDocId === doc.id &&
                    'bg-accent text-accent-foreground'
                )}
                onClick={() => props.onSelectDocument(doc.id)}
                aria-current={props.selectedDocId === doc.id || undefined}
              >
                <FileText className='text-muted-foreground size-3.5 shrink-0' />
                <span className='truncate'>{doc.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function DocumentationTree(props: DocumentationTreeProps) {
  const [collapsed, setCollapsed] = useState<Set<number>>(() => new Set())

  const documentsByTopic = useMemo(() => {
    const map = new Map<number, PublicDocumentSummary[]>()
    for (const doc of [...props.documents].sort(compareById)) {
      const list = map.get(doc.topic_id)
      if (list) {
        list.push(doc)
      } else {
        map.set(doc.topic_id, [doc])
      }
    }
    return map
  }, [props.documents])

  const tree = useMemo(() => buildTopicTree(props.topics), [props.topics])

  // A topic is visible when it or one of its ancestors holds documents.
  const visibleTopicIds = useMemo(() => {
    const byId = new Map(props.topics.map((topic) => [topic.id, topic]))
    const visible = new Set<number>()
    for (const docTopicId of documentsByTopic.keys()) {
      let current: number | undefined = docTopicId
      while (current !== undefined && current !== 0) {
        if (visible.has(current)) break
        visible.add(current)
        current = byId.get(current)?.parent_id
      }
    }
    return visible
  }, [props.topics, documentsByTopic])

  const toggleTopic = (topicId: number) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(topicId)) {
        next.delete(topicId)
      } else {
        next.add(topicId)
      }
      return next
    })
  }

  return (
    <nav
      aria-label='Documentation'
      className='w-full shrink-0 rounded-lg border p-2 lg:w-72'
    >
      <ul className='space-y-0.5'>
        {tree.map((node) => (
          <TopicBranch
            key={node.topic.id}
            node={node}
            documentsByTopic={documentsByTopic}
            visibleTopicIds={visibleTopicIds}
            selectedDocId={props.selectedDocId}
            onSelectDocument={props.onSelectDocument}
            collapsed={collapsed}
            onToggle={toggleTopic}
          />
        ))}
      </ul>
    </nav>
  )
}
