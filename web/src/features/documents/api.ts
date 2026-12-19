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
import { api } from '@/lib/api'

import type {
  ApiResponse,
  Document,
  DocumentFormData,
  DocumentTopic,
  DocumentTopicFormData,
  DocumentView,
  GetDocumentTreeResponse,
  GetDocumentsParams,
  GetDocumentsResponse,
} from './types'

// ============================================================================
// Document Topic Management (admin)
// ============================================================================

export async function getDocumentTopics(): Promise<
  ApiResponse<DocumentTopic[]>
> {
  const res = await api.get('/api/document_topic/')
  return res.data
}

export async function createDocumentTopic(
  data: DocumentTopicFormData
): Promise<ApiResponse<DocumentTopic>> {
  const res = await api.post('/api/document_topic/', data)
  return res.data
}

export async function updateDocumentTopic(
  data: DocumentTopicFormData
): Promise<ApiResponse<DocumentTopic>> {
  const res = await api.put('/api/document_topic/', data)
  return res.data
}

export async function deleteDocumentTopic(id: number): Promise<ApiResponse> {
  const res = await api.delete(`/api/document_topic/${id}`)
  return res.data
}

// ============================================================================
// Document Management (admin)
// ============================================================================

export async function getDocuments(
  params: GetDocumentsParams = {}
): Promise<GetDocumentsResponse> {
  const queryParams = new URLSearchParams()
  queryParams.set('p', String(params.p ?? 1))
  queryParams.set('page_size', String(params.page_size ?? 10))
  if (params.keyword) queryParams.set('keyword', params.keyword)
  if (params.topic_id !== undefined) {
    queryParams.set('topic_id', String(params.topic_id))
  }
  const res = await api.get(`/api/document/?${queryParams.toString()}`)
  return res.data
}

export async function getDocument(id: number): Promise<ApiResponse<Document>> {
  const res = await api.get(`/api/document/${id}`)
  return res.data
}

export async function createDocument(
  data: DocumentFormData
): Promise<ApiResponse<Document>> {
  const res = await api.post('/api/document/', data)
  return res.data
}

export async function updateDocument(
  data: DocumentFormData
): Promise<ApiResponse<Document>> {
  const res = await api.put('/api/document/', data)
  return res.data
}

export async function deleteDocument(id: number): Promise<ApiResponse> {
  const res = await api.delete(`/api/document/${id}`)
  return res.data
}

// ============================================================================
// Public Visitor Endpoints
// ============================================================================

export async function getDocumentTree(
  lang: string
): Promise<GetDocumentTreeResponse> {
  const res = await api.get(
    `/api/document/tree?lang=${encodeURIComponent(lang)}`
  )
  return res.data
}

export async function getDocumentView(
  id: number,
  lang: string
): Promise<ApiResponse<DocumentView>> {
  const res = await api.get(
    `/api/document/view/${id}?lang=${encodeURIComponent(lang)}`
  )
  return res.data
}
