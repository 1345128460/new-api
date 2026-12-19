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
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { EmptyState } from '@/components/empty-state'
import { PublicLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { RichContent } from '@/components/rich-content'
import { getDocumentTree, getDocumentView } from '@/features/documents/api'
import { normalizeDocLanguage } from '@/features/documents/lib/document-tree'
import type {
  PublicDocumentSummary,
  PublicTopic,
} from '@/features/documents/types'
import { formatTimestampToDate } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'

import { DocumentationTree } from './components/documentation-tree'

function DocumentationContent(props: {
  lang: string
  selectedDocId: number | null
}) {
  const { t } = useTranslation()
  const viewQuery = useQuery({
    queryKey: ['documentation-view', props.selectedDocId, props.lang],
    enabled: props.selectedDocId !== null,
    meta: { errorToast: false },
    queryFn: async () =>
      requireServerSuccess(
        await getDocumentView(props.selectedDocId as number, props.lang)
      ),
  })

  if (props.selectedDocId === null) {
    return (
      <EmptyState
        className='min-w-0 flex-1'
        title={t('No documents yet')}
        description={t('Select a document from the tree to read it.')}
      />
    )
  }

  if (viewQuery.isPending) {
    return <LoadingState className='min-h-[300px] min-w-0 flex-1' />
  }

  if (viewQuery.isError || !viewQuery.data?.data) {
    return (
      <EmptyState
        className='min-w-0 flex-1'
        title={t('Document not found or not visible')}
        description={t('Select another document from the tree.')}
      />
    )
  }

  const view = viewQuery.data.data

  return (
    <article className='min-w-0 flex-1 rounded-lg border p-5'>
      <h1 className='mb-1 text-2xl font-bold'>{view.title}</h1>
      <p className='text-muted-foreground mb-6 text-sm'>
        {t('Last Updated')}: {formatTimestampToDate(view.updated_time)}
      </p>
      {view.content.trim() ? (
        <RichContent
          mode='markdown'
          content={view.content}
          className='prose-neutral dark:prose-invert max-w-none'
        />
      ) : (
        <EmptyState title={t('No content')} />
      )}
    </article>
  )
}

export function Documentation() {
  const { t, i18n } = useTranslation()
  const [selectedDocId, setSelectedDocId] = useState<number | null>(null)
  const lang = normalizeDocLanguage(i18n.resolvedLanguage || i18n.language)

  const treeQuery = useQuery({
    queryKey: ['documentation-tree', lang],
    queryFn: async () => requireServerSuccess(await getDocumentTree(lang)),
  })

  const tree = treeQuery.data?.data

  // Auto-select the first document once the tree loads.
  useEffect(() => {
    const firstDocument = tree?.documents?.[0]
    if (tree && selectedDocId === null && firstDocument) {
      setSelectedDocId(firstDocument.id)
    }
  }, [tree, selectedDocId])

  const topics = (tree?.topics ?? []) as PublicTopic[]
  const documents = (tree?.documents ?? []) as PublicDocumentSummary[]

  let pageBody: ReactNode
  if (treeQuery.isPending) {
    pageBody = <LoadingState className='min-h-[300px]' />
  } else if (treeQuery.isError) {
    pageBody = (
      <EmptyState
        title={t('Documentation is not available yet')}
        description={t('Please try again later.')}
      />
    )
  } else if (documents.length === 0) {
    pageBody = <EmptyState title={t('No documents yet')} />
  } else {
    pageBody = (
      <div className='flex flex-col gap-4 lg:flex-row lg:items-start'>
        <DocumentationTree
          topics={topics}
          documents={documents}
          selectedDocId={selectedDocId}
          onSelectDocument={setSelectedDocId}
        />
        <DocumentationContent lang={lang} selectedDocId={selectedDocId} />
      </div>
    )
  }

  return (
    <PublicLayout>
      <div className='mx-auto w-full max-w-6xl'>
        <h2 className='mb-4 text-xl font-bold'>{t('Documentation')}</h2>
        {pageBody}
      </div>
    </PublicLayout>
  )
}
