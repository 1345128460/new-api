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
import { Eye, Pencil } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Yace, type Plugin } from 'yace'
import { markdown } from 'yace/highlighters/markdown'
import { history, tab } from 'yace/plugins'

import { RichContent } from '@/components/rich-content'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export type MarkdownEditorProps = {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  disabled?: boolean
  heightClassName?: string
  placeholder?: string
  ariaLabel?: string
  className?: string
}

type MarkdownEditorMode = 'edit' | 'preview'

export function MarkdownEditor(props: MarkdownEditorProps) {
  const { t } = useTranslation()
  const [mode, setMode] = useState<MarkdownEditorMode>('edit')
  const mountRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<Yace | null>(null)
  const latestValueRef = useRef(props.value)
  const latestOnChangeRef = useRef(props.onChange)
  const latestOnBlurRef = useRef(props.onBlur)
  const editorPlugins = useMemo<Plugin[]>(() => [history(), tab('  ')], [])

  latestValueRef.current = props.value
  latestOnChangeRef.current = props.onChange
  latestOnBlurRef.current = props.onBlur

  useEffect(() => {
    const mountNode = mountRef.current
    if (!mountNode) {
      return
    }

    const editor = new Yace(mountNode, {
      value: latestValueRef.current,
      lineNumbers: true,
      highlighters: [markdown()],
      plugins: editorPlugins,
      styles: {
        color: 'inherit',
        fontSize: '0.75rem',
        lineHeight: '1.25rem',
        minHeight: '100%',
        overflow: 'hidden',
        padding: '0.5rem 0.75rem 0.5rem 0.5rem',
      },
    })
    editorRef.current = editor

    const handleUpdate = (nextValue: string) => {
      if (nextValue !== latestValueRef.current) {
        latestOnChangeRef.current(nextValue)
      }
    }
    const handleBlur = () => latestOnBlurRef.current?.()

    editor.onUpdate(handleUpdate)
    editor.textarea.addEventListener('blur', handleBlur)
    editor.textarea.classList.add('json-code-editor-textarea')
    editor.pre.classList.add('json-code-editor-highlight')
    editor.pre.setAttribute('aria-hidden', 'true')

    return () => {
      editor.textarea.removeEventListener('blur', handleBlur)
      editor.destroy()
      editorRef.current = null
    }
  }, [editorPlugins])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor || editor.value === props.value) {
      return
    }

    editor.update({ value: props.value })
  }, [props.value])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) {
      return
    }

    editor.textarea.disabled = Boolean(props.disabled)
    editor.textarea.placeholder = props.placeholder ?? ''
    if (props.ariaLabel) {
      editor.textarea.setAttribute('aria-label', props.ariaLabel)
    } else {
      editor.textarea.removeAttribute('aria-label')
    }
  }, [props.ariaLabel, props.disabled, props.placeholder])

  const heightClassName = props.heightClassName ?? 'h-56 min-h-56'

  return (
    <div
      className={cn(
        'border-input bg-background focus-within:border-ring focus-within:ring-ring/50 overflow-hidden rounded-lg border transition-colors focus-within:ring-3',
        props.className
      )}
    >
      <div className='bg-muted/30 flex h-8 items-center justify-between border-b px-2'>
        <span className='text-muted-foreground text-xs font-medium'>
          Markdown
        </span>
        <div className='flex items-center gap-1'>
          <Button
            type='button'
            variant={mode === 'edit' ? 'secondary' : 'ghost'}
            size='sm'
            className='h-6 px-2 text-xs'
            onClick={() => setMode('edit')}
            aria-pressed={mode === 'edit'}
          >
            <Pencil className='mr-1 h-3.5 w-3.5' aria-hidden='true' />
            {t('Edit')}
          </Button>
          <Button
            type='button'
            variant={mode === 'preview' ? 'secondary' : 'ghost'}
            size='sm'
            className='h-6 px-2 text-xs'
            onClick={() => setMode('preview')}
            aria-pressed={mode === 'preview'}
          >
            <Eye className='mr-1 h-3.5 w-3.5' aria-hidden='true' />
            {t('Preview')}
          </Button>
        </div>
      </div>
      {mode === 'edit' ? (
        <div
          className={cn(
            'bg-background relative overflow-hidden pl-2',
            'has-[textarea:disabled]:bg-input/30 has-[textarea:disabled]:opacity-70',
            heightClassName
          )}
        >
          <div
            ref={mountRef}
            className='json-code-editor-yace text-foreground h-full font-mono text-xs leading-5'
          />
        </div>
      ) : (
        <div className={cn('overflow-y-auto p-3', heightClassName)}>
          {props.value.trim() ? (
            <RichContent
              mode='markdown'
              content={props.value}
              className='prose-neutral dark:prose-invert max-w-none'
            />
          ) : (
            <p className='text-muted-foreground text-sm'>
              {t('Nothing to preview')}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
