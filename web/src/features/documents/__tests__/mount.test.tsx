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
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { Documents } from '../index'

// The page resolves its route search through the file route API; the router
// itself is irrelevant for the mount contract under test.
vi.mock('@tanstack/react-router', () => ({
  getRouteApi: () => ({
    useSearch: () => ({}),
    useNavigate: () => () => {},
  }),
}))

const emptyPage = { page: 1, page_size: 20, total: 0, items: [] }

vi.mock('../api', () => ({
  getDocumentTopics: vi.fn(async () => ({
    success: true,
    message: '',
    data: [],
  })),
  getDocuments: vi.fn(async () => ({
    success: true,
    message: '',
    data: emptyPage,
  })),
  getDocument: vi.fn(async () => ({ success: true, message: '', data: null })),
  createDocument: vi.fn(),
  updateDocument: vi.fn(),
  deleteDocument: vi.fn(),
  createDocumentTopic: vi.fn(),
  updateDocumentTopic: vi.fn(),
  deleteDocumentTopic: vi.fn(),
  getDocumentTree: vi.fn(),
  getDocumentView: vi.fn(),
}))

function renderDocumentsPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={client}>
      <Documents />
    </QueryClientProvider>
  )
}

// 回归保护：文档管理页必须在首帧渲染中存活（含默认 DataTableToolbar）。
// 曾因 useDataTable 未传 columnFilters 时 state 被写成 undefined，
// DataTableToolbar 读取 getState().columnFilters.length 在挂载即崩溃，
// 且崩溃发生在任何数据请求发出之前。
describe('Documents page mount', () => {
  it('renders the empty state when the database has no topics or documents', async () => {
    renderDocumentsPage()
    expect(await screen.findByText('No Topics Yet')).toBeVisible()
    expect(await screen.findByText('No Documents Found')).toBeVisible()
  })

  it('renders topics and documents shaped like real backend payloads', async () => {
    const api = await import('../api')
    vi.mocked(api.getDocumentTopics).mockResolvedValue({
      success: true,
      message: '',
      data: [
        {
          id: 1,
          parent_id: 0,
          sort: 0,
          translations: [{ lang: 'en', name: 'Getting Started' }],
        },
      ],
    })
    vi.mocked(api.getDocuments).mockResolvedValue({
      success: true,
      message: '',
      data: {
        page: 1,
        page_size: 20,
        total: 1,
        items: [
          {
            id: 7,
            topic_id: 1,
            visibility: 1,
            is_published: true,
            sort: 0,
            created_time: 1,
            updated_time: 1,
            translations: [{ lang: 'en', title: 'Install', content: '# Install' }],
          },
        ],
      },
    })
    renderDocumentsPage()
    // The topic name renders in both the tree and the table's topic column.
    const topicCells = await screen.findAllByText('Getting Started')
    expect(topicCells.length).toBeGreaterThan(0)
    const titleCells = await screen.findAllByText('Install')
    expect(titleCells.length).toBeGreaterThan(0)
  })
})
