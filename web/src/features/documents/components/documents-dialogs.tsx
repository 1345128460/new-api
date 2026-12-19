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
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ConfirmDialog } from '@/components/confirm-dialog'
import { handleServerError } from '@/lib/handle-server-error'

import { deleteDocument, deleteDocumentTopic } from '../api'
import { SUCCESS_MESSAGES } from '../constants'
import { DocumentMutateDrawer } from './document-mutate-drawer'
import { DocumentTopicDialog } from './document-topic-dialog'
import { useDocuments } from './documents-provider'

export function DocumentsDialogs() {
  const { t } = useTranslation()
  const {
    open,
    setOpen,
    currentDocument,
    currentTopic,
    refreshDocuments,
    refetchTopics,
  } = useDocuments()
  const [isDeletingDocument, setIsDeletingDocument] = useState(false)
  const [isDeletingTopic, setIsDeletingTopic] = useState(false)

  const handleDeleteDocument = async () => {
    if (!currentDocument) return
    setIsDeletingDocument(true)
    try {
      const result = await deleteDocument(currentDocument.id)
      if (result.success) {
        toast.success(t(SUCCESS_MESSAGES.DOCUMENT_DELETED))
        setOpen(null)
        refreshDocuments()
        refetchTopics()
      } else {
        handleServerError(result)
      }
    } catch (error) {
      handleServerError(error)
    } finally {
      setIsDeletingDocument(false)
    }
  }

  const handleDeleteTopic = async () => {
    if (!currentTopic) return
    setIsDeletingTopic(true)
    try {
      const result = await deleteDocumentTopic(currentTopic.id)
      if (result.success) {
        toast.success(t(SUCCESS_MESSAGES.TOPIC_DELETED))
        setOpen(null)
        refreshDocuments()
        refetchTopics()
      } else {
        handleServerError(result)
      }
    } catch (error) {
      handleServerError(error)
    } finally {
      setIsDeletingTopic(false)
    }
  }

  const isUpdateDocument = open === 'update-document'
  const isUpdateTopic = open === 'update-topic'

  return (
    <>
      <DocumentMutateDrawer
        open={open === 'create-document' || isUpdateDocument}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        currentRow={
          isUpdateDocument ? (currentDocument ?? undefined) : undefined
        }
      />
      <DocumentTopicDialog
        open={open === 'create-topic' || isUpdateTopic}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        currentRow={isUpdateTopic ? (currentTopic ?? undefined) : undefined}
      />
      <ConfirmDialog
        destructive
        open={open === 'delete-document'}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        handleConfirm={handleDeleteDocument}
        isLoading={isDeletingDocument}
        className='max-w-md'
        title={t('Delete Document')}
        desc={t(
          'This will permanently delete the document "{{name}}". This action cannot be undone.',
          {
            name:
              currentDocument?.translations?.find(
                (entry) => entry.lang === 'en'
              )?.title ?? '',
          }
        )}
        confirmText={t('Delete')}
      />
      <ConfirmDialog
        destructive
        open={open === 'delete-topic'}
        onOpenChange={(isOpen) => !isOpen && setOpen(null)}
        handleConfirm={handleDeleteTopic}
        isLoading={isDeletingTopic}
        className='max-w-md'
        title={t('Delete Topic')}
        desc={t(
          'This will permanently delete the topic "{{name}}". This action cannot be undone.',
          {
            name:
              currentTopic?.translations?.find((entry) => entry.lang === 'en')
                ?.name ?? '',
          }
        )}
        confirmText={t('Delete')}
      />
    </>
  )
}
