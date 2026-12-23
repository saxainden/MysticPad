export interface Frontmatter {
  title?: string
  id?: string
  created?: string
  updated?: string
  [key: string]: string | undefined
}

export interface ParsedMarkdownFile {
  frontmatter: Frontmatter
  body: string
}

const FENCE = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

export function parseMarkdownFile(raw: string): ParsedMarkdownFile {
  const match = raw.match(FENCE)
  if (!match) {
    return { frontmatter: {}, body: raw }
  }
  const frontmatter: Frontmatter = {}
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    let value = line.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) frontmatter[key] = value
  }
  return { frontmatter, body: raw.slice(match[0].length) }
}

function quoteIfNeeded(value: string): string {
  if (/[:#{}[\],&*?]|^\s|\s$/.test(value)) {
    return JSON.stringify(value)
  }
  return value
}

export function serializeMarkdownFile(options: {
  title: string
  id: string
  createdAt: number
  updatedAt: number
  content: string
}): string {
  const created = new Date(options.createdAt).toISOString()
  const updated = new Date(options.updatedAt).toISOString()
  const body = options.content.replace(/^\uFEFF/, '')
  return [
    '---',
    `title: ${quoteIfNeeded(options.title)}`,
    `id: ${options.id}`,
    `created: ${created}`,
    `updated: ${updated}`,
    '---',
    '',
    body.endsWith('\n') || body.length === 0 ? body : `${body}\n`,
  ].join('\n')
}

export function titleFromFilename(filename: string): string {
  return filename.replace(/\.md$/i, '').replace(/\\/g, '/').split('/').pop() ?? filename
}
