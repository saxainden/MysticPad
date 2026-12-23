import { describe, expect, it } from 'vitest'
import { makeAttachment } from '../src/lib/attachments'
import { classifyNotebookFile, defaultFolderForUpload, findFileByHref, markdownLinkForFile } from '../src/lib/files'
import { buildNotebookTree, collectNotebookFolders } from '../src/lib/notebookTree'
import type { WikiPage } from '../src/lib/types'

function page(title: string, filename: string): WikiPage {
  return { id: title, title, content: `# ${title}\n`, createdAt: 1, updatedAt: 1, filename }
}

describe('notebook files and nested tree', () => {
  it('classifies images, scripts, PDFs, and binaries', () => {
    expect(classifyNotebookFile(makeAttachment('photo.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47]), 'attachments/photo.png'))).toBe('image')
    expect(classifyNotebookFile(makeAttachment('deploy.sh', new TextEncoder().encode('echo hi\n'), 'files/deploy.sh'))).toBe('text')
    expect(classifyNotebookFile(makeAttachment('notes.json', new TextEncoder().encode('{"ok":true}'), 'files/notes.json'))).toBe('text')
    expect(classifyNotebookFile(makeAttachment('manual.pdf', new TextEncoder().encode('%PDF-1.4'), 'files/manual.pdf'))).toBe('pdf')
    expect(classifyNotebookFile(makeAttachment('archive.bin', new Uint8Array([0, 1, 2, 3, 4]), 'files/archive.bin'))).toBe('binary')
  })

  it('builds a nested sidebar tree of pages and files', () => {
    const pages = [page('Welcome', 'Welcome.md'), page('Field Notes', 'Projects/Research/Field Notes.md')]
    const files = [
      makeAttachment('analyze.py', new TextEncoder().encode('print(1)\n'), 'Projects/Research/analyze.py'),
      makeAttachment('hello.sh', new TextEncoder().encode('echo hi\n'), 'files/hello.sh'),
    ]
    const folders = collectNotebookFolders(pages, files, ['Projects', 'Projects/Research'])
    const tree = buildNotebookTree(pages, files, folders)
    const projects = tree.find((node) => node.type === 'folder' && node.path === 'Projects')
    expect(projects?.type).toBe('folder')
    if (projects?.type !== 'folder') throw new Error('missing Projects folder')
    const research = projects.children.find((node) => node.type === 'folder' && node.path === 'Projects/Research')
    expect(research?.type).toBe('folder')
    if (research?.type !== 'folder') throw new Error('missing Research folder')
    expect(research.children.some((node) => node.type === 'page' && node.page.title === 'Field Notes')).toBe(true)
    expect(research.children.some((node) => node.type === 'file' && node.path === 'Projects/Research/analyze.py')).toBe(true)
    expect(tree.some((node) => node.type === 'folder' && node.path === 'files')).toBe(true)
  })

  it('creates markdown links and resolves nested file hrefs', () => {
    const file = makeAttachment('analyze.py', new TextEncoder().encode('print(1)\n'), 'Projects/Research/analyze.py')
    expect(markdownLinkForFile(file)).toBe('[analyze.py](Projects/Research/analyze.py)')
    expect(findFileByHref('Projects/Research/analyze.py', [file])?.name).toBe('analyze.py')
    expect(defaultFolderForUpload('diagram.png', 'image/png')).toBe('attachments')
    expect(defaultFolderForUpload('deploy.sh', 'text/plain')).toBe('files')
  })
})
