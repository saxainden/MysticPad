import { useMemo, useState } from 'react'
import type { NotebookAttachment } from '../lib/attachments'
import { classifyNotebookFile } from '../lib/files'
import { buildNotebookTree, filterNotebookTree, type TreeNode } from '../lib/notebookTree'
import type { WikiPage } from '../lib/types'

interface SidebarProps {
  pages: WikiPage[]
  files: NotebookAttachment[]
  folders: string[]
  currentPageId?: string
  currentFilePath?: string
  selectedFolder: string
  query: string
  searchPlaceholder: string
  onQueryChange: (value: string) => void
  onNewPage: () => void
  onNewFolder: () => void
  onSelectFolder: (path: string) => void
  onOpenPage: (page: WikiPage) => void
  onOpenFile: (file: NotebookAttachment) => void
  onUpload: (files: File[], folder: string) => void
  onDeleteFolder: (path: string) => void
}

function fileIcon(file: NotebookAttachment): string {
  const kind = classifyNotebookFile(file)
  if (kind === 'image') return '🖼'
  if (kind === 'pdf') return '📄'
  if (kind === 'text') return '⌘'
  return '📦'
}

function TreeItems({
  nodes,
  depth,
  collapsed,
  currentPageId,
  currentFilePath,
  selectedFolder,
  onToggle,
  onSelectFolder,
  onOpenPage,
  onOpenFile,
  onUpload,
  onDeleteFolder,
}: {
  nodes: TreeNode[]
  depth: number
  collapsed: Set<string>
  currentPageId?: string
  currentFilePath?: string
  selectedFolder: string
  onToggle: (path: string) => void
  onSelectFolder: (path: string) => void
  onOpenPage: (page: WikiPage) => void
  onOpenFile: (file: NotebookAttachment) => void
  onUpload: (files: File[], folder: string) => void
  onDeleteFolder: (path: string) => void
}) {
  return (
    <ul className="tree-list" data-testid={depth === 0 ? 'page-list' : undefined}>
      {nodes.map((node) => {
        if (node.type === 'folder') {
          const isCollapsed = collapsed.has(node.path)
          return (
            <li key={`folder:${node.path}`}>
              <div
                className={`tree-row folder-row ${selectedFolder === node.path ? 'selected' : ''}`}
                style={{ paddingLeft: `${depth * 0.75}rem` }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault()
                  event.stopPropagation()
                  const dropped = Array.from(event.dataTransfer.files)
                  if (dropped.length) onUpload(dropped, node.path)
                }}
              >
                <button
                  className="tree-toggle"
                  aria-label={isCollapsed ? `Expand ${node.name}` : `Collapse ${node.name}`}
                  onClick={() => onToggle(node.path)}
                >
                  {isCollapsed ? '▸' : '▾'}
                </button>
                <button className="tree-label" onClick={() => onSelectFolder(node.path)}>
                  {node.name}
                </button>
                {node.path !== 'attachments' && node.path !== 'files' && node.children.length === 0 && (
                  <button className="tree-delete" onClick={() => onDeleteFolder(node.path)} aria-label={`Delete ${node.name}`}>
                    ×
                  </button>
                )}
              </div>
              {!isCollapsed && (
                <TreeItems
                  nodes={node.children}
                  depth={depth + 1}
                  collapsed={collapsed}
                  currentPageId={currentPageId}
                  currentFilePath={currentFilePath}
                  selectedFolder={selectedFolder}
                  onToggle={onToggle}
                  onSelectFolder={onSelectFolder}
                  onOpenPage={onOpenPage}
                  onOpenFile={onOpenFile}
                  onUpload={onUpload}
                  onDeleteFolder={onDeleteFolder}
                />
              )}
            </li>
          )
        }

        if (node.type === 'page') {
          return (
            <li key={`page:${node.page.id}`}>
              <button
                className={`tree-row ${!currentFilePath && node.page.id === currentPageId ? 'active' : ''}`}
                style={{ paddingLeft: `${depth * 0.75 + 1.4}rem` }}
                onClick={() => onOpenPage(node.page)}
              >
                {node.page.title}
              </button>
            </li>
          )
        }

        return (
          <li key={`file:${node.path}`}>
            <button
              className={`tree-row ${currentFilePath === node.path ? 'active' : ''}`}
              style={{ paddingLeft: `${depth * 0.75 + 1.4}rem` }}
              onClick={() => onOpenFile(node.file)}
            >
              <span className="file-icon">{fileIcon(node.file)}</span>
              {node.name}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function Sidebar({
  pages,
  files,
  folders,
  currentPageId,
  currentFilePath,
  selectedFolder,
  query,
  searchPlaceholder,
  onQueryChange,
  onNewPage,
  onNewFolder,
  onSelectFolder,
  onOpenPage,
  onOpenFile,
  onUpload,
  onDeleteFolder,
}: SidebarProps) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const tree = useMemo(
    () => filterNotebookTree(buildNotebookTree(pages, files, folders), query),
    [pages, files, folders, query],
  )

  return (
    <aside
      className="sidebar"
      data-testid="sidebar"
      onDragOver={(event) => event.preventDefault()}
      onDrop={(event) => {
        event.preventDefault()
        const dropped = Array.from(event.dataTransfer.files)
        if (dropped.length) onUpload(dropped, selectedFolder)
      }}
    >
      <div className="sidebar-actions">
        <button className="primary" data-testid="new-page" onClick={onNewPage}>
          New Page
        </button>
        <button data-testid="new-folder" onClick={onNewFolder}>
          New Folder
        </button>
        <label className="file-btn subtle">
          Add files
          <input
            data-testid="add-files-input"
            type="file"
            hidden
            multiple
            onChange={(event) => {
              const selected = Array.from(event.target.files ?? [])
              if (selected.length) onUpload(selected, selectedFolder)
              event.target.value = ''
            }}
          />
        </label>
      </div>
      <input
        data-testid="search-input"
        placeholder={searchPlaceholder}
        value={query}
        onChange={(event) => onQueryChange(event.target.value)}
      />
      <p className="muted selected-folder">
        {selectedFolder ? `Folder: ${selectedFolder}` : 'Folder: notebook root'}
      </p>
      <nav className="notebook-tree" data-testid="file-index">
        {tree.length === 0 && <p className="muted">No matching pages or files.</p>}
        <TreeItems
          nodes={tree}
          depth={0}
          collapsed={collapsed}
          currentPageId={currentPageId}
          currentFilePath={currentFilePath}
          selectedFolder={selectedFolder}
          onToggle={(path) => {
            setCollapsed((prev) => {
              const next = new Set(prev)
              if (next.has(path)) next.delete(path)
              else next.add(path)
              return next
            })
          }}
          onSelectFolder={onSelectFolder}
          onOpenPage={onOpenPage}
          onOpenFile={onOpenFile}
          onUpload={onUpload}
          onDeleteFolder={onDeleteFolder}
        />
      </nav>
    </aside>
  )
}
