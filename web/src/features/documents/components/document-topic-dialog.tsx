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
import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useMemo, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { handleServerError } from '@/lib/handle-server-error'

import { createDocumentTopic, updateDocumentTopic } from '../api'
import {
  DOCUMENT_LANGUAGE_LABELS,
  DOCUMENT_LANGUAGES,
  SUCCESS_MESSAGES,
} from '../constants'
import {
  TOPIC_FORM_DEFAULT_VALUES,
  getTopicFormSchema,
  transformTopicFormToPayload,
  transformTopicToFormDefaults,
  type TopicFormValues,
} from '../lib/document-form'
import {
  buildTopicTree,
  collectTopicDescendantIds,
  flattenTopicTreeOptions,
  getTopicName,
  normalizeDocLanguage,
} from '../lib/document-tree'
import type { DocumentTopic } from '../types'
import { useDocuments } from './documents-provider'

type DocumentTopicDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentRow?: DocumentTopic
}

export function DocumentTopicDialog(props: DocumentTopicDialogProps) {
  const { t, i18n } = useTranslation()
  const isUpdate = !!props.currentRow
  const { topics, refetchTopics, refreshDocuments, newTopicParentId } =
    useDocuments()
  const [isSubmitting, setIsSubmitting] = useState(false)

  const displayLang = normalizeDocLanguage(
    i18n.resolvedLanguage || i18n.language
  )

  const form = useForm<TopicFormValues>({
    resolver: zodResolver(getTopicFormSchema(t)),
    defaultValues: TOPIC_FORM_DEFAULT_VALUES,
  })

  useEffect(() => {
    if (!props.open) {
      form.reset(TOPIC_FORM_DEFAULT_VALUES)
      return
    }

    if (isUpdate && props.currentRow) {
      form.reset(transformTopicToFormDefaults(props.currentRow))
    } else {
      form.reset({
        ...TOPIC_FORM_DEFAULT_VALUES,
        parent_id: String(newTopicParentId),
      })
    }
  }, [props.open, isUpdate, props.currentRow, newTopicParentId, form])

  const parentOptions = useMemo(() => {
    const excluded = isUpdate
      ? collectTopicDescendantIds(topics, props.currentRow?.id ?? 0)
      : new Set<number>()
    return flattenTopicTreeOptions(buildTopicTree(topics), (topic) =>
      getTopicName(topic, displayLang)
    ).filter((option) => !excluded.has(Number(option.value)))
  }, [topics, isUpdate, props.currentRow?.id, displayLang])

  const onSubmit = async (values: TopicFormValues) => {
    setIsSubmitting(true)
    try {
      if (isUpdate && props.currentRow) {
        const result = await updateDocumentTopic(
          transformTopicFormToPayload(values, props.currentRow.id)
        )
        if (result.success) {
          toast.success(t(SUCCESS_MESSAGES.TOPIC_UPDATED))
          props.onOpenChange(false)
          refetchTopics()
          refreshDocuments()
        } else {
          handleServerError(result)
        }
      } else {
        const result = await createDocumentTopic(
          transformTopicFormToPayload(values)
        )
        if (result.success) {
          toast.success(t(SUCCESS_MESSAGES.TOPIC_CREATED))
          props.onOpenChange(false)
          refetchTopics()
          refreshDocuments()
        } else {
          handleServerError(result)
        }
      }
    } catch (error) {
      handleServerError(error)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={isUpdate ? t('Update Topic') : t('Create Topic')}
      description={t('Fill in the topic names for each language below.')}
      contentClassName='sm:max-w-xl'
      footer={
        <>
          <Button
            variant='outline'
            onClick={() => props.onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t('Cancel')}
          </Button>
          <Button
            form='document-topic-form'
            type='submit'
            disabled={isSubmitting}
          >
            {isSubmitting ? t('Saving...') : t('Save changes')}
          </Button>
        </>
      }
    >
      <Form {...form}>
        <form
          id='document-topic-form'
          onSubmit={form.handleSubmit(onSubmit)}
          className='space-y-4'
        >
          <FormField
            control={form.control}
            name='parent_id'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Parent Topic')}</FormLabel>
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  items={[
                    { value: '0', label: t('Root Topic') },
                    ...parentOptions,
                  ]}
                >
                  <FormControl>
                    <SelectTrigger className='w-full'>
                      <SelectValue />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value='0'>{t('Root Topic')}</SelectItem>
                    {parentOptions.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        <span style={{ paddingInlineStart: option.depth * 12 }}>
                          {option.label.trim() || t('Untitled')}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
          <div className='grid gap-4 sm:grid-cols-2'>
            {DOCUMENT_LANGUAGES.map((lang) => (
              <FormField
                key={lang}
                control={form.control}
                name={`names.${lang}`}
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{DOCUMENT_LANGUAGE_LABELS[lang]}</FormLabel>
                    <FormControl>
                      <Input {...field} placeholder={t('Enter topic name')} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ))}
          </div>
          <FormField
            control={form.control}
            name='sort'
            render={({ field }) => (
              <FormItem>
                <FormLabel>{t('Sort')}</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    type='number'
                    min='0'
                    step='1'
                    onChange={(event) =>
                      field.onChange(
                        Number.parseInt(event.target.value, 10) || 0
                      )
                    }
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </form>
      </Form>
    </Dialog>
  )
}
