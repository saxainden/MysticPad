import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'
import { isConflictFilename, relatedTitleFromConflict } from '../src/lib/conflicts'
import { markdownFilesFromPages, pagesFromMarkdownFiles } from '../src/lib/folderNotebook'
import { parseMarkdownFile, serializeMarkdownFile } from '../src/lib/frontmatter'

const require = createRequire(import.meta.url)
const notebook = require('../electron/notebook.cjs') as {
  loadNotebook: (folder: string) => {
    pages: Array<{ title: string; filename: string }>
    attachments: Array<{ path: string; name: string }>
    folders: string[]
  }
  savePage: (folder: string, page: Record<string, unknown>) => { filename: string }
  saveAttachment: (folder: string, attachment: { name: string; path: string; data: Uint8Array }) => void
  createFolder: (folder: string, rel: string) => void
}

describe('sync-friendly notebook folder', () => {
  it('round-trips YAML frontmatter and page bodies', () => {
    const raw = serializeMarkdownFile({
      title: 'Project Atlas',
      id: 'abc',
      createdAt: Date.parse('2026-01-02T00:00:00.000Z'),
      updatedAt: Date.parse('2026-01-03T00:00:00.000Z'),
      content: 'Hello [[Welcome]]\n',
    })
    const parsed = parseMarkdownFile(raw)
    expect(parsed.frontmatter.title).toBe('Project Atlas')
    expect(parsed.body).toContain('Hello [[Welcome]]')
  })

  it('loads ordinary markdown files and isolates Dropbox conflict copies', () => {
    const { pages, conflicts } = pagesFromMarkdownFiles([
      {
        path: 'Welcome.md',
        content: serializeMarkdownFile({
          title: 'Welcome',
          id: '1',
          createdAt: 1,
          updatedAt: 1,
          content: 'Home\n',
        }),
      },
      {
        path: 'Welcome (conflicted copy 2026-12-23).md',
        content: 'conflicted text',
      },
    ])
    expect(pages).toHaveLength(1)
    expect(pages[0]?.title).toBe('Welcome')
    expect(conflicts).toHaveLength(1)
    expect(isConflictFilename(conflicts[0]!.filename)).toBe(true)
    expect(relatedTitleFromConflict(conflicts[0]!.filename)).toBe('Welcome')
  })

  it('writes one markdown file per page and keeps nested paths', () => {
    const files = markdownFilesFromPages([
      { id: '1', title: 'Welcome', content: 'Hi\n', createdAt: 1, updatedAt: 1 },
      { id: '2', title: 'Using Folders', content: 'Nested\n', createdAt: 1, updatedAt: 1, filename: 'Guides/Using Folders.md' },
    ])
    expect(files[0]?.path).toBe('Welcome.md')
    expect(files[1]?.path).toBe('Guides/Using Folders.md')
    const loaded = pagesFromMarkdownFiles(files)
    expect(loaded.pages.find((page) => page.title === 'Using Folders')?.filename).toBe('Guides/Using Folders.md')
  })

  it('stores nested pages, folders, and files on disk', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mysticpad-'))
    try {
      notebook.createFolder(dir, 'Projects/Research')
      notebook.savePage(dir, {
        id: 'nested',
        title: 'Field Notes',
        content: '# Field Notes\n',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        filename: 'Projects/Research/Field Notes.md',
      })
      notebook.saveAttachment(dir, {
        name: 'analyze.py',
        path: 'Projects/Research/analyze.py',
        data: new TextEncoder().encode('print("ok")\n'),
      })
      const loaded = notebook.loadNotebook(dir)
      expect(loaded.folders).toEqual(expect.arrayContaining(['attachments', 'files', 'Projects', 'Projects/Research']))
      expect(loaded.pages.some((page) => page.filename === 'Projects/Research/Field Notes.md')).toBe(true)
      expect(loaded.attachments.some((file) => file.path === 'Projects/Research/analyze.py')).toBe(true)
      expect(readFileSync(join(dir, 'Projects/Research/analyze.py'), 'utf8')).toContain('print("ok")')
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
