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
  ChevronDown,
  ChevronRight,
  FolderClosed,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

import {
  buildTopicTree,
  getTopicName,
  normalizeDocLanguage,
  type TopicTreeNode,
} from '../lib/document-tree'
import { useDocuments } from './documents-provider'

type TopicTreeNodeItemProps = {
  node: TopicTreeNode
  displayLang: string
  expanded: Set<number>
  onToggle: (topicId: number) => void
  onSelect: (topicId: number) => void
  selectedTopicId: number | null
}

function TopicTreeNodeItem(props: TopicTreeNodeItemProps) {
  const { t } = useTranslation()
  const { setOpen, setCurrentTopic, setNewTopicParentId } = useDocuments()
  const topic = props.node.topic
  const hasChildren = props.node.children.length > 0
  const isExpanded = props.expanded.has(topic.id)
  const isSelected = props.selectedTopicId === topic.id

  const handleCreateChild = () => {
    setNewTopicParentId(topic.id)
    setCurrentTopic(null)
    setOpen('create-topic')
  }

  const handleEdit = () => {
    setCurrentTopic(topic)
    setOpen('update-topic')
  }

  const handleDelete = () => {
    setCurrentTopic(topic)
    setOpen('delete-topic')
  }

  let chevron = (
    <FolderClosed className='text-muted-foreground size-3.5 shrink-0' />
  )
  if (hasChildren) {
    chevron = isExpanded ? (
      <ChevronDown className='text-muted-foreground size-3.5 shrink-0' />
    ) : (
      <ChevronRight className='text-muted-foreground size-3.5 shrink-0' />
    )
  }

  return (
    <li>
      <div
        className={cn(
          'group/topic-row flex items-center gap-1 rounded-md px-1.5 py-1',
          isSelected ? 'bg-accent text-accent-foreground' : 'hover:bg-muted/60'
        )}
      >
        <button
          type='button'
          className='flex min-w-0 flex-1 items-center gap-1.5 rounded text-start text-sm'
          onClick={() => {
            if (hasChildren) props.onToggle(topic.id)
            props.onSelect(topic.id)
          }}
          aria-expanded={hasChildren ? isExpanded : undefined}
        >
          {chevron}
          <span className='truncate'>
            {getTopicName(topic, props.displayLang) || t('Untitled')}
          </span>
        </button>
        <div className='hidden shrink-0 items-center gap-0.5 group-hover/topic-row:flex focus-within:flex'>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('Add Subtopic')}
            onClick={handleCreateChild}
          >
            <Plus />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('Edit')}
            onClick={handleEdit}
          >
            <Pencil />
          </Button>
          <Button
            variant='ghost'
            size='icon-sm'
            aria-label={t('Delete')}
            className='text-destructive'
            onClick={handleDelete}
          >
            <Trash2 />
          </Button>
        </div>
      </div>
      {hasChildren && isExpanded ? (
        <ul className='ml-4 border-l pl-1'>
          {props.node.children.map((child) => (
            <TopicTreeNodeItem
              key={child.topic.id}
              node={child}
              displayLang={props.displayLang}
              expanded={props.expanded}
              onToggle={props.onToggle}
              onSelect={props.onSelect}
              selectedTopicId={props.selectedTopicId}
            />
          ))}
        </ul>
      ) : null}
    </li>
  )
}

export function DocumentTopicTree() {
  const { t, i18n } = useTranslation()
  const {
    topics,
    topicsLoading,
    selectedTopicId,
    setSelectedTopicId,
    setOpen,
    setCurrentTopic,
    setNewTopicParentId,
  } = useDocuments()
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set())

  const displayLang = normalizeDocLanguage(
    i18n.resolvedLanguage || i18n.language
  )
  const tree = useMemo(() => buildTopicTree(topics), [topics])

  const toggleTopic = (topicId: number) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(topicId)) {
        next.delete(topicId)
      } else {
        next.add(topicId)
      }
      return next
    })
  }

  const handleCreateRootTopic = () => {
    setNewTopicParentId(0)
    setCurrentTopic(null)
    setOpen('create-topic')
  }

  let treeBody: React.ReactNode
  if (topicsLoading) {
    treeBody = (
      <div className='space-y-2 p-1'>
        <Skeleton className='h-5 w-3/4' />
        <Skeleton className='h-5 w-2/3' />
        <Skeleton className='h-5 w-1/2' />
      </div>
    )
  } else if (tree.length === 0) {
    treeBody = (
      <p className='text-muted-foreground px-1 py-2 text-sm'>
        {t('No Topics Yet')}
      </p>
    )
  } else {
    treeBody = (
      <ul className='space-y-0.5 overflow-y-auto'>
        {tree.map((node) => (
          <TopicTreeNodeItem
            key={node.topic.id}
            node={node}
            displayLang={displayLang}
            expanded={expanded}
            onToggle={toggleTopic}
            onSelect={(topicId) => setSelectedTopicId(topicId)}
            selectedTopicId={selectedTopicId}
          />
        ))}
      </ul>
    )
  }

  return (
    <div className='flex flex-col gap-2 rounded-lg border p-2'>
      <div className='flex items-center justify-between gap-2'>
        <span className='text-muted-foreground px-1 text-xs font-semibold tracking-wide uppercase'>
          {t('Topics')}
        </span>
        <Button
          variant='ghost'
          size='sm'
          className='h-7 px-2 text-xs'
          onClick={handleCreateRootTopic}
        >
          <Plus className='h-3.5 w-3.5' />
          {t('New Topic')}
        </Button>
      </div>
      {treeBody}
    </div>
  )
}
