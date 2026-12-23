import { looksLikeUtf8Text, mimeFromName, sniffImage, utf8Decode } from './bytes'
import type { NotebookAttachment } from './attachments'
import {
  joinNotebookPath,
  normalizeNotebookPath,
  notebookBasename,
  parentNotebookPath,
} from './filenames'

export type NotebookFileKind = 'image' | 'text' | 'pdf' | 'binary'

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'sh',
  'bash',
  'zsh',
  'py',
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'json',
  'css',
  'html',
  'htm',
  'xml',
  'yml',
  'yaml',
  'toml',
  'csv',
  'ini',
  'cfg',
  'conf',
  'env',
  'sql',
  'rs',
  'go',
  'rb',
  'php',
  'java',
  'c',
  'h',
  'cpp',
  'hpp',
])

export function notebookFilePath(file: NotebookAttachment): string {
  return normalizeNotebookPath(file.path ?? `attachments/${file.name}`)
}

export function fileExtension(name: string): string {
  const base = notebookBasename(name)
  const dot = base.lastIndexOf('.')
  return dot >= 0 ? base.slice(dot + 1).toLowerCase() : ''
}

export function classifyNotebookFile(file: NotebookAttachment): NotebookFileKind {
  const mime = file.mime || mimeFromName(file.name)
  if (mime.startsWith('image/') || sniffImage(file.data)?.mime.startsWith('image/')) return 'image'
  if (mime === 'application/pdf' || fileExtension(file.name) === 'pdf' || sniffImage(file.data)?.mime === 'application/pdf') {
    return 'pdf'
  }
  if (mime.startsWith('text/') || mime === 'application/json' || mime === 'application/javascript') return 'text'
  if (TEXT_EXTENSIONS.has(fileExtension(file.name))) return 'text'
  if (looksLikeUtf8Text(file.data) && file.data.length < 2_000_000) return 'text'
  return 'binary'
}

export function decodeNotebookText(file: NotebookAttachment): string {
  return utf8Decode(file.data)
}

export function encodeNotebookText(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

export function folderOf(path: string): string {
  return parentNotebookPath(path)
}

export function groupFilesByFolder(files: NotebookAttachment[]): Array<{ folder: string; files: NotebookAttachment[] }> {
  const groups = new Map<string, NotebookAttachment[]>()
  for (const file of files) {
    const folder = folderOf(notebookFilePath(file)) || 'files'
    const list = groups.get(folder) ?? []
    list.push(file)
    groups.set(folder, list)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, grouped]) => ({
      folder,
      files: grouped.sort((a, b) => notebookFilePath(a).localeCompare(notebookFilePath(b))),
    }))
}

export function markdownLinkForFile(file: NotebookAttachment): string {
  const path = notebookFilePath(file)
  return classifyNotebookFile(file) === 'image' ? `![${file.name}](${path})` : `[${file.name}](${path})`
}

export function isExternalHref(href: string): boolean {
  return /^(https?:|mailto:|blob:|data:|\/\/|#)/i.test(href.trim())
}

export function isNotebookFileHref(href: string): boolean {
  const clean = href.trim().replace(/^\.\//, '')
  if (!clean || isExternalHref(clean)) return false
  if (clean.startsWith('attachments/') || clean.startsWith('files/')) return true
  if (clean.includes('/') || clean.startsWith('../')) return true
  return /\.[A-Za-z0-9]{1,8}$/.test(clean)
}

export function sanitizeNotebookRelPath(rel: string): string {
  return normalizeNotebookPath(rel)
}

export function defaultFolderForUpload(fileName: string, mime: string): 'attachments' | 'files' {
  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'tif', 'tiff', 'svg'].includes(fileExtension(fileName))) {
    return 'attachments'
  }
  return 'files'
}

export function resolveNotebookHref(href: string, fromFile?: string): string[] {
  const raw = href.trim().split('#')[0]?.split('?')[0] ?? ''
  if (!raw || isExternalHref(raw)) return []
  const candidates = new Set<string>()
  const cleaned = raw.replace(/\\/g, '/')
  candidates.add(normalizeNotebookPath(cleaned.replace(/^\.\//, '')))
  if (fromFile) {
    const base = parentNotebookPath(fromFile)
    candidates.add(normalizeNotebookPath(joinNotebookPath(base, cleaned)))
  }
  if (!cleaned.includes('/')) {
    candidates.add(normalizeNotebookPath(`attachments/${cleaned}`))
    candidates.add(normalizeNotebookPath(`files/${cleaned}`))
  }
  return [...candidates].filter(Boolean)
}

export function findFileByHref(
  href: string,
  files: NotebookAttachment[],
  fromFile?: string,
): NotebookAttachment | undefined {
  const candidates = resolveNotebookHref(href, fromFile)
  for (const candidate of candidates) {
    const match = files.find((file) => notebookFilePath(file).toLowerCase() === candidate.toLowerCase())
    if (match) return match
  }
  const base = notebookBasename(href).toLowerCase()
  const named = files.filter((file) => file.name.toLowerCase() === base)
  return named.length === 1 ? named[0] : undefined
}
