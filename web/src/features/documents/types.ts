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
// ============================================================================
// Document Topic & Document Types
// ============================================================================

export interface TopicTranslation {
  lang: string
  name: string
}

export interface DocumentTopic {
  id: number
  parent_id: number
  sort: number
  translations: TopicTranslation[]
}

export interface DocumentTranslation {
  lang: string
  title: string
  content: string
}

export interface Document {
  id: number
  topic_id: number
  visibility: number // 1: public, 2: logged-in users, 3: admins
  is_published: boolean
  sort: number
  created_time: number
  updated_time: number
  translations: DocumentTranslation[]
}

// ============================================================================
// API Request/Response Types
// ============================================================================

export interface ApiResponse<T = unknown> {
  success: boolean
  message?: string
  data?: T
}

export interface GetDocumentsParams {
  p?: number
  page_size?: number
  keyword?: string
  topic_id?: number
}

export interface GetDocumentsResponse {
  success: boolean
  message?: string
  data?: {
    page: number
    page_size: number
    total: number
    items: Document[]
  }
}

export interface DocumentTopicFormData {
  id?: number
  parent_id: number
  sort: number
  translations: TopicTranslation[]
}

export interface DocumentFormData {
  id?: number
  topic_id: number
  visibility: number
  is_published: boolean
  sort: number
  translations: DocumentTranslation[]
}

// ============================================================================
// Public (visitor-facing) Types
// ============================================================================

export interface PublicTopic {
  id: number
  parent_id: number
  sort: number
  name: string
}

export interface PublicDocumentSummary {
  id: number
  topic_id: number
  sort: number
  title: string
}

export interface GetDocumentTreeResponse {
  success: boolean
  message?: string
  data?: {
    lang: string
    topics: PublicTopic[]
    documents: PublicDocumentSummary[]
  }
}

export interface DocumentView {
  id: number
  topic_id: number
  title: string
  content: string
  updated_time: number
}

export interface GetDocumentViewResponse {
  success: boolean
  message?: string
  data?: DocumentView
}

// ============================================================================
// Dialog Types
// ============================================================================

export type DocumentsDialogType =
  | 'create-document'
  | 'update-document'
  | 'delete-document'
  | 'create-topic'
  | 'update-topic'
  | 'delete-topic'
