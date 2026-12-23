import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { markdown } from '@codemirror/lang-markdown'
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language'
import { EditorSelection, EditorState, RangeSetBuilder } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
  WidgetType,
  keymap,
  highlightActiveLine,
  drawSelection,
} from '@codemirror/view'
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react'
import { attachmentNameFromSrc, isAttachmentMarkdownPath } from '../lib/attachments'
import { isInsideRanges, markdownCodeRanges } from '../lib/markdown'

export interface EditorHandle {
  getSelection: () => { from: number; to: number; text: string }
  replaceRange: (from: number, to: number, text: string) => void
  insertAtCursor: (text: string) => void
  focus: () => void
  coordsAtSelection: () => { left: number; top: number } | null
}

interface EditorProps {
  value: string
  pageId: string
  onChange: (value: string) => void
  onWikiClick: (title: string) => void
  onContextMenu: (event: MouseEvent) => void
  onSelectionChange: (hasSelection: boolean) => void
  resolveAttachment: (src: string) => string
  onDropFiles: (files: File[]) => void
}

class ImageWidget extends WidgetType {
  src: string
  alt: string
  constructor(src: string, alt: string) {
    super()
    this.src = src
    this.alt = alt
  }

  eq(other: ImageWidget): boolean {
    return other.src === this.src && other.alt === this.alt
  }

  toDOM(): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'cm-inline-image'
    const img = document.createElement('img')
    img.src = this.src
    img.alt = this.alt
    wrap.appendChild(img)
    return wrap
  }
}

function wikiDecorations(view: EditorView, resolveAttachment: (src: string) => string): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>()
  const text = view.state.doc.toString()
  const codeRanges = markdownCodeRanges(text)
  const wiki = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g
  const image = /!\[([^\]]*)]\(([^)]+)\)/g
  const marks: Array<{ from: number; to: number; deco: Decoration }> = []

  for (const match of text.matchAll(wiki)) {
    const from = match.index ?? 0
    if (isInsideRanges(from, codeRanges)) continue
    marks.push({
      from,
      to: from + match[0].length,
      deco: Decoration.mark({
        class: 'cm-wiki-link',
        attributes: { 'data-wiki-title': match[1].trim() },
      }),
    })
  }

  for (const match of text.matchAll(image)) {
    const from = match.index ?? 0
    const src = match[2]
    if (isInsideRanges(from, codeRanges)) continue
    if (!isAttachmentMarkdownPath(src) && !src.startsWith('http') && !src.startsWith('blob:') && !src.startsWith('data:')) {
      continue
    }
    const resolved = resolveAttachment(src)
    marks.push({
      from,
      to: from + match[0].length,
      deco: Decoration.mark({ class: 'cm-image-link' }),
    })
    marks.push({
      from: from + match[0].length,
      to: from + match[0].length,
      deco: Decoration.widget({
        widget: new ImageWidget(resolved, match[1] || attachmentNameFromSrc(src)),
        side: 1,
      }),
    })
  }

  marks.sort((a, b) => a.from - b.from || a.to - b.to)
  for (const mark of marks) builder.add(mark.from, mark.to, mark.deco)
  return builder.finish()
}

export const Editor = forwardRef<EditorHandle, EditorProps>(function Editor(
  { value, pageId, onChange, onWikiClick, onContextMenu, onSelectionChange, resolveAttachment, onDropFiles },
  ref,
) {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  const resolveRef = useRef(resolveAttachment)
  useEffect(() => {
    onChangeRef.current = onChange
    resolveRef.current = resolveAttachment
  }, [onChange, resolveAttachment])

  useImperativeHandle(ref, () => ({
    getSelection() {
      const view = viewRef.current
      if (!view) return { from: 0, to: 0, text: '' }
      const range = view.state.selection.main
      return {
        from: range.from,
        to: range.to,
        text: view.state.doc.sliceString(range.from, range.to),
      }
    },
    replaceRange(from, to, text) {
      const view = viewRef.current
      if (!view) return
      view.dispatch({
        changes: { from, to, insert: text },
        selection: EditorSelection.cursor(from + text.length),
      })
    },
    insertAtCursor(text) {
      const view = viewRef.current
      if (!view) return
      const range = view.state.selection.main
      view.dispatch({
        changes: { from: range.from, to: range.to, insert: text },
        selection: EditorSelection.cursor(range.from + text.length),
      })
    },
    focus() {
      viewRef.current?.focus()
    },
    coordsAtSelection() {
      const view = viewRef.current
      if (!view) return null
      const pos = view.state.selection.main.to
      const coords = view.coordsAtPos(pos)
      if (!coords) return null
      return { left: coords.left, top: coords.top }
    },
  }))

  useEffect(() => {
    if (!hostRef.current) return
    const plugin = ViewPlugin.fromClass(
      class {
        decorations: DecorationSet
        constructor(view: EditorView) {
          this.decorations = wikiDecorations(view, resolveRef.current)
        }
        update(update: ViewUpdate) {
          this.decorations = wikiDecorations(update.view, resolveRef.current)
        }
      },
      { decorations: (value) => value.decorations },
    )

    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          history(),
          drawSelection(),
          highlightActiveLine(),
          markdown(),
          syntaxHighlighting(defaultHighlightStyle),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          EditorView.lineWrapping,
          plugin,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString())
            if (update.selectionSet || update.docChanged) {
              const range = update.state.selection.main
              onSelectionChange(range.from !== range.to)
            }
          }),
          EditorView.domEventHandlers({
            click(event) {
              const target = event.target as HTMLElement
              const title = target.closest('.cm-wiki-link')?.getAttribute('data-wiki-title')
              if (title) {
                event.preventDefault()
                onWikiClick(title)
                return true
              }
              return false
            },
            contextmenu(event) {
              onContextMenu(event)
              return true
            },
            drop(event) {
              const files = Array.from(event.dataTransfer?.files ?? [])
              if (files.length === 0) return false
              event.preventDefault()
              onDropFiles(files)
              return true
            },
            paste(event) {
              const files = Array.from(event.clipboardData?.files ?? [])
              if (files.length === 0) return false
              event.preventDefault()
              onDropFiles(files)
              return true
            },
          }),
        ],
      }),
    })
    viewRef.current = view
    return () => {
      view.destroy()
      viewRef.current = null
    }
    // Recreate when the page changes so undo history stays per page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageId])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current !== value) {
      view.dispatch({
        changes: { from: 0, to: current.length, insert: value },
      })
    } else {
      view.dispatch({})
    }
  }, [value, pageId, resolveAttachment])

  return <div className="editor-host" data-testid="editor" ref={hostRef} />
})
