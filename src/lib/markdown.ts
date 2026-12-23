import MarkdownIt from 'markdown-it'
import { findPageByTitle, pageTitlesLongestFirst, titlesEqual } from './wiki'
import { isNotebookFileHref } from './files'
import type { WikiPage } from './types'

export interface RenderOptions {
  pages: WikiPage[]
  autoLink: boolean
  currentTitle?: string
  resolveAttachment?: (src: string) => string
}

const WIKI_LINK = /\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function protectSegments(source: string): { text: string; slots: string[] } {
  const slots: string[] = []
  const stash = (value: string) => {
    const token = `@@SLOT${slots.length}@@`
    slots.push(value)
    return token
  }
  let text = source
  text = text.replace(/```[\s\S]*?```/g, (block) => stash(block))
  text = text.replace(/`[^`]+`/g, (block) => stash(block))
  text = text.replace(/!\[[^\]]*]\([^)]+\)/g, (block) => stash(block))
  text = text.replace(/\[[^\]]+]\([^)]+\)/g, (block) => stash(block))
  text = text.replace(WIKI_LINK, (block) => stash(block))
  return { text, slots }
}

function restoreSegments(text: string, slots: string[]): string {
  return text.replace(/@@SLOT(\d+)@@/g, (_, idx: string) => slots[Number(idx)] ?? '')
}

export function applyAutoLinks(source: string, pages: WikiPage[], currentTitle?: string): string {
  const { text, slots } = protectSegments(source)
  let next = text
  for (const title of pageTitlesLongestFirst(pages)) {
    if (currentTitle && titlesEqual(title, currentTitle)) continue
    const pattern = new RegExp(`(^|[^A-Za-z0-9_\\[])(${escapeRegExp(title)})(?![A-Za-z0-9_\\]])`, 'gi')
    next = next.replace(pattern, (_all, prefix: string, matched: string) => {
      return matched === title ? `${prefix}[[${title}]]` : `${prefix}[[${title}|${matched}]]`
    })
  }
  return restoreSegments(next, slots)
}

function wikiAnchor(title: string, label: string, pages: WikiPage[]): string {
  const target = findPageByTitle(pages, title)
  const missing = target ? '' : ' missing'
  const id = target?.id ?? ''
  return `<a href="#/page/${encodeURIComponent(title)}" class="wiki-link${missing}" data-wiki-title="${escapeHtml(title)}" data-page-id="${escapeHtml(id)}">${escapeHtml(label)}</a>`
}

export function renderMarkdown(source: string, options: RenderOptions): string {
  const prepared = options.autoLink
    ? applyAutoLinks(source, options.pages, options.currentTitle)
    : source

  const md = new MarkdownIt({
    html: false,
    linkify: true,
    breaks: true,
  })

  md.inline.ruler.before('link', 'wikilink', (state, silent) => {
    const start = state.pos
    if (state.src.charCodeAt(start) !== 0x5b || state.src.charCodeAt(start + 1) !== 0x5b) {
      return false
    }
    const match = state.src.slice(start).match(/^\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/)
    if (!match) return false
    if (!silent) {
      const token = state.push('html_inline', '', 0)
      const title = match[1].trim()
      const label = (match[2] ?? match[1]).trim()
      token.content = wikiAnchor(title, label, options.pages)
    }
    state.pos += match[0].length
    return true
  })

  const defaultLinkOpen = md.renderer.rules.link_open
  md.renderer.rules.link_open = (tokens, idx, renderOptions, env, self) => {
    const token = tokens[idx]
    const href = String(token.attrGet('href') ?? '')
    if (isNotebookFileHref(href)) {
      token.attrJoin('class', 'notebook-file')
      token.attrSet('data-file-href', href.replace(/^\.\//, ''))
    }
    if (defaultLinkOpen) return defaultLinkOpen(tokens, idx, renderOptions, env, self)
    return self.renderToken(tokens, idx, renderOptions)
  }

  const defaultImage = md.renderer.rules.image
  md.renderer.rules.image = (tokens, idx, renderOptions, env, self) => {
    const token = tokens[idx]
    const src = String(token.attrGet('src') ?? '')
    if (options.resolveAttachment) {
      token.attrSet('src', options.resolveAttachment(src))
    }
    token.attrJoin('class', 'md-image')
    token.attrSet('loading', 'lazy')
    if (defaultImage) return defaultImage(tokens, idx, renderOptions, env, self)
    return self.renderToken(tokens, idx, renderOptions)
  }

  return md.render(prepared)
}

export function firstHeadingOrTitle(content: string, fallback: string): string {
  const match = content.match(/^#\s+(.+)$/m)
  return match ? match[1].trim() : fallback
}

export function markdownCodeRanges(source: string): Array<{ from: number; to: number }> {
  const ranges: Array<{ from: number; to: number }> = []
  for (const match of source.matchAll(/```[\s\S]*?```/g)) {
    const from = match.index ?? 0
    ranges.push({ from, to: from + match[0].length })
  }
  for (const match of source.matchAll(/`[^`]+`/g)) {
    const from = match.index ?? 0
    if (ranges.some((range) => from >= range.from && from < range.to)) continue
    ranges.push({ from, to: from + match[0].length })
  }
  return ranges
}

export function isInsideRanges(index: number, ranges: Array<{ from: number; to: number }>): boolean {
  return ranges.some((range) => index >= range.from && index < range.to)
}
