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
import type { ColumnDef } from '@tanstack/react-table'
import { Pencil, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { StatusBadge } from '@/components/status-badge'
import { Button } from '@/components/ui/button'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip'
import { formatTimestampToDate } from '@/lib/format'

import { DOCUMENT_PUBLISH_STATES, DOCUMENT_VISIBILITIES } from '../constants'
import {
  getDocumentTitle,
  getTopicName,
  normalizeDocLanguage,
} from '../lib/document-tree'
import type { Document } from '../types'
import { useDocuments } from './documents-provider'

export function useDocumentsColumns(): ColumnDef<Document>[] {
  const { t, i18n } = useTranslation()
  const { topics, setOpen, setCurrentDocument } = useDocuments()
  const displayLang = normalizeDocLanguage(
    i18n.resolvedLanguage || i18n.language
  )
  const topicNameById = new Map(
    topics.map((topic) => [topic.id, getTopicName(topic, displayLang)])
  )

  return [
    {
      accessorKey: 'id',
      header: t('ID'),
      meta: { mobileHidden: true },
      cell: ({ row }) => (
        <span className='text-muted-foreground font-mono text-sm'>
          {row.getValue('id')}
        </span>
      ),
      size: 80,
    },
    {
      id: 'title',
      accessorFn: (row) => getDocumentTitle(row, 'en'),
      header: t('Title (English)'),
      meta: { mobileTitle: true },
      cell: ({ row }) => (
        <span className='font-medium'>
          {getDocumentTitle(row.original, 'en')}
        </span>
      ),
      size: 240,
    },
    {
      id: 'topic',
      accessorFn: (row) => topicNameById.get(row.topic_id) ?? '',
      header: t('Topic'),
      cell: ({ row }) => (
        <span className='text-muted-foreground text-sm'>
          {topicNameById.get(row.original.topic_id) ?? '-'}
        </span>
      ),
      size: 160,
    },
    {
      accessorKey: 'visibility',
      header: t('Visibility'),
      meta: { mobileBadge: true },
      cell: ({ row }) => {
        const config =
          DOCUMENT_VISIBILITIES[row.getValue('visibility') as number]
        if (!config) return null
        return (
          <StatusBadge
            label={t(config.labelKey)}
            variant={config.variant}
            copyable={false}
            className='-ml-1.5'
          />
        )
      },
      size: 130,
    },
    {
      accessorKey: 'is_published',
      header: t('Publish Status'),
      cell: ({ row }) => {
        const config = row.original.is_published
          ? DOCUMENT_PUBLISH_STATES.published
          : DOCUMENT_PUBLISH_STATES.draft
        return (
          <StatusBadge
            label={t(config.labelKey)}
            variant={config.variant}
            copyable={false}
            className='-ml-1.5'
          />
        )
      },
      size: 110,
    },
    {
      accessorKey: 'sort',
      header: t('Sort'),
      meta: { mobileHidden: true },
      cell: ({ row }) => (
        <span className='font-mono text-sm'>{row.getValue('sort')}</span>
      ),
      size: 80,
    },
    {
      accessorKey: 'updated_time',
      header: t('Updated'),
      meta: { mobileHidden: true },
      cell: ({ row }) => (
        <div className='min-w-[160px] font-mono text-sm'>
          {formatTimestampToDate(row.getValue('updated_time'))}
        </div>
      ),
      size: 180,
    },
    {
      id: 'actions',
      header: () => t('Actions'),
      cell: ({ row }) => {
        const document = row.original
        return (
          <div className='-ml-1.5 flex items-center gap-1'>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={t('Edit')}
                    onClick={() => {
                      setCurrentDocument(document)
                      setOpen('update-document')
                    }}
                  />
                }
              >
                <Pencil />
              </TooltipTrigger>
              <TooltipContent>{t('Edit')}</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    variant='ghost'
                    size='icon-sm'
                    aria-label={t('Delete')}
                    className='text-destructive'
                    onClick={() => {
                      setCurrentDocument(document)
                      setOpen('delete-document')
                    }}
                  />
                }
              >
                <Trash2 />
              </TooltipTrigger>
              <TooltipContent>{t('Delete')}</TooltipContent>
            </Tooltip>
          </div>
        )
      },
      meta: { pinned: 'right' as const },
    },
  ]
}
