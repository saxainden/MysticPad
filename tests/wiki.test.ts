import { describe, expect, it } from 'vitest'
import { applyAutoLinks, isInsideRanges, markdownCodeRanges, renderMarkdown } from '../src/lib/markdown'
import {
  backlinksFor,
  createPage,
  findPageByTitle,
  linkSelectionAndOpen,
  searchPages,
} from '../src/lib/wiki'
import type { WikiPage } from '../src/lib/types'

function page(title: string, content: string): WikiPage {
  return { id: title, title, content, createdAt: 1, updatedAt: 1 }
}

describe('wiki engine', () => {
  it('creates a page once and reuses an existing title', () => {
    const first = createPage([], 'Meeting Notes', '# Meeting Notes\n')
    expect(first.created).toBe(true)
    const second = createPage(first.pages, 'meeting notes')
    expect(second.created).toBe(false)
    expect(second.page.id).toBe(first.page.id)
  })

  it('links a selection to a new page and returns that page to open', () => {
    const welcome = page('Welcome', 'Talk about Project Atlas tomorrow.')
    const from = welcome.content.indexOf('Project Atlas')
    const to = from + 'Project Atlas'.length
    const result = linkSelectionAndOpen([welcome], welcome.id, from, to)
    expect(result).not.toBeNull()
    expect(result?.created).toBe(true)
    expect(result?.target.title).toBe('Project Atlas')
    expect(result?.source.content).toContain('[[Project Atlas]]')
    expect(findPageByTitle(result!.pages, 'Project Atlas')).toBeTruthy()
  })

  it('links a selection to an existing page instead of creating a duplicate', () => {
    const atlas = page('Project Atlas', '# Project Atlas\n')
    const welcome = page('Welcome', 'See Project Atlas for details.')
    const from = welcome.content.indexOf('Project Atlas')
    const result = linkSelectionAndOpen([welcome, atlas], welcome.id, from, from + 'Project Atlas'.length)
    expect(result?.created).toBe(false)
    expect(result?.target.id).toBe(atlas.id)
    expect(result?.pages.filter((item) => item.title.toLowerCase() === 'project atlas')).toHaveLength(1)
  })

  it('finds backlinks from wiki links and bare titles', () => {
    const atlas = page('Project Atlas', '# Project Atlas\n')
    const welcome = page('Welcome', 'Notes about [[Project Atlas]] live here.')
    const journal = page('Journal', 'Today I reviewed Project Atlas again.')
    const links = backlinksFor([atlas, welcome, journal], atlas)
    expect(links.map((item) => item.page.title).sort()).toEqual(['Journal', 'Welcome'])
  })

  it('auto-links existing page titles case-insensitively', () => {
    const pages = [page('Welcome', ''), page('Project Atlas', '')]
    const linked = applyAutoLinks('Open project atlas from Welcome.', pages, 'Notes')
    expect(linked).toContain('[[Project Atlas|project atlas]]')
    expect(linked).toContain('[[Welcome]]')
    const html = renderMarkdown('Open project atlas.', { pages, autoLink: true, currentTitle: 'Notes' })
    expect(html).toContain('data-wiki-title="Project Atlas"')
  })

  it('searches titles and page content', () => {
    const pages = [
      page('Welcome', 'Start here'),
      page('Recipes', 'A note about saffron rice'),
      page('Travel', 'Train times'),
    ]
    expect(searchPages(pages, 'saffron')[0]?.page.title).toBe('Recipes')
    expect(searchPages(pages, 'wel')[0]?.page.title).toBe('Welcome')
    expect(searchPages(pages, '')[0]?.snippet).not.toBe(searchPages(pages, '')[0]?.page.title)
  })

  it('treats inline and fenced code as non-rendered markdown ranges', () => {
    const source = 'See `![photo](attachments/photo.png)` and\n```\n![photo](attachments/photo.png)\n```\n![real](attachments/photo.png)'
    const ranges = markdownCodeRanges(source)
    expect(isInsideRanges(source.indexOf('![photo]'), ranges)).toBe(true)
    expect(isInsideRanges(source.lastIndexOf('![photo]'), ranges)).toBe(true)
    expect(isInsideRanges(source.indexOf('![real]'), ranges)).toBe(false)
  })
})
