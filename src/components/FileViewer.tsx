import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { defaultHighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap, highlightActiveLine, drawSelection } from '@codemirror/view'
import { useEffect, useRef, useState } from 'react'
import type { NotebookAttachment } from '../lib/attachments'
import { downloadBlob } from '../lib/exportNotebook'
import { classifyNotebookFile, decodeNotebookText, notebookFilePath } from '../lib/files'

interface FileViewerProps {
  file: NotebookAttachment
  previewUrl?: string
  onSaveText: (text: string) => void
  onInsertLink: () => void
  onDelete: () => void
}

export function FileViewer({ file, previewUrl, onSaveText, onInsertLink, onDelete }: FileViewerProps) {
  const kind = classifyNotebookFile(file)
  const path = notebookFilePath(file)
  const hostRef = useRef<HTMLDivElement>(null)
  const text = kind === 'text' ? decodeNotebookText(file) : ''
  const [draft, setDraft] = useState(text)
  const [dirty, setDirty] = useState(false)

  useEffect(() => {
    if (kind !== 'text' || !hostRef.current) return
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: text,
        extensions: [
          history(),
          drawSelection(),
          highlightActiveLine(),
          syntaxHighlighting(defaultHighlightStyle),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              setDraft(update.state.doc.toString())
              setDirty(true)
            }
          }),
        ],
      }),
    })
    return () => {
      view.destroy()
    }
  }, [path, kind, text])

  const download = () => {
    const bytes = new Uint8Array(file.data.byteLength)
    bytes.set(file.data)
    downloadBlob(new Blob([bytes], { type: file.mime || 'application/octet-stream' }), file.name)
  }

  return (
    <section className="file-viewer" data-testid="file-viewer">
      <header className="file-viewer-bar">
        <div>
          <strong>{file.name}</strong>
          <span className="muted">{path}</span>
        </div>
        <div className="file-viewer-actions">
          <button onClick={onInsertLink}>Insert link in page</button>
          <button onClick={download}>Download</button>
          {previewUrl && (
            <button onClick={() => window.open(previewUrl, '_blank', 'noopener,noreferrer')}>Open</button>
          )}
          {kind === 'text' && (
            <button
              className="primary"
              disabled={!dirty}
              onClick={() => {
                onSaveText(draft)
                setDirty(false)
              }}
            >
              Save file
            </button>
          )}
          <button className="danger" onClick={onDelete}>
            Delete file
          </button>
        </div>
      </header>

      {kind === 'image' && previewUrl && (
        <div className="file-preview-image">
          <img src={previewUrl} alt={file.name} />
        </div>
      )}

      {kind === 'pdf' && previewUrl && <iframe className="file-preview-pdf" title={file.name} src={previewUrl} />}

      {kind === 'text' && <div className="file-editor-host" data-testid="file-editor" ref={hostRef} />}

      {kind === 'binary' && (
        <div className="file-binary">
          <p>This file is stored in the notebook. Download or open it with another app.</p>
          <p className="muted">
            {file.mime} · {file.data.byteLength} bytes
          </p>
        </div>
      )}
    </section>
  )
}
