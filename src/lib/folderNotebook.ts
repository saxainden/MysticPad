import { isConflictFilename, relatedTitleFromConflict } from './conflicts'
import {
  isIgnoredNotebookPath,
  isMarkdownFilename,
  normalizeNotebookPath,
  uniqueFilename,
} from './filenames'
import { parseMarkdownFile, serializeMarkdownFile, titleFromFilename } from './frontmatter'
import { createId } from './ids'
import type { ConflictFile, NotebookSnapshot, WikiPage } from './types'
import { DEFAULT_SETTINGS } from './types'

export interface FolderFile {
  path: string
  content: string
}

export function pagesFromMarkdownFiles(files: FolderFile[]): {
  pages: WikiPage[]
  conflicts: ConflictFile[]
} {
  const pages: WikiPage[] = []
  const conflicts: ConflictFile[] = []
  for (const file of files) {
    const rel = normalizeNotebookPath(file.path)
    if (!rel || isIgnoredNotebookPath(rel) || !isMarkdownFilename(rel)) continue
    if (isConflictFilename(rel)) {
      conflicts.push({
        filename: rel,
        relatedTitle: relatedTitleFromConflict(rel),
        content: file.content,
      })
      continue
    }
    const parsed = parseMarkdownFile(file.content)
    const created = parsed.frontmatter.created ? Date.parse(parsed.frontmatter.created) : Date.now()
    const updated = parsed.frontmatter.updated ? Date.parse(parsed.frontmatter.updated) : created
    pages.push({
      id: parsed.frontmatter.id || createId(),
      title: parsed.frontmatter.title || titleFromFilename(rel),
      content: parsed.body,
      createdAt: Number.isFinite(created) ? created : Date.now(),
      updatedAt: Number.isFinite(updated) ? updated : Date.now(),
      filename: rel,
    })
  }
  return { pages, conflicts }
}

export function markdownFilesFromPages(pages: WikiPage[]): FolderFile[] {
  const used = new Set<string>()
  return pages.map((page) => {
    const filename =
      page.filename && !used.has(normalizeNotebookPath(page.filename).toLowerCase())
        ? (used.add(normalizeNotebookPath(page.filename).toLowerCase()), normalizeNotebookPath(page.filename))
        : uniqueFilename(page.title, used)
    return {
      path: filename,
      content: serializeMarkdownFile({
        title: page.title,
        id: page.id,
        createdAt: page.createdAt,
        updatedAt: page.updatedAt,
        content: page.content,
      }),
    }
  })
}

export function emptyFolderSnapshot(name = 'Notebook'): NotebookSnapshot {
  return { name, pages: [], settings: { ...DEFAULT_SETTINGS }, conflicts: [], folders: [] }
}
