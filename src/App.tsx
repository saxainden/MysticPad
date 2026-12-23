import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Editor, type EditorHandle } from './components/Editor'
import { FileViewer } from './components/FileViewer'
import { Help } from './components/Help'
import { Preview } from './components/Preview'
import { Sidebar } from './components/Sidebar'
import { makeAttachment, type NotebookAttachment } from './lib/attachments'
import { downloadBlob, exportNotebookZip } from './lib/exportNotebook'
import {
  defaultFolderForUpload,
  encodeNotebookText,
  findFileByHref,
  markdownLinkForFile,
  notebookFilePath,
} from './lib/files'
import { joinNotebookPath, uniqueFilePath } from './lib/filenames'
import {
  canGoBack,
  canGoForward,
  createHistory,
  currentHistoryId,
  dropHistoryId,
  goBack,
  goForward,
  pushHistory,
  type HistoryState,
} from './lib/history'
import { displayUrlForAttachment } from './lib/imageDisplay'
import { collectNotebookFolders, pageNotebookPath, usedNotebookPaths } from './lib/notebookTree'
import { createSampleVpdocSqlite } from './lib/sampleVpdoc'
import { loadWebNotebook, resetWebNotebook, saveWebNotebook } from './lib/storage/web'
import type { ConflictFile, ImportSummary, NotebookSettings, ThemeMode, ViewMode, WikiPage } from './lib/types'
import { DEFAULT_SETTINGS } from './lib/types'
import { filesFromUpload, importVpdoc, type VpdocFiles } from './lib/vpdoc'
import {
  backlinksFor,
  createPage,
  deletePage,
  findPageById,
  findPageByTitle,
  linkSelectionAndOpen,
  renamePage,
  searchPages,
  updatePageContent,
} from './lib/wiki'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

function modLabel(key: string): string {
  return `${isMac ? 'Cmd' : 'Ctrl'}+${key}`
}

function fileHistoryId(path: string): string {
  return `file:${path}`
}

function pathFromHistoryId(id: string | undefined): string | undefined {
  return id?.startsWith('file:') ? id.slice(5) : undefined
}

function closeSidebarOnNarrowScreen(setSidebarOpen: (value: boolean) => void) {
  if (window.matchMedia('(max-width: 900px)').matches) setSidebarOpen(false)
}

export default function App() {
  const editorRef = useRef<EditorHandle>(null)
  const [ready, setReady] = useState(false)
  const [desktop, setDesktop] = useState(false)
  const [notebookName, setNotebookName] = useState('Web Notebook')
  const [notebookPath, setNotebookPath] = useState<string | undefined>()
  const [pages, setPages] = useState<WikiPage[]>([])
  const [attachments, setAttachments] = useState<NotebookAttachment[]>([])
  const [folders, setFolders] = useState<string[]>(['attachments', 'files'])
  const [settings, setSettings] = useState<NotebookSettings>(DEFAULT_SETTINGS)
  const [conflicts, setConflicts] = useState<ConflictFile[]>([])
  const [history, setHistory] = useState<HistoryState>(createHistory())
  const [dirty, setDirty] = useState(false)
  const [query, setQuery] = useState('')
  const [quickOpen, setQuickOpen] = useState(false)
  const [quickQuery, setQuickQuery] = useState('')
  const [newTitle, setNewTitle] = useState('')
  const [showNew, setShowNew] = useState(false)
  const [newFolderName, setNewFolderName] = useState('')
  const [showNewFolder, setShowNewFolder] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [selectedFolder, setSelectedFolder] = useState('')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
  const [floatPos, setFloatPos] = useState<{ left: number; top: number } | null>(null)
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null)
  const [diskConflict, setDiskConflict] = useState<string | null>(null)
  const [status, setStatus] = useState('Loading notebook…')
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({})
  const [lastPageId, setLastPageId] = useState<string | undefined>()
  const urlsRef = useRef<Map<string, string>>(new Map())
  const pagesRef = useRef(pages)
  const dirtyRef = useRef(dirty)
  const currentIdRef = useRef<string | undefined>(undefined)
  const currentId = currentHistoryId(history)
  const currentFilePath = pathFromHistoryId(currentId)

  useEffect(() => {
    pagesRef.current = pages
    dirtyRef.current = dirty
    currentIdRef.current = currentId
  }, [pages, dirty, currentId])

  const current = currentId && !currentFilePath ? findPageById(pages, currentId) : undefined
  const currentFile = currentFilePath
    ? attachments.find((file) => notebookFilePath(file) === currentFilePath)
    : undefined
  const lastPage = (current ?? (lastPageId ? findPageById(pages, lastPageId) : undefined) ?? pages[0])
  const backlinks = lastPage ? backlinksFor(pages, lastPage) : []
  const quickHits = useMemo(() => searchPages(pages, quickQuery).slice(0, 12), [pages, quickQuery])
  const quickFiles = useMemo(() => {
    const needle = quickQuery.trim().toLowerCase()
    if (!needle) return []
    return attachments.filter((file) => notebookFilePath(file).toLowerCase().includes(needle)).slice(0, 8)
  }, [attachments, quickQuery])

  const resolvedTheme = useMemo(() => {
    if (settings.theme === 'system') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
    }
    return settings.theme
  }, [settings.theme])

  useEffect(() => {
    document.documentElement.dataset.theme = resolvedTheme
  }, [resolvedTheme])

  const persistWeb = useCallback(
    async (
      nextPages: WikiPage[],
      nextAttachments: NotebookAttachment[],
      nextSettings: NotebookSettings,
      nextFolders = folders,
    ) => {
      if (window.mysticpad) return
      await saveWebNotebook({
        name: notebookName,
        pages: nextPages,
        settings: nextSettings,
        attachments: nextAttachments,
        folders: nextFolders,
      })
    },
    [folders, notebookName],
  )

  const applySnapshot = useCallback((snapshot: {
    name: string
    path?: string
    pages: WikiPage[]
    settings: NotebookSettings
    conflicts?: ConflictFile[]
    attachments?: NotebookAttachment[]
    folders?: string[]
  }) => {
    const nextAttachments = snapshot.attachments ?? []
    setNotebookName(snapshot.name)
    setNotebookPath(snapshot.path)
    setPages(snapshot.pages)
    setSettings({ ...DEFAULT_SETTINGS, ...snapshot.settings })
    setConflicts(snapshot.conflicts ?? [])
    setAttachments(nextAttachments)
    setFolders(collectNotebookFolders(snapshot.pages, nextAttachments, snapshot.folders ?? []))
    const first = snapshot.pages.find((page) => page.title === 'Welcome') ?? snapshot.pages[0]
    setHistory(createHistory(first?.id))
    setLastPageId(first?.id)
    setDirty(false)
    setDiskConflict(null)
    setStatus(snapshot.path ? `Notebook folder: ${snapshot.path}` : 'Saved in this browser')
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (window.mysticpad) {
        setDesktop(true)
        const snapshot = await window.mysticpad.loadNotebook()
        if (!cancelled) applySnapshot(snapshot)
      } else {
        const snapshot = await loadWebNotebook()
        if (!cancelled) applySnapshot(snapshot)
      }
      if (!cancelled) setReady(true)
    })()
    return () => {
      cancelled = true
    }
  }, [applySnapshot])

  useEffect(() => {
    if (!window.mysticpad) return
    return window.mysticpad.onNotebookChanged((snapshot) => {
      const currentPage = currentIdRef.current && !pathFromHistoryId(currentIdRef.current)
        ? findPageById(pagesRef.current, currentIdRef.current)
        : undefined
      const incoming = currentPage
        ? snapshot.pages.find((page) => page.id === currentPage.id || page.filename === currentPage.filename)
        : undefined
      if (dirtyRef.current && currentPage && incoming && incoming.content !== currentPage.content) {
        setDiskConflict(currentPage.title)
        setPages(() => {
          const others = snapshot.pages.filter((page) => page.id !== currentPage.id && page.filename !== currentPage.filename)
          return [...others, currentPage]
        })
        setConflicts(snapshot.conflicts)
        setAttachments(snapshot.attachments)
        setFolders(collectNotebookFolders(snapshot.pages, snapshot.attachments, snapshot.folders ?? []))
        return
      }
      setPages(snapshot.pages)
      setConflicts(snapshot.conflicts)
      setAttachments(snapshot.attachments)
      setFolders(collectNotebookFolders(snapshot.pages, snapshot.attachments, snapshot.folders ?? []))
      setStatus(`Reloaded changes from ${snapshot.path}`)
    })
  }, [])

  useEffect(() => {
    let active = true
    ;(async () => {
      const next = new Map<string, string>()
      for (const attachment of attachments) {
        const key = notebookFilePath(attachment)
        const existing = urlsRef.current.get(key)
        if (existing) {
          next.set(key, existing)
          continue
        }
        next.set(key, await displayUrlForAttachment(attachment.mime, attachment.data))
      }
      if (!active) return
      for (const [key, url] of urlsRef.current) {
        if (!next.has(key)) URL.revokeObjectURL(url)
      }
      urlsRef.current = next
      setAttachmentUrls(Object.fromEntries(next))
    })()
    return () => {
      active = false
    }
  }, [attachments])

  const resolveAttachment = useCallback((src: string) => {
    if (/^(https?:|blob:|data:)/.test(src)) return src
    const match = findFileByHref(src, attachments, lastPage ? pageNotebookPath(lastPage) : undefined)
    if (!match) return src
    return attachmentUrls[notebookFilePath(match)] ?? src
  }, [attachmentUrls, attachments, lastPage])

  const openPage = useCallback((page: WikiPage, record = true) => {
    setHistory((prev) => (record ? pushHistory(prev, page.id) : prev))
    setLastPageId(page.id)
    setDirty(false)
    setDiskConflict(null)
    setContextMenu(null)
    setFloatPos(null)
    closeSidebarOnNarrowScreen(setSidebarOpen)
    setStatus(`Opened ${page.title}`)
    queueMicrotask(() => editorRef.current?.focus())
  }, [])

  const openFile = useCallback((file: NotebookAttachment) => {
    setHistory((prev) => pushHistory(prev, fileHistoryId(notebookFilePath(file))))
    setDirty(false)
    setContextMenu(null)
    setFloatPos(null)
    closeSidebarOnNarrowScreen(setSidebarOpen)
    setStatus(`Opened ${file.name}`)
  }, [])

  const openNotebookHref = useCallback((href: string) => {
    const match = findFileByHref(href, attachments, lastPage ? pageNotebookPath(lastPage) : undefined)
    if (match) {
      openFile(match)
      return
    }
    const page = pages.find((item) => pageNotebookPath(item).toLowerCase() === href.replace(/^\.\//, '').toLowerCase())
    if (page) openPage(page)
  }, [attachments, lastPage, openFile, openPage, pages])

  const openTitle = useCallback(
    (title: string) => {
      const existing = findPageByTitle(pages, title)
      if (existing) {
        openPage(existing)
        return
      }
      const created = createPage(pages, title, `# ${title}\n\n`, selectedFolder)
      setPages(created.pages)
      openPage(created.page)
      void persistWeb(created.pages, attachments, settings)
      if (window.mysticpad) void window.mysticpad.savePage(created.page)
    },
    [attachments, openPage, pages, persistWeb, selectedFolder, settings],
  )

  const saveCurrent = useCallback(async () => {
    if (currentFile) return
    if (!current) return
    if (window.mysticpad) {
      const saved = await window.mysticpad.savePage(current)
      setPages((prev) => prev.map((page) => (page.id === saved.id ? saved : page)))
    } else {
      await persistWeb(pages, attachments, settings)
    }
    setDirty(false)
    setStatus('Saved')
  }, [attachments, current, currentFile, pages, persistWeb, settings])

  const onEditorChange = (content: string) => {
    if (!current) return
    setPages((prev) => updatePageContent(prev, current.id, content))
    setDirty(true)
  }

  useEffect(() => {
    if (!ready || !dirty) return
    const handle = window.setTimeout(() => {
      void saveCurrent()
    }, 400)
    return () => window.clearTimeout(handle)
  }, [dirty, pages, ready, saveCurrent])

  const linkAndOpen = useCallback(() => {
    if (!current) return
    const selection = editorRef.current?.getSelection() ?? { from: 0, to: 0, text: '' }
    const result = linkSelectionAndOpen(pages, current.id, selection.from, selection.to, selectedFolder)
    if (!result) {
      setStatus('Select a word or phrase first')
      return
    }
    setPages(result.pages)
    setDirty(true)
    openPage(result.target)
    setStatus(result.created ? `Created ${result.target.title}` : `Opened ${result.target.title}`)
  }, [current, openPage, pages, selectedFolder])

  const addAttachments = useCallback(
    async (files: File[], folderHint = selectedFolder, openAfter = false) => {
      const used = usedNotebookPaths(pages, attachments)
      const added: NotebookAttachment[] = []
      const snippets: string[] = []
      for (const file of files) {
        const data = new Uint8Array(await file.arrayBuffer())
        const folder = folderHint || defaultFolderForUpload(file.name, file.type)
        const path = uniqueFilePath(folder, file.name, used)
        const attachment = makeAttachment(path.split('/').pop() ?? file.name, data, path)
        added.push(attachment)
        snippets.push(markdownLinkForFile(attachment))
        if (window.mysticpad) await window.mysticpad.saveAttachment(attachment)
      }
      const next = [...attachments, ...added]
      const nextFolders = collectNotebookFolders(pages, next, folders)
      setAttachments(next)
      setFolders(nextFolders)
      if (current) editorRef.current?.insertAtCursor(`${snippets.join('\n')}\n`)
      if (!window.mysticpad) await persistWeb(pages, next, settings, nextFolders)
      if (openAfter && added[0]) openFile(added[0])
      setStatus(`Stored ${added.length} file${added.length === 1 ? '' : 's'}`)
    },
    [attachments, current, folders, openFile, pages, persistWeb, selectedFolder, settings],
  )

  const saveFileText = useCallback(
    async (text: string) => {
      if (!currentFile) return
      const nextFile = { ...currentFile, data: encodeNotebookText(text) }
      const next = attachments.map((file) => (notebookFilePath(file) === notebookFilePath(currentFile) ? nextFile : file))
      setAttachments(next)
      if (window.mysticpad) await window.mysticpad.saveAttachment(nextFile)
      else await persistWeb(pages, next, settings)
      setStatus(`Saved ${currentFile.name}`)
    },
    [attachments, currentFile, pages, persistWeb, settings],
  )

  const createNotebookFolder = useCallback(
    async (name: string) => {
      const clean = name.trim().replace(/[<>:"/\\|?*]/g, '-')
      if (!clean) return
      const path = joinNotebookPath(selectedFolder, clean)
      const nextFolders = collectNotebookFolders(pages, attachments, [...folders, path])
      setFolders(nextFolders)
      setSelectedFolder(path)
      if (window.mysticpad) await window.mysticpad.createFolder(path)
      else await persistWeb(pages, attachments, settings, nextFolders)
      setStatus(`Created folder ${path}`)
    },
    [attachments, folders, pages, persistWeb, selectedFolder, settings],
  )

  const removeNotebookFolder = useCallback(
    async (path: string) => {
      if (window.mysticpad) {
        const removed = await window.mysticpad.deleteFolder(path)
        if (!removed) {
          setStatus('Only empty folders can be deleted')
          return
        }
      }
      const nextFolders = folders.filter((folder) => folder !== path)
      setFolders(nextFolders)
      if (selectedFolder === path) setSelectedFolder('')
      if (!window.mysticpad) await persistWeb(pages, attachments, settings, nextFolders)
    },
    [attachments, folders, pages, persistWeb, selectedFolder, settings],
  )

  const mergeImported = async (summary: ImportSummary) => {
    let nextPages = [...pages]
    for (const page of summary.pages) {
      const existing = findPageByTitle(nextPages, page.title)
      if (existing) {
        nextPages = updatePageContent(nextPages, existing.id, page.content)
      } else {
        nextPages = [...nextPages, page.filename ? page : { ...page, filename: createPage(nextPages, page.title).page.filename }]
      }
    }
    const used = usedNotebookPaths(nextPages, attachments)
    const nextAttachments = [...attachments]
    for (const file of summary.attachmentFiles ?? []) {
      const path = uniqueFilePath('attachments', file.name, used)
      const attachment = makeAttachment(path.split('/').pop() ?? file.name, file.data, path)
      nextAttachments.push(attachment)
      if (window.mysticpad) await window.mysticpad.saveAttachment(attachment)
    }
    const nextFolders = collectNotebookFolders(nextPages, nextAttachments, folders)
    setPages(nextPages)
    setAttachments(nextAttachments)
    setFolders(nextFolders)
    setImportSummary(summary)
    if (window.mysticpad) {
      for (const page of nextPages) await window.mysticpad.savePage(page)
    } else {
      await persistWeb(nextPages, nextAttachments, settings, nextFolders)
    }
    const first = summary.pages[0]
    if (first) {
      const opened = findPageByTitle(nextPages, first.title)
      if (opened) openPage(opened)
    }
  }

  const importFiles = async (files: VpdocFiles, source: string) => {
    const summary = await importVpdoc(files, source)
    await mergeImported(summary)
  }

  const onImportInput = async (fileList: FileList | null, directory = false) => {
    if (!fileList || fileList.length === 0) return
    if (directory || fileList.length > 1) {
      const files: VpdocFiles = {}
      for (const file of Array.from(fileList)) {
        const path = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
        files[path] = new Uint8Array(await file.arrayBuffer())
      }
      await importFiles(files, fileList[0]?.name ?? 'vpdoc folder')
      return
    }
    const file = fileList[0]
    if (file.name.toLowerCase().endsWith('.md')) {
      const text = await file.text()
      const created = createPage(pages, file.name.replace(/\.md$/i, ''), text, selectedFolder)
      const next = created.created ? created.pages : updatePageContent(created.pages, created.page.id, text)
      setPages(next)
      openPage(findPageByTitle(next, created.page.title) ?? created.page)
      await persistWeb(next, attachments, settings)
      return
    }
    if (file.name.toLowerCase().endsWith('.zip') && !file.name.toLowerCase().includes('vpdoc')) {
      const unpacked = await filesFromUpload(file)
      if (Object.keys(unpacked).some((name) => name.toLowerCase().endsWith('.md'))) {
        const { pagesFromMarkdownFiles } = await import('./lib/folderNotebook')
        const parsed = pagesFromMarkdownFiles(
          Object.entries(unpacked)
            .filter(([name]) => name.toLowerCase().endsWith('.md'))
            .map(([path, data]) => ({ path, content: new TextDecoder().decode(data) })),
        )
        const used = usedNotebookPaths(parsed.pages, [])
        const importedFiles: NotebookAttachment[] = []
        for (const [path, data] of Object.entries(unpacked)) {
          if (path.toLowerCase().endsWith('.md') || path.endsWith('/')) continue
          const stored = uniqueFilePath('', path, used)
          importedFiles.push(makeAttachment(stored.split('/').pop() ?? path, data, stored.includes('/') ? path.replace(/\\/g, '/') : stored))
        }
        const nextFolders = collectNotebookFolders(parsed.pages, importedFiles, [])
        setPages(parsed.pages)
        setConflicts(parsed.conflicts)
        setAttachments(importedFiles)
        setFolders(nextFolders)
        await persistWeb(parsed.pages, importedFiles, settings, nextFolders)
        if (parsed.pages[0]) openPage(parsed.pages[0])
        return
      }
    }
    await importFiles(await filesFromUpload(file), file.name)
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const mod = event.metaKey || event.ctrlKey
      const target = event.target as HTMLElement | null
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      if (event.key === 'F1' || event.key === '?' || (mod && event.key === '/')) {
        if (event.key === '?' && typing && !mod) return
        event.preventDefault()
        setShowHelp(true)
      } else if (mod && event.key.toLowerCase() === 'l') {
        event.preventDefault()
        linkAndOpen()
      } else if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setQuickOpen(true)
        setQuickQuery('')
      } else if (mod && event.key.toLowerCase() === 'n') {
        event.preventDefault()
        setShowNew(true)
      } else if (mod && event.key.toLowerCase() === 's') {
        event.preventDefault()
        void saveCurrent()
      } else if (mod && event.key.toLowerCase() === 'e') {
        event.preventDefault()
        setSettings((prev) => ({
          ...prev,
          viewMode: prev.viewMode === 'preview' ? 'split' : prev.viewMode === 'split' ? 'edit' : 'preview',
        }))
      } else if ((event.altKey && event.key === 'ArrowLeft') || (mod && event.key === '[')) {
        event.preventDefault()
        setHistory((prev) => goBack(prev))
        setStatus('Back')
      } else if ((event.altKey && event.key === 'ArrowRight') || (mod && event.key === ']')) {
        event.preventDefault()
        setHistory((prev) => goForward(prev))
        setStatus('Forward')
      } else if (event.key === 'Escape') {
        setQuickOpen(false)
        setShowNew(false)
        setShowNewFolder(false)
        setShowHelp(false)
        setContextMenu(null)
        setImportSummary(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [linkAndOpen, saveCurrent])

  if (!ready || (!current && !currentFile && pages.length === 0)) {
    return <div className="boot">Opening MysticPad…</div>
  }

  const showEditor = Boolean(current) && settings.viewMode !== 'preview'
  const showPreview = Boolean(current) && settings.viewMode !== 'edit'

  return (
    <div className="app" data-testid="app">
      <header className="toolbar">
        <button className="icon-btn" onClick={() => setSidebarOpen((value) => !value)} aria-label="Toggle sidebar">
          ☰
        </button>
        <div className="brand">
          <strong>MysticPad</strong>
          <span>{notebookPath ?? notebookName}</span>
        </div>
        <button
          className="icon-btn"
          data-testid="back-button"
          disabled={!canGoBack(history)}
          onClick={() => {
            setHistory((prev) => goBack(prev))
            setStatus('Back')
          }}
        >
          ←
        </button>
        <button
          className="icon-btn"
          data-testid="forward-button"
          disabled={!canGoForward(history)}
          onClick={() => {
            setHistory((prev) => goForward(prev))
            setStatus('Forward')
          }}
        >
          →
        </button>
        <input
          className="title-input"
          data-testid="page-title"
          value={currentFile ? currentFile.name : current?.title ?? ''}
          disabled={Boolean(currentFile)}
          onChange={(event) => {
            if (!current) return
            setPages((prev) => renamePage(prev, current.id, event.target.value))
            setDirty(true)
          }}
        />
        <button className="primary" data-testid="link-open-button" onClick={linkAndOpen} disabled={!current}>
          Link to Page & Open
        </button>
        <select
          value={settings.viewMode}
          onChange={(event) => setSettings((prev) => ({ ...prev, viewMode: event.target.value as ViewMode }))}
        >
          <option value="edit">Edit</option>
          <option value="split">Split</option>
          <option value="preview">Preview</option>
        </select>
        <label className="toggle">
          <input
            type="checkbox"
            checked={settings.autoLink}
            onChange={(event) => setSettings((prev) => ({ ...prev, autoLink: event.target.checked }))}
          />
          Auto-link
        </label>
        <button
          className="icon-btn"
          onClick={() =>
            setSettings((prev) => ({
              ...prev,
              theme: (prev.theme === 'dark' ? 'light' : prev.theme === 'light' ? 'system' : 'dark') as ThemeMode,
            }))
          }
        >
          {resolvedTheme === 'dark' ? '☾' : '☀'}
        </button>
        <button className="icon-btn" data-testid="help-button" onClick={() => setShowHelp(true)} aria-label="Help">
          ?
        </button>
      </header>

      <div className="filebar">
        {desktop ? (
          <>
            <button
              onClick={async () => {
                const snapshot = await window.mysticpad?.chooseNotebookFolder()
                if (snapshot) applySnapshot(snapshot)
              }}
            >
              Open Notebook Folder
            </button>
            <button
              onClick={async () => {
                const snapshot = await window.mysticpad?.newNotebookFolder()
                if (snapshot) applySnapshot(snapshot)
              }}
            >
              New Notebook
            </button>
            <button onClick={() => void window.mysticpad?.exportMarkdown()}>Export Markdown</button>
            <button
              onClick={async () => {
                const result = await window.mysticpad?.importVpdoc()
                if (result && !result.canceled && result.files) {
                  await importFiles(result.files, result.source ?? 'vpdoc')
                }
              }}
            >
              Import .vpdoc
            </button>
          </>
        ) : (
          <>
            <label className="file-btn">
              Import .vpdoc / .zip / .md
              <input
                data-testid="import-input"
                type="file"
                hidden
                accept=".vpdoc,.zip,.vpsqlite,.sqlite,.db,.md"
                onChange={(event) => void onImportInput(event.target.files)}
              />
            </label>
            <label className="file-btn">
              Import .vpdoc folder
              <input
                type="file"
                hidden
                multiple
                ref={(element) => {
                  element?.setAttribute('webkitdirectory', '')
                }}
                onChange={(event) => void onImportInput(event.target.files, true)}
              />
            </label>
            <button
              data-testid="sample-import"
              onClick={async () => {
                const bytes = await createSampleVpdocSqlite()
                await importFiles({ 'store.vpsqlite': bytes }, 'sample.vpsqlite')
              }}
            >
              Try sample VoodooPad import
            </button>
            <button
              onClick={async () => {
                const blob = await exportNotebookZip(pages, attachments)
                downloadBlob(blob, 'mysticpad-notebook.zip')
              }}
            >
              Export Markdown
            </button>
            <button
              onClick={async () => {
                const snapshot = await resetWebNotebook()
                applySnapshot(snapshot)
              }}
            >
              Reset starter notebook
            </button>
          </>
        )}
        <span className="status">{status}</span>
      </div>

      {diskConflict && (
        <div className="banner" data-testid="disk-conflict">
          “{diskConflict}” changed on disk while you had unsaved edits.
          <button
            onClick={() => {
              setDirty(false)
              setDiskConflict(null)
              if (window.mysticpad) {
                void window.mysticpad.loadNotebook().then(applySnapshot)
              }
            }}
          >
            Reload from disk
          </button>
          <button onClick={() => setDiskConflict(null)}>Keep my edits</button>
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="banner">
          Sync conflict files found: {conflicts.map((item) => item.filename).join(', ')}
        </div>
      )}

      <div className={`workspace ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
        {sidebarOpen && (
          <button
            className="sidebar-backdrop"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
          />
        )}
        {sidebarOpen && (
          <Sidebar
            pages={pages}
            files={attachments}
            folders={folders}
            currentPageId={current?.id}
            currentFilePath={currentFilePath}
            selectedFolder={selectedFolder}
            query={query}
            searchPlaceholder={`Search  ${modLabel('K')}`}
            onQueryChange={setQuery}
            onNewPage={() => setShowNew(true)}
            onNewFolder={() => setShowNewFolder(true)}
            onSelectFolder={setSelectedFolder}
            onOpenPage={openPage}
            onOpenFile={openFile}
            onUpload={(files, folder) => void addAttachments(files, folder, true)}
            onDeleteFolder={(path) => void removeNotebookFolder(path)}
          />
        )}

        <main className={`main mode-${currentFile ? 'preview' : settings.viewMode}`}>
          {currentFile && (
            <FileViewer
              key={notebookFilePath(currentFile)}
              file={currentFile}
              previewUrl={attachmentUrls[notebookFilePath(currentFile)]}
              onSaveText={(text) => void saveFileText(text)}
              onInsertLink={() => {
                if (!lastPage) return
                openPage(lastPage)
                queueMicrotask(() => editorRef.current?.insertAtCursor(`${markdownLinkForFile(currentFile)}\n`))
              }}
              onDelete={() => {
                const path = notebookFilePath(currentFile)
                const next = attachments.filter((file) => notebookFilePath(file) !== path)
                setAttachments(next)
                if (window.mysticpad) void window.mysticpad.deleteAttachment(path)
                else void persistWeb(pages, next, settings)
                if (lastPage) openPage(lastPage)
              }}
            />
          )}
          {showEditor && current && (
            <Editor
              ref={editorRef}
              pageId={current.id}
              value={current.content}
              onChange={onEditorChange}
              onWikiClick={openTitle}
              resolveAttachment={resolveAttachment}
              onDropFiles={(files) => void addAttachments(files)}
              onSelectionChange={(hasSelection) => {
                if (!hasSelection) {
                  setFloatPos(null)
                  return
                }
                const coords = editorRef.current?.coordsAtSelection()
                if (coords) setFloatPos({ left: coords.left, top: coords.top - 42 })
              }}
              onContextMenu={(event) => {
                event.preventDefault()
                setContextMenu({ x: event.clientX, y: event.clientY })
              }}
            />
          )}
          {showPreview && current && (
            <Preview
              page={current}
              pages={pages}
              autoLink={settings.autoLink}
              resolveAttachment={resolveAttachment}
              onOpenTitle={openTitle}
              onOpenFile={openNotebookHref}
            />
          )}
        </main>

        <aside className="backlinks" data-testid="backlinks">
          {currentFile ? (
            <>
              <h2>File</h2>
              <p className="muted">{notebookFilePath(currentFile)}</p>
              <p className="muted">{currentFile.mime}</p>
            </>
          ) : (
            <>
              <h2>Backlinks</h2>
              {backlinks.length === 0 && <p className="muted">No pages link here yet.</p>}
              {backlinks.map((item) => (
                <button key={item.page.id} onClick={() => openPage(item.page)}>
                  <strong>{item.page.title}</strong>
                  <span>{item.snippet}</span>
                </button>
              ))}
            </>
          )}
          {current && (
            <button
              className="danger"
              onClick={() => {
                const next = deletePage(pages, current.id)
                setPages(next)
                setHistory((prev) => dropHistoryId(prev, current.id))
                if (window.mysticpad) void window.mysticpad.deletePage(current)
                else void persistWeb(next, attachments, settings)
                const fallback = next[0]
                if (fallback) openPage(fallback)
              }}
            >
              Delete page
            </button>
          )}
        </aside>
      </div>

      {floatPos && (
        <button
          className="float-link"
          style={{ left: floatPos.left, top: floatPos.top }}
          onClick={linkAndOpen}
        >
          Link to Page & Open
        </button>
      )}

      {contextMenu && (
        <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }}>
          <button
            onClick={() => {
              linkAndOpen()
              setContextMenu(null)
            }}
          >
            Link to Page & Open
          </button>
        </div>
      )}

      {quickOpen && (
        <div className="modal" data-testid="quick-open">
          <div className="dialog">
            <input
              autoFocus
              placeholder="Quick open"
              value={quickQuery}
              onChange={(event) => setQuickQuery(event.target.value)}
            />
            <ul>
              {quickHits.map((hit) => (
                <li key={hit.page.id}>
                  <button
                    onClick={() => {
                      openPage(hit.page)
                      setQuickOpen(false)
                    }}
                  >
                    <strong>{hit.page.title}</strong>
                    <span>{hit.snippet}</span>
                  </button>
                </li>
              ))}
              {quickFiles.map((file) => (
                <li key={notebookFilePath(file)}>
                  <button
                    onClick={() => {
                      openFile(file)
                      setQuickOpen(false)
                    }}
                  >
                    <strong>{file.name}</strong>
                    <span>{notebookFilePath(file)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {showNew && (
        <div className="modal">
          <form
            className="dialog"
            onSubmit={(event) => {
              event.preventDefault()
              const created = createPage(pages, newTitle || 'Untitled', `# ${newTitle || 'Untitled'}\n\n`, selectedFolder)
              setPages(created.pages)
              openPage(created.page)
              setShowNew(false)
              setNewTitle('')
              if (window.mysticpad) void window.mysticpad.savePage(created.page)
              else void persistWeb(created.pages, attachments, settings)
            }}
          >
            <input
              autoFocus
              placeholder="Page title"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
            />
            <p className="muted">{selectedFolder ? `Create in ${selectedFolder}` : 'Create in notebook root'}</p>
            <button className="primary" type="submit">
              Create
            </button>
          </form>
        </div>
      )}

      {showNewFolder && (
        <div className="modal">
          <form
            className="dialog"
            onSubmit={(event) => {
              event.preventDefault()
              void createNotebookFolder(newFolderName)
              setShowNewFolder(false)
              setNewFolderName('')
            }}
          >
            <input
              autoFocus
              data-testid="new-folder-input"
              placeholder="Folder name"
              value={newFolderName}
              onChange={(event) => setNewFolderName(event.target.value)}
            />
            <p className="muted">{selectedFolder ? `Create inside ${selectedFolder}` : 'Create in notebook root'}</p>
            <button className="primary" type="submit">
              Create folder
            </button>
          </form>
        </div>
      )}

      {importSummary && (
        <div className="modal">
          <div className="dialog" data-testid="import-summary">
            <h2>Import summary</h2>
            <p>
              Imported {importSummary.imported} pages and {importSummary.attachments.length} attachments from{' '}
              {importSummary.source}.
            </p>
            {importSummary.skipped.length > 0 && (
              <ul>
                {importSummary.skipped.map((item) => (
                  <li key={`${item.title}-${item.reason}`}>
                    Skipped {item.title}: {item.reason}
                  </li>
                ))}
              </ul>
            )}
            <button className="primary" onClick={() => setImportSummary(null)}>
              Close
            </button>
          </div>
        </div>
      )}

      {showHelp && <Help isMac={isMac} onClose={() => setShowHelp(false)} />}
    </div>
  )
}
