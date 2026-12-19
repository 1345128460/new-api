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
import { Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { Button } from '@/components/ui/button'

import { DocumentTopicTree } from './components/document-topic-tree'
import { DocumentsDialogs } from './components/documents-dialogs'
import {
  DocumentsProvider,
  useDocuments,
} from './components/documents-provider'
import { DocumentsTable } from './components/documents-table'

function DocumentsPrimaryButtons() {
  const { t } = useTranslation()
  const { setOpen, setCurrentDocument } = useDocuments()

  return (
    <Button
      size='sm'
      onClick={() => {
        setCurrentDocument(null)
        setOpen('create-document')
      }}
    >
      <Plus className='h-4 w-4' />
      {t('New Document')}
    </Button>
  )
}

function DocumentsPageContent() {
  const { t } = useTranslation()

  return (
    <SectionPageLayout fixedContent>
      <SectionPageLayout.Title>{t('Documents')}</SectionPageLayout.Title>
      <SectionPageLayout.Actions>
        <DocumentsPrimaryButtons />
      </SectionPageLayout.Actions>
      <SectionPageLayout.Content>
        <div className='flex h-full min-h-0 flex-col gap-3 overflow-y-auto lg:flex-row lg:overflow-hidden'>
          <aside className='w-full shrink-0 lg:w-64 lg:overflow-y-auto'>
            <DocumentTopicTree />
          </aside>
          <div className='min-h-0 min-w-0 flex-1'>
            <DocumentsTable />
          </div>
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}

export function Documents() {
  return (
    <DocumentsProvider>
      <DocumentsPageContent />
      <DocumentsDialogs />
    </DocumentsProvider>
  )
}
