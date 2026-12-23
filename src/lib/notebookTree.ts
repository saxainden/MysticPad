import type { NotebookAttachment } from './attachments'
import { notebookFilePath } from './files'
import {
  ancestorFolders,
  joinNotebookPath,
  normalizeNotebookPath,
  notebookBasename,
  titleToFilename,
} from './filenames'
import type { WikiPage } from './types'

export type TreeNode = FolderNode | PageNode | FileNode

export interface FolderNode {
  type: 'folder'
  name: string
  path: string
  children: TreeNode[]
}

export interface PageNode {
  type: 'page'
  name: string
  path: string
  page: WikiPage
}

export interface FileNode {
  type: 'file'
  name: string
  path: string
  file: NotebookAttachment
}

export const DEFAULT_NOTEBOOK_FOLDERS = ['attachments', 'files']

export function pageNotebookPath(page: WikiPage): string {
  return normalizeNotebookPath(page.filename || titleToFilename(page.title))
}

export function collectNotebookFolders(
  pages: WikiPage[],
  files: NotebookAttachment[],
  extraFolders: string[] = [],
): string[] {
  const folders = new Set<string>([...DEFAULT_NOTEBOOK_FOLDERS, ...extraFolders.map(normalizeNotebookPath)])
  for (const page of pages) {
    for (const folder of ancestorFolders(pageNotebookPath(page))) folders.add(folder)
  }
  for (const file of files) {
    for (const folder of ancestorFolders(notebookFilePath(file))) folders.add(folder)
  }
  for (const folder of [...folders]) {
    for (const parent of ancestorFolders(`${folder}/_`)) folders.add(parent)
  }
  return [...folders].filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
}

function sortNodes(nodes: TreeNode[]): TreeNode[] {
  return [...nodes].sort((a, b) => {
    if (a.type === 'folder' && b.type !== 'folder') return -1
    if (a.type !== 'folder' && b.type === 'folder') return 1
    return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  })
}

export function buildNotebookTree(
  pages: WikiPage[],
  files: NotebookAttachment[],
  extraFolders: string[] = [],
): TreeNode[] {
  const folders = collectNotebookFolders(pages, files, extraFolders)
  const folderNodes = new Map<string, FolderNode>()
  const roots: TreeNode[] = []

  const ensureFolder = (path: string): FolderNode => {
    const normalized = normalizeNotebookPath(path)
    const existing = folderNodes.get(normalized)
    if (existing) return existing
    const node: FolderNode = {
      type: 'folder',
      name: notebookBasename(normalized),
      path: normalized,
      children: [],
    }
    folderNodes.set(normalized, node)
    const parent = normalized.includes('/') ? normalized.slice(0, normalized.lastIndexOf('/')) : ''
    if (parent) ensureFolder(parent).children.push(node)
    else roots.push(node)
    return node
  }

  for (const folder of folders) ensureFolder(folder)

  const place = (path: string, node: TreeNode) => {
    const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
    if (parent) ensureFolder(parent).children.push(node)
    else roots.push(node)
  }

  for (const page of pages) {
    const path = pageNotebookPath(page)
    place(path, {
      type: 'page',
      name: page.title,
      path,
      page,
    })
  }

  for (const file of files) {
    const path = notebookFilePath(file)
    place(path, {
      type: 'file',
      name: file.name || notebookBasename(path),
      path,
      file,
    })
  }

  const sortTree = (nodes: TreeNode[]): TreeNode[] =>
    sortNodes(nodes).map((node) =>
      node.type === 'folder' ? { ...node, children: sortTree(node.children) } : node,
    )

  return sortTree(roots)
}

export function filterNotebookTree(nodes: TreeNode[], query: string): TreeNode[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return nodes

  const visit = (node: TreeNode): TreeNode | null => {
    if (node.type === 'folder') {
      const children = node.children.map(visit).filter((child): child is TreeNode => child !== null)
      if (node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle) || children.length > 0) {
        return { ...node, children }
      }
      return null
    }
    if (node.type === 'page') {
      const haystack = `${node.page.title}\n${node.path}\n${node.page.content}`.toLowerCase()
      return haystack.includes(needle) ? node : null
    }
    return `${node.name}\n${node.path}`.toLowerCase().includes(needle) ? node : null
  }

  return nodes.map(visit).filter((node): node is TreeNode => node !== null)
}

export function usedNotebookPaths(pages: WikiPage[], files: NotebookAttachment[]): Set<string> {
  const used = new Set<string>()
  for (const page of pages) used.add(pageNotebookPath(page).toLowerCase())
  for (const file of files) used.add(notebookFilePath(file).toLowerCase())
  return used
}

export function folderContainsPath(folder: string, path: string): boolean {
  const normalizedFolder = normalizeNotebookPath(folder)
  const normalizedPath = normalizeNotebookPath(path)
  return normalizedPath === normalizedFolder || normalizedPath.startsWith(`${normalizedFolder}/`)
}

export function childFolderPath(parent: string, name: string): string {
  return joinNotebookPath(parent, name)
}
