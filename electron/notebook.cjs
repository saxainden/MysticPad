const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const CONFLICT_PATTERNS = [
  /\(.*conflicted copy.*\)/i,
  /\(.*conflict.*\)/i,
  /conflicted copy/i,
  /\.sync-conflict-/i,
  /_conflict-/i,
]

function isConflictFilename(filename) {
  const base = filename.replace(/\\/g, '/').split('/').pop()
  return CONFLICT_PATTERNS.some((pattern) => pattern.test(base))
}

function relatedTitleFromConflict(filename) {
  const base = (filename.replace(/\\/g, '/').split('/').pop() || filename).replace(/\.md$/i, '')
  return base
    .replace(/\s*\(.*conflicted copy.*\)\s*/i, '')
    .replace(/\s*\(.*conflict.*\)\s*/i, '')
    .replace(/\.sync-conflict-.*$/i, '')
    .replace(/_conflict-.*$/i, '')
    .trim()
}

function isIgnored(name) {
  const lower = name.toLowerCase()
  return (
    name.startsWith('.') ||
    lower.endsWith('.tmp') ||
    lower.endsWith('.dropbox') ||
    lower === 'desktop.ini' ||
    lower === 'thumbs.db' ||
    lower.startsWith('~')
  )
}

function parseMarkdownFile(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/)
  if (!match) return { frontmatter: {}, body: raw }
  const frontmatter = {}
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':')
    if (idx === -1) continue
    const key = line.slice(0, idx).trim()
    let value = line.slice(idx + 1).trim()
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1)
    }
    if (key) frontmatter[key] = value
  }
  return { frontmatter, body: raw.slice(match[0].length) }
}

function serializeMarkdownFile(page) {
  const quote = (value) => (/[:#{}[\],&*?]|^\s|\s$/.test(value) ? JSON.stringify(value) : value)
  const body = page.content.endsWith('\n') || page.content.length === 0 ? page.content : `${page.content}\n`
  return [
    '---',
    `title: ${quote(page.title)}`,
    `id: ${page.id}`,
    `created: ${new Date(page.createdAt).toISOString()}`,
    `updated: ${new Date(page.updatedAt).toISOString()}`,
    '---',
    '',
    body,
  ].join('\n')
}

function titleToFilename(title) {
  const cleaned = Array.from(title.trim(), (ch) => {
    const code = ch.charCodeAt(0)
    if (code < 32 || '<>:"/\\|?*'.includes(ch)) return '-'
    return ch
  }).join('').replace(/\s+/g, ' ').replace(/[. ]+$/g, '')
  return `${(cleaned || 'Untitled').slice(0, 120)}.md`
}

function uniqueFilename(title, used, folder = '') {
  const initialName = titleToFilename(title)
  const initial = folder ? `${folder}/${initialName}` : initialName
  if (!used.has(initial.toLowerCase())) {
    used.add(initial.toLowerCase())
    return initial
  }
  const stem = initialName.replace(/\.md$/i, '')
  let i = 2
  while (true) {
    const name = `${stem} ${i}.md`
    const next = folder ? `${folder}/${name}` : name
    if (!used.has(next.toLowerCase())) {
      used.add(next.toLowerCase())
      return next
    }
    i += 1
  }
}

function mimeFromName(name) {
  const ext = name.split('.').pop()?.toLowerCase()
  switch (ext) {
    case 'png':
      return 'image/png'
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg'
    case 'gif':
      return 'image/gif'
    case 'webp':
      return 'image/webp'
    case 'bmp':
      return 'image/bmp'
    case 'tif':
    case 'tiff':
      return 'image/tiff'
    case 'svg':
      return 'image/svg+xml'
    case 'pdf':
      return 'application/pdf'
    case 'txt':
    case 'md':
    case 'py':
    case 'sh':
    case 'yml':
    case 'yaml':
      return 'text/plain'
    case 'json':
      return 'application/json'
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'text/javascript'
    case 'css':
      return 'text/css'
    case 'html':
    case 'htm':
      return 'text/html'
    case 'csv':
      return 'text/csv'
    case 'xml':
      return 'application/xml'
    default:
      return 'application/octet-stream'
  }
}

function atomicWrite(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true })
  const tmp = `${filePath}.${process.pid}.tmp`
  fs.writeFileSync(tmp, data)
  fs.renameSync(tmp, filePath)
}

function ensureNotebook(folder) {
  fs.mkdirSync(folder, { recursive: true })
  fs.mkdirSync(path.join(folder, 'attachments'), { recursive: true })
  fs.mkdirSync(path.join(folder, 'files'), { recursive: true })
}

function safeRelPath(rel) {
  return String(rel || '')
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/')
}

function resolveInside(folder, rel) {
  const safe = safeRelPath(rel)
  const root = path.resolve(folder)
  const full = path.resolve(folder, safe)
  if (full !== root && !full.startsWith(root + path.sep)) {
    throw new Error('Path escapes notebook folder')
  }
  return { safe, full }
}

function parentRel(rel) {
  const normalized = safeRelPath(rel)
  const idx = normalized.lastIndexOf('/')
  return idx === -1 ? '' : normalized.slice(0, idx)
}

function walkNotebook(folder, prefix = '') {
  const pages = []
  const conflicts = []
  const attachments = []
  const folders = []
  if (!fs.existsSync(folder)) return { pages, conflicts, attachments, folders }

  for (const name of fs.readdirSync(folder)) {
    if (isIgnored(name)) continue
    const full = path.join(folder, name)
    const rel = prefix ? `${prefix}/${name}` : name
    const stat = fs.statSync(full)
    if (stat.isDirectory()) {
      folders.push(rel)
      const nested = walkNotebook(full, rel)
      pages.push(...nested.pages)
      conflicts.push(...nested.conflicts)
      attachments.push(...nested.attachments)
      folders.push(...nested.folders)
      continue
    }
    if (!stat.isFile()) continue
    if (name.toLowerCase().endsWith('.md')) {
      const raw = fs.readFileSync(full, 'utf8')
      if (isConflictFilename(name)) {
        conflicts.push({
          filename: rel,
          relatedTitle: relatedTitleFromConflict(name),
          content: raw,
        })
        continue
      }
      const parsed = parseMarkdownFile(raw)
      const created = parsed.frontmatter.created ? Date.parse(parsed.frontmatter.created) : Date.now()
      const updated = parsed.frontmatter.updated ? Date.parse(parsed.frontmatter.updated) : created
      pages.push({
        id: parsed.frontmatter.id || crypto.randomUUID(),
        title: parsed.frontmatter.title || name.replace(/\.md$/i, ''),
        content: parsed.body,
        createdAt: Number.isFinite(created) ? created : Date.now(),
        updatedAt: Number.isFinite(updated) ? updated : Date.now(),
        filename: rel,
      })
      continue
    }
    attachments.push({
      name,
      path: rel,
      mime: mimeFromName(name),
      data: new Uint8Array(fs.readFileSync(full)),
    })
  }

  return { pages, conflicts, attachments, folders }
}

function starterPages() {
  const now = Date.now()
  return [
    {
      id: crypto.randomUUID(),
      title: 'Welcome',
      createdAt: now,
      updatedAt: now,
      filename: 'Welcome.md',
      content: `# Welcome to MysticPad

MysticPad is a Markdown personal wiki. Select any word or phrase and press Ctrl/Cmd+L to create a linked page and open it immediately.

This notebook is a folder of Markdown files, so it can live in Dropbox or Google Drive. Nested folders in the sidebar match real subdirectories on disk.

Open Help with the ? button or F1 for shortcuts, files, import, and sync.
`,
    },
    {
      id: crypto.randomUUID(),
      title: 'Select to Link',
      createdAt: now,
      updatedAt: now,
      filename: 'Select to Link.md',
      content: `# Select to Link

Select **Welcome** and press Ctrl/Cmd+L to jump back.
`,
    },
    {
      id: crypto.randomUUID(),
      title: 'Using Folders',
      createdAt: now,
      updatedAt: now,
      filename: 'Guides/Using Folders.md',
      content: `# Using Folders

Create nested folders from the sidebar. Pages, scripts, images, and other files live in those folders and sync with Dropbox or Google Drive.

Try the sample script [hello.sh](files/hello.sh).
`,
    },
  ]
}

function writeStarterExtras(folder) {
  fs.mkdirSync(path.join(folder, 'Guides'), { recursive: true })
  const script = `#!/bin/sh
echo "Hello from MysticPad"
`
  atomicWrite(path.join(folder, 'files', 'hello.sh'), script)
}

function loadNotebook(folder) {
  ensureNotebook(folder)
  let walked = walkNotebook(folder)
  if (walked.pages.length === 0) {
    const used = new Set()
    for (const page of starterPages()) {
      const filename = page.filename || uniqueFilename(page.title, used, parentRel(page.filename || ''))
      used.add(filename.toLowerCase())
      page.filename = filename
      atomicWrite(path.join(folder, filename), serializeMarkdownFile(page))
    }
    writeStarterExtras(folder)
    walked = walkNotebook(folder)
  }

  return {
    name: path.basename(folder),
    path: folder,
    pages: walked.pages,
    conflicts: walked.conflicts,
    attachments: walked.attachments,
    folders: walked.folders,
    settings: { autoLink: true, theme: 'system', viewMode: 'split' },
  }
}

function collectUsedPaths(folder) {
  const walked = walkNotebook(folder)
  const used = new Set()
  for (const page of walked.pages) used.add(page.filename.toLowerCase())
  for (const conflict of walked.conflicts) used.add(conflict.filename.toLowerCase())
  for (const file of walked.attachments) used.add(file.path.toLowerCase())
  return used
}

function savePage(folder, page) {
  ensureNotebook(folder)
  const used = collectUsedPaths(folder)
  if (page.filename) used.delete(page.filename.toLowerCase())
  const dir = parentRel(page.filename || '')
  let filename = page.filename ? safeRelPath(page.filename) : uniqueFilename(page.title, used, dir)
  const nextName = uniqueFilename(page.title, new Set([...used].filter((item) => item !== filename.toLowerCase())), dir)
  if (filename !== nextName) {
    const current = resolveInside(folder, filename)
    const next = resolveInside(folder, nextName)
    if (page.filename && fs.existsSync(current.full) && !fs.existsSync(next.full)) {
      fs.mkdirSync(path.dirname(next.full), { recursive: true })
      fs.renameSync(current.full, next.full)
      filename = nextName
    } else if (!fs.existsSync(next.full)) {
      filename = nextName
    }
  }
  const saved = { ...page, filename, updatedAt: Date.now() }
  atomicWrite(resolveInside(folder, filename).full, serializeMarkdownFile(saved))
  return saved
}

function deletePage(folder, page) {
  if (!page.filename) return
  const { full } = resolveInside(folder, page.filename)
  if (fs.existsSync(full)) fs.unlinkSync(full)
}

function saveAttachment(folder, attachment) {
  ensureNotebook(folder)
  const rel = safeRelPath(attachment.path || `attachments/${attachment.name}`)
  const { full } = resolveInside(folder, rel)
  atomicWrite(full, Buffer.from(attachment.data))
}

function readAttachment(folder, name) {
  const rel = safeRelPath(name.includes('/') ? name : `attachments/${name}`)
  const { full } = resolveInside(folder, rel)
  if (!fs.existsSync(full)) return null
  return {
    name: path.basename(rel),
    path: rel,
    mime: mimeFromName(rel),
    data: new Uint8Array(fs.readFileSync(full)),
  }
}

function deleteAttachment(folder, name) {
  const rel = safeRelPath(name.includes('/') ? name : `attachments/${name}`)
  const { full } = resolveInside(folder, rel)
  if (fs.existsSync(full)) fs.unlinkSync(full)
}

function createFolder(folder, rel) {
  ensureNotebook(folder)
  const { safe, full } = resolveInside(folder, rel)
  if (!safe) return
  fs.mkdirSync(full, { recursive: true })
}

function deleteFolder(folder, rel) {
  const safe = safeRelPath(rel)
  if (!safe || safe === 'attachments' || safe === 'files') return false
  const { full } = resolveInside(folder, safe)
  if (!fs.existsSync(full) || !fs.statSync(full).isDirectory()) return false
  if (fs.readdirSync(full).length > 0) return false
  fs.rmdirSync(full)
  return true
}

function walkFiles(root, prefix = '') {
  const files = {}
  for (const name of fs.readdirSync(root)) {
    const full = path.join(root, name)
    const rel = prefix ? `${prefix}/${name}` : name
    const stat = fs.statSync(full)
    if (stat.isDirectory()) Object.assign(files, walkFiles(full, rel))
    else files[rel] = new Uint8Array(fs.readFileSync(full))
  }
  return files
}

function writeIndexCache(cacheDir, folder, snapshot) {
  fs.mkdirSync(cacheDir, { recursive: true })
  const hash = crypto.createHash('sha1').update(folder).digest('hex')
  fs.writeFileSync(
    path.join(cacheDir, `${hash}.json`),
    JSON.stringify(
      {
        folder,
        updatedAt: Date.now(),
        pages: snapshot.pages.map((page) => ({ id: page.id, title: page.title, filename: page.filename })),
        folders: snapshot.folders ?? [],
      },
      null,
      2,
    ),
  )
}

module.exports = {
  loadNotebook,
  savePage,
  deletePage,
  saveAttachment,
  readAttachment,
  deleteAttachment,
  createFolder,
  deleteFolder,
  walkFiles,
  writeIndexCache,
  ensureNotebook,
}
