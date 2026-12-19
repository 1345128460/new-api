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
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import {
  SideDrawerSection,
  sideDrawerContentClassName,
  sideDrawerFooterClassName,
  sideDrawerFormClassName,
  sideDrawerHeaderClassName,
} from '@/components/drawer-layout'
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
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { handleServerError } from '@/lib/handle-server-error'

import { createDocument, updateDocument } from '../api'
import {
  DOCUMENT_LANGUAGE_LABELS,
  DOCUMENT_LANGUAGES,
  SUCCESS_MESSAGES,
  getDocumentVisibilityOptions,
} from '../constants'
import {
  DOCUMENT_FORM_DEFAULT_VALUES,
  getDocumentFormSchema,
  transformDocumentFormToPayload,
  transformDocumentToFormDefaults,
  type DocumentFormValues,
} from '../lib/document-form'
import {
  buildTopicTree,
  flattenTopicTreeOptions,
  normalizeDocLanguage,
} from '../lib/document-tree'
import type { Document } from '../types'
import { useDocuments } from './documents-provider'
import { MarkdownEditor } from './markdown-editor'

type DocumentMutateDrawerProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentRow?: Document
}

export function DocumentMutateDrawer(props: DocumentMutateDrawerProps) {
  const { t, i18n } = useTranslation()
  const isUpdate = !!props.currentRow
  const { topics, refetchTopics, refreshDocuments } = useDocuments()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [activeLang, setActiveLang] = useState('en')

  const displayLang = normalizeDocLanguage(
    i18n.resolvedLanguage || i18n.language
  )

  const form = useForm<DocumentFormValues>({
    resolver: zodResolver(getDocumentFormSchema(t)),
    defaultValues: DOCUMENT_FORM_DEFAULT_VALUES,
  })

  useEffect(() => {
    if (!props.open) {
      form.reset(DOCUMENT_FORM_DEFAULT_VALUES)
      setActiveLang('en')
      return
    }

    if (isUpdate && props.currentRow) {
      form.reset(transformDocumentToFormDefaults(props.currentRow))
      setActiveLang('en')
    } else {
      form.reset(DOCUMENT_FORM_DEFAULT_VALUES)
      setActiveLang('en')
    }
  }, [props.open, isUpdate, props.currentRow, form])

  const topicOptions = flattenTopicTreeOptions(
    buildTopicTree(topics),
    (topic) =>
      topic.translations?.find((entry) => entry.lang === displayLang)?.name ??
      topic.translations?.find((entry) => entry.lang === 'en')?.name ??
      ''
  )
  const visibilityOptions = getDocumentVisibilityOptions(t)

  const onSubmit = async (values: DocumentFormValues) => {
    setIsSubmitting(true)
    try {
      if (isUpdate && props.currentRow) {
        const result = await updateDocument(
          transformDocumentFormToPayload(values, props.currentRow.id)
        )
        if (result.success) {
          toast.success(t(SUCCESS_MESSAGES.DOCUMENT_UPDATED))
          props.onOpenChange(false)
          refreshDocuments()
          refetchTopics()
        } else {
          handleServerError(result)
        }
      } else {
        const result = await createDocument(
          transformDocumentFormToPayload(values)
        )
        if (result.success) {
          toast.success(t(SUCCESS_MESSAGES.DOCUMENT_CREATED))
          props.onOpenChange(false)
          refreshDocuments()
          refetchTopics()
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
    <Sheet open={props.open} onOpenChange={props.onOpenChange}>
      <SheetContent className={sideDrawerContentClassName('sm:max-w-[720px]')}>
        <SheetHeader className={sideDrawerHeaderClassName()}>
          <SheetTitle>
            {isUpdate ? t('Update Document') : t('Create Document')}
          </SheetTitle>
          <SheetDescription>
            {t('Fill in the document details below.')}
          </SheetDescription>
        </SheetHeader>
        <Form {...form}>
          <form
            id='document-form'
            onSubmit={form.handleSubmit(onSubmit)}
            className={sideDrawerFormClassName()}
          >
            <fieldset disabled={isSubmitting} className='contents'>
              <SideDrawerSection>
                <div className='grid gap-4 sm:grid-cols-2'>
                  <FormField
                    control={form.control}
                    name='topic_id'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Topic')}</FormLabel>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                          items={topicOptions}
                        >
                          <FormControl>
                            <SelectTrigger className='w-full'>
                              <SelectValue
                                placeholder={t('Please select a topic')}
                              />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {topicOptions.map((option) => (
                              <SelectItem
                                key={option.value}
                                value={option.value}
                              >
                                <span
                                  style={{
                                    paddingInlineStart: option.depth * 12,
                                  }}
                                >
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
                  <FormField
                    control={form.control}
                    name='visibility'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Visibility')}</FormLabel>
                        <Select
                          value={field.value}
                          onValueChange={field.onChange}
                          items={visibilityOptions}
                        >
                          <FormControl>
                            <SelectTrigger className='w-full'>
                              <SelectValue />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {visibilityOptions.map((option) => (
                              <SelectItem
                                key={option.value}
                                value={option.value}
                              >
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <div className='grid gap-4 sm:grid-cols-2'>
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
                  <FormField
                    control={form.control}
                    name='is_published'
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>{t('Publish')}</FormLabel>
                        <div className='flex h-9 items-center'>
                          <Switch
                            checked={field.value}
                            onCheckedChange={field.onChange}
                            aria-label={t('Publish')}
                          />
                          <span className='text-muted-foreground ml-2 text-sm'>
                            {field.value ? t('Published') : t('Draft')}
                          </span>
                        </div>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                <Tabs value={activeLang} onValueChange={setActiveLang}>
                  <TabsList variant='line' className='w-full justify-start'>
                    {DOCUMENT_LANGUAGES.map((lang) => (
                      <TabsTrigger key={lang} value={lang}>
                        {DOCUMENT_LANGUAGE_LABELS[lang]}
                      </TabsTrigger>
                    ))}
                  </TabsList>
                  {DOCUMENT_LANGUAGES.map((lang) => (
                    <TabsContent
                      key={lang}
                      value={lang}
                      className='mt-2 space-y-4'
                    >
                      <FormField
                        control={form.control}
                        name={`titles.${lang}`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {t('Title')} ({DOCUMENT_LANGUAGE_LABELS[lang]})
                            </FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                placeholder={t('Enter a title')}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name={`contents.${lang}`}
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>
                              {t('Content')} ({DOCUMENT_LANGUAGE_LABELS[lang]})
                            </FormLabel>
                            <FormControl>
                              <MarkdownEditor
                                value={field.value ?? ''}
                                onChange={field.onChange}
                                onBlur={field.onBlur}
                                heightClassName='h-72 min-h-72'
                                ariaLabel={t('Content')}
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </TabsContent>
                  ))}
                </Tabs>
              </SideDrawerSection>
            </fieldset>
          </form>
        </Form>
        <SheetFooter className={sideDrawerFooterClassName()}>
          <SheetClose render={<Button variant='outline' />}>
            {t('Close')}
          </SheetClose>
          <Button form='document-form' type='submit' disabled={isSubmitting}>
            {isSubmitting ? t('Saving...') : t('Save changes')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
