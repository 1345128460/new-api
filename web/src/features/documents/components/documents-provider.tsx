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
import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'

import useDialogState from '@/hooks/use-dialog'
import { createServerError } from '@/lib/server-error-message'

import { getDocumentTopics } from '../api'
import { ERROR_MESSAGES } from '../constants'
import type { Document, DocumentTopic, DocumentsDialogType } from '../types'

type DocumentsContextType = {
  open: DocumentsDialogType | null
  setOpen: (str: DocumentsDialogType | null) => void
  currentDocument: Document | null
  setCurrentDocument: React.Dispatch<React.SetStateAction<Document | null>>
  currentTopic: DocumentTopic | null
  setCurrentTopic: React.Dispatch<React.SetStateAction<DocumentTopic | null>>
  /** Parent topic id preselected when creating a child topic from the tree. */
  newTopicParentId: number
  setNewTopicParentId: React.Dispatch<React.SetStateAction<number>>
  selectedTopicId: number | null
  setSelectedTopicId: React.Dispatch<React.SetStateAction<number | null>>
  topics: DocumentTopic[]
  topicsLoading: boolean
  refetchTopics: () => void
  refreshDocuments: () => void
  documentsRefreshTrigger: number
}

const DocumentsContext = React.createContext<DocumentsContextType | null>(null)

export function DocumentsProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useDialogState<DocumentsDialogType>(null)
  const [currentDocument, setCurrentDocument] = useState<Document | null>(null)
  const [currentTopic, setCurrentTopic] = useState<DocumentTopic | null>(null)
  const [newTopicParentId, setNewTopicParentId] = useState(0)
  const [selectedTopicId, setSelectedTopicId] = useState<number | null>(null)
  const [documentsRefreshTrigger, setDocumentsRefreshTrigger] = useState(0)
  const { t } = useTranslation()

  const {
    data: topicsResult,
    isLoading: topicsLoading,
    refetch: refetchTopicsQuery,
  } = useQuery({
    queryKey: ['document-topics'],
    queryFn: async () => {
      const result = await getDocumentTopics()
      if (!result.success) {
        throw createServerError(result, t(ERROR_MESSAGES.LOAD_TOPICS_FAILED))
      }
      return result.data ?? []
    },
    staleTime: 30_000,
  })

  const topics = topicsResult ?? []

  const refetchTopics = () => void refetchTopicsQuery()
  const refreshDocuments = () => setDocumentsRefreshTrigger((prev) => prev + 1)

  return (
    <DocumentsContext
      value={{
        open,
        setOpen,
        currentDocument,
        setCurrentDocument,
        currentTopic,
        setCurrentTopic,
        newTopicParentId,
        setNewTopicParentId,
        selectedTopicId,
        setSelectedTopicId,
        topics,
        topicsLoading,
        refetchTopics,
        refreshDocuments,
        documentsRefreshTrigger,
      }}
    >
      {children}
    </DocumentsContext>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export const useDocuments = () => {
  const documentsContext = React.useContext(DocumentsContext)

  if (!documentsContext) {
    throw new Error('useDocuments has to be used within <DocumentsProvider>')
  }

  return documentsContext
}
