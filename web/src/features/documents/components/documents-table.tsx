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
import { getRouteApi } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import { DataTablePage, useDataTable } from '@/components/data-table'
import { useMediaQuery } from '@/hooks'
import { useTableUrlState } from '@/hooks/use-table-url-state'
import { createServerError } from '@/lib/server-error-message'

import { getDocuments } from '../api'
import { ERROR_MESSAGES } from '../constants'
import type { Document } from '../types'
import { useDocumentsColumns } from './documents-columns'
import { useDocuments } from './documents-provider'

const route = getRouteApi('/_authenticated/documents/')

export function DocumentsTable() {
  const { t } = useTranslation()
  const columns = useDocumentsColumns()
  const { selectedTopicId, documentsRefreshTrigger, topicsLoading } =
    useDocuments()
  const isMobile = useMediaQuery('(max-width: 640px)')

  const {
    globalFilter,
    onGlobalFilterChange,
    pagination,
    onPaginationChange,
    ensurePageInRange,
  } = useTableUrlState({
    search: route.useSearch(),
    navigate: route.useNavigate(),
    pagination: { defaultPage: 1, defaultPageSize: isMobile ? 10 : 20 },
    globalFilter: { enabled: true, key: 'keyword' },
  })

  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      'documents',
      pagination.pageIndex + 1,
      pagination.pageSize,
      globalFilter,
      selectedTopicId,
      documentsRefreshTrigger,
    ],
    queryFn: async () => {
      const result = await getDocuments({
        p: pagination.pageIndex + 1,
        page_size: pagination.pageSize,
        keyword: globalFilter,
        topic_id: selectedTopicId ?? undefined,
      })

      if (!result.success) {
        throw createServerError(result, t(ERROR_MESSAGES.LOAD_DOCUMENTS_FAILED))
      }

      return {
        items: result.data?.items || [],
        total: result.data?.total || 0,
      }
    },
    placeholderData: (previousData) => previousData,
  })

  const documents = (data?.items || []) as Document[]

  const { table } = useDataTable({
    data: documents,
    columns,
    getRowId: (row) => String(row.id),
    globalFilter,
    pagination,
    onPaginationChange,
    onGlobalFilterChange,
    manualPagination: true,
    manualFiltering: true,
    totalCount: data?.total || 0,
    ensurePageInRange,
  })

  return (
    <DataTablePage
      table={table}
      columns={columns}
      isLoading={isLoading || topicsLoading}
      isFetching={isFetching}
      emptyTitle={t('No Documents Found')}
      emptyDescription={t(
        'No documents available. Create your first document to get started.'
      )}
      skeletonKeyPrefix='documents-skeleton'
      applyHeaderSize
      toolbarProps={{
        searchPlaceholder: t('Filter by title or ID...'),
        searchDebounceMs: 500,
      }}
    />
  )
}
