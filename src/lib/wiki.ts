import { parentNotebookPath, uniquePagePath } from './filenames'
import { createId, now } from './ids'
import { pageNotebookPath, usedNotebookPaths } from './notebookTree'
import type { Backlink, SearchHit, WikiPage } from './types'

const WIKI_LINK = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g

export function normalizeTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim()
}

export function titlesEqual(a: string, b: string): boolean {
  return normalizeTitle(a).toLowerCase() === normalizeTitle(b).toLowerCase()
}

export function findPageByTitle(pages: WikiPage[], title: string): WikiPage | undefined {
  const needle = normalizeTitle(title)
  if (!needle) return undefined
  return pages.find((page) => titlesEqual(page.title, needle))
}

export function findPageById(pages: WikiPage[], id: string): WikiPage | undefined {
  return pages.find((page) => page.id === id)
}

export function sortPages(pages: WikiPage[]): WikiPage[] {
  return [...pages].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }))
}

export function createPage(
  pages: WikiPage[],
  title: string,
  content = '',
  folder = '',
): { pages: WikiPage[]; page: WikiPage; created: boolean } {
  const clean = normalizeTitle(title) || 'Untitled'
  const existing = findPageByTitle(pages, clean)
  if (existing) return { pages, page: existing, created: false }
  const stamp = now()
  const used = usedNotebookPaths(pages, [])
  const page: WikiPage = {
    id: createId(),
    title: clean,
    content,
    createdAt: stamp,
    updatedAt: stamp,
    filename: uniquePagePath(clean, folder, used),
  }
  return { pages: [...pages, page], page, created: true }
}

export function updatePageContent(pages: WikiPage[], id: string, content: string): WikiPage[] {
  const stamp = now()
  return pages.map((page) => (page.id === id ? { ...page, content, updatedAt: stamp } : page))
}

export function renamePage(pages: WikiPage[], id: string, title: string): WikiPage[] {
  const clean = normalizeTitle(title)
  if (!clean) return pages
  const clash = findPageByTitle(pages, clean)
  if (clash && clash.id !== id) return pages
  const stamp = now()
  return pages.map((page) => {
    if (page.id !== id) return page
    const folder = parentNotebookPath(pageNotebookPath(page))
    const used = usedNotebookPaths(
      pages.filter((item) => item.id !== id),
      [],
    )
    return { ...page, title: clean, filename: uniquePagePath(clean, folder, used), updatedAt: stamp }
  })
}

export function deletePage(pages: WikiPage[], id: string): WikiPage[] {
  return pages.filter((page) => page.id !== id)
}

export function wikiLinkFor(title: string, alias?: string): string {
  return alias && alias !== title ? `[[${title}|${alias}]]` : `[[${title}]]`
}

export function extractWikiLinks(content: string): string[] {
  const titles: string[] = []
  for (const match of content.matchAll(WIKI_LINK)) {
    titles.push(normalizeTitle(match[1]))
  }
  return titles
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isWordChar(ch: string | undefined): boolean {
  return !!ch && /[A-Za-z0-9_]/.test(ch)
}

export function contentMentionsTitle(content: string, title: string): boolean {
  if (extractWikiLinks(content).some((link) => titlesEqual(link, title))) return true
  const pattern = new RegExp(escapeRegExp(title), 'ig')
  let match: RegExpExecArray | null
  while ((match = pattern.exec(content))) {
    const before = content[match.index - 1]
    const after = content[match.index + match[0].length]
    if (!isWordChar(before) && !isWordChar(after)) return true
  }
  return false
}

export function backlinksFor(pages: WikiPage[], page: WikiPage): Backlink[] {
  return pages
    .filter((candidate) => candidate.id !== page.id && contentMentionsTitle(candidate.content, page.title))
    .map((candidate) => ({
      page: candidate,
      snippet: snippetAround(candidate.content, page.title),
    }))
}

export function snippetAround(content: string, query: string, radius = 72): string {
  const idx = content.toLowerCase().indexOf(query.toLowerCase())
  if (idx === -1) return content.replace(/\s+/g, ' ').trim().slice(0, radius * 2)
  const start = Math.max(0, idx - radius)
  const end = Math.min(content.length, idx + query.length + radius)
  const prefix = start > 0 ? '…' : ''
  const suffix = end < content.length ? '…' : ''
  return `${prefix}${content.slice(start, end).replace(/\s+/g, ' ').trim()}${suffix}`
}

export function searchPages(pages: WikiPage[], query: string): SearchHit[] {
  const q = query.trim().toLowerCase()
  if (!q) {
    return sortPages(pages).map((page) => ({
      page,
      score: 0,
      snippet: snippetAround(page.content, page.title),
    }))
  }
  const hits: SearchHit[] = []
  for (const page of pages) {
    const title = page.title.toLowerCase()
    const content = page.content.toLowerCase()
    let score = 0
    if (title === q) score += 100
    else if (title.startsWith(q)) score += 70
    else if (title.includes(q)) score += 50
    if (content.includes(q)) score += 20
    if (score > 0) {
      hits.push({
        page,
        score,
        snippet: title.includes(q) ? snippetAround(page.content, page.title) : snippetAround(page.content, query),
      })
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.page.title.localeCompare(b.page.title))
}

export function wordRangeAt(content: string, pos: number): { from: number; to: number } | null {
  if (!content) return null
  let from = Math.max(0, Math.min(pos, content.length))
  let to = from
  while (from > 0 && /[^\s[\](){}]/.test(content[from - 1] ?? '')) from -= 1
  while (to < content.length && /[^\s[\](){}]/.test(content[to] ?? '')) to += 1
  if (from === to) return null
  return { from, to }
}

export function selectionOrWord(
  content: string,
  from: number,
  to: number,
): { from: number; to: number; text: string } | null {
  if (from !== to) {
    const start = Math.min(from, to)
    const end = Math.max(from, to)
    const text = content.slice(start, end)
    if (!normalizeTitle(text)) return null
    return { from: start, to: end, text }
  }
  const range = wordRangeAt(content, from)
  if (!range) return null
  return { ...range, text: content.slice(range.from, range.to) }
}

export interface LinkSelectionResult {
  pages: WikiPage[]
  source: WikiPage
  target: WikiPage
  created: boolean
  from: number
  to: number
}

export function linkSelectionAndOpen(
  pages: WikiPage[],
  sourceId: string,
  from: number,
  to: number,
  folder = '',
): LinkSelectionResult | null {
  const source = findPageById(pages, sourceId)
  if (!source) return null
  const selection = selectionOrWord(source.content, from, to)
  if (!selection) return null

  let selected = normalizeTitle(selection.text)
  const wrapped = selected.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/)
  if (wrapped) selected = normalizeTitle(wrapped[1])
  if (!selected) return null

  const ensured = createPage(pages, selected, `# ${selected}\n\n`, folder)
  const linkText = wikiLinkFor(ensured.page.title, wrapped ? undefined : selection.text.trim())
  const nextContent =
    source.content.slice(0, selection.from) + linkText + source.content.slice(selection.to)
  const updatedPages = updatePageContent(ensured.pages, source.id, nextContent)
  const updatedSource = findPageById(updatedPages, source.id)!
  return {
    pages: updatedPages,
    source: updatedSource,
    target: ensured.page,
    created: ensured.created,
    from: selection.from,
    to: selection.from + linkText.length,
  }
}

export function pageTitlesLongestFirst(pages: WikiPage[]): string[] {
  return [...new Set(pages.map((page) => page.title))].sort((a, b) => b.length - a.length)
}
