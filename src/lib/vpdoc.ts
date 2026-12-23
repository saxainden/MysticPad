import JSZip from 'jszip'
import type { Database } from 'sql.js'
import { makeAttachment, uniqueAttachmentName, type NotebookAttachment } from './attachments'
import { looksLikeUtf8Text, sniffImage, utf8Decode } from './bytes'
import { htmlToMarkdown } from './htmlToMd'
import { createId, now } from './ids'
import { parseXmlPlist, plistString } from './plist'
import { extractRtfFromBinary, rtfToMarkdown } from './rtf'
import { collectRtfdFromFileMap, extractRtfdPackage, isSerializedFileWrapper } from './rtfd'
import { loadSqlJs } from './sql'
import type { ImportSkip, ImportSummary, WikiPage } from './types'

export type VpdocFiles = Record<string, Uint8Array>

const ALIAS_UTIS = new Set(['com.fm.page-alias', 'com.fm.file-alias'])
const IMAGE_UTIS = ['public.image', 'public.jpeg', 'public.png', 'public.tiff', 'public.gif', 'com.compuserve.gif']
const SKIP_UTIS = ['public.folder', 'com.fm.page-alias', 'com.fm.file-alias']

interface RawVpPage {
  key: string
  title: string
  uti: string
  uuid?: string
  data?: Uint8Array
}

function lowerKeys(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(row)) out[key.toLowerCase()] = value
  return out
}

function asString(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (value instanceof Uint8Array) return utf8Decode(value)
  return String(value)
}

function asBytes(value: unknown): Uint8Array | undefined {
  if (value == null) return undefined
  if (value instanceof Uint8Array) return value
  if (typeof value === 'string') return new TextEncoder().encode(value)
  if (Array.isArray(value)) return Uint8Array.from(value as number[])
  return undefined
}

function tableNames(db: Database): string[] {
  const result = db.exec("SELECT name FROM sqlite_master WHERE type='table'")
  if (!result[0]) return []
  return result[0].values.map((row) => String(row[0]))
}

function tableColumns(db: Database, table: string): string[] {
  const result = db.exec(`PRAGMA table_info(${JSON.stringify(table)})`)
  if (!result[0]) return []
  const nameIndex = result[0].columns.findIndex((col) => col.toLowerCase() === 'name')
  return result[0].values.map((row) => String(row[nameIndex === -1 ? 1 : nameIndex]))
}

function queryRows(db: Database, sql: string): Record<string, unknown>[] {
  const result = db.exec(sql)
  if (!result[0]) return []
  const columns = result[0].columns
  return result[0].values.map((values) => {
    const row: Record<string, unknown> = {}
    columns.forEach((column, index) => {
      row[column] = values[index]
    })
    return row
  })
}

function pickColumn(columns: string[], candidates: string[]): string | undefined {
  const lower = columns.map((col) => col.toLowerCase())
  for (const candidate of candidates) {
    const idx = lower.indexOf(candidate.toLowerCase())
    if (idx >= 0) return columns[idx]
  }
  return undefined
}

function readSqlitePages(db: Database): RawVpPage[] {
  const tables = tableNames(db)
  const table =
    tables.find((name) => name.toLowerCase() === 'pages') ??
    tables.find((name) => name.toLowerCase() === 'items') ??
    tables.find((name) => name.toLowerCase() === 'zpage')
  if (!table) return []
  const columns = tableColumns(db, table)
  const titleCol = pickColumn(columns, ['displayName', 'displayname', 'title', 'name', 'zdisplayname'])
  const keyCol = pickColumn(columns, ['key', 'zkey', 'uuid', 'id'])
  const utiCol = pickColumn(columns, ['uti', 'type', 'zuti', 'datatype'])
  const uuidCol = pickColumn(columns, ['uuid', 'zuuid', 'key'])
  const dataCol = pickColumn(columns, ['data', 'vp_data', 'vpdata', 'zdata', 'contents', 'content'])
  if (!titleCol && !keyCol) return []

  const rows = queryRows(db, `SELECT * FROM ${table}`)
  return rows.map((raw) => {
    const row = lowerKeys(raw)
    const title = asString(row[(titleCol ?? keyCol ?? 'key').toLowerCase()] ?? row.displayname ?? row.key)
    const key = asString(row[(keyCol ?? titleCol ?? 'key').toLowerCase()] ?? title).toLowerCase()
    return {
      key,
      title: title || key,
      uti: asString(row[(utiCol ?? 'uti').toLowerCase()] ?? ''),
      uuid: asString(row[(uuidCol ?? 'uuid').toLowerCase()] ?? '') || undefined,
      data: dataCol ? asBytes(row[dataCol.toLowerCase()]) : undefined,
    }
  })
}

function findFile(files: VpdocFiles, candidates: string[]): Uint8Array | undefined {
  const entries = Object.entries(files)
  for (const candidate of candidates) {
    const needle = candidate.replace(/\\/g, '/').toLowerCase()
    const hit = entries.find(([name]) => name.replace(/\\/g, '/').toLowerCase() === needle)
    if (hit) return hit[1]
    const suffix = entries.find(([name]) => name.replace(/\\/g, '/').toLowerCase().endsWith(`/${needle}`))
    if (suffix) return suffix[1]
  }
  return undefined
}

function pageFileCandidates(page: RawVpPage): string[] {
  const ids = [page.uuid, page.key].filter(Boolean) as string[]
  const out: string[] = []
  for (const id of ids) {
    out.push(`pages/${id}`, `pages/${id[0]}/${id}`, `${id}`)
  }
  return out
}

function siblingAttachments(files: VpdocFiles, page: RawVpPage): Record<string, Uint8Array> {
  const ids = [page.uuid, page.key].filter(Boolean) as string[]
  const extra: Record<string, Uint8Array> = {}
  for (const [name, data] of Object.entries(files)) {
    const path = name.replace(/\\/g, '/')
    for (const id of ids) {
      const folder = `pages/${id}/`
      const nested = `pages/${id[0]}/${id}/`
      if (path.toLowerCase().startsWith(folder) || path.toLowerCase().startsWith(nested.toLowerCase())) {
        extra[path.split('/').pop() ?? path] = data
      }
    }
  }
  return extra
}

function classifyUti(uti: string, data?: Uint8Array): 'markdown' | 'text' | 'html' | 'rtf' | 'rtfd' | 'image' | 'skip' | 'unknown' {
  const value = uti.toLowerCase()
  if (SKIP_UTIS.includes(value) || ALIAS_UTIS.has(value)) return 'skip'
  if (value.includes('markdown')) return 'markdown'
  if (value.includes('html')) return 'html'
  if (value.includes('rtfd') || value === 'com.apple.rtfd') return 'rtfd'
  if (value.includes('rtf')) return 'rtf'
  if (value.includes('plain-text') || value.includes('utf8-plain-text') || value === 'public.text') return 'text'
  if (IMAGE_UTIS.some((item) => value.includes(item.replace('public.', ''))) || value.includes('image')) return 'image'
  if (data) {
    if (isSerializedFileWrapper(data)) return 'rtfd'
    if (extractRtfFromBinary(data)) return 'rtf'
    const text = utf8Decode(data).trimStart()
    if (text.startsWith('<') && /<\/?[a-z][\s\S]*>/i.test(text)) return 'html'
    if (looksLikeUtf8Text(data)) return 'markdown'
    if (sniffImage(data)) return 'image'
  }
  return 'unknown'
}

function convertPageContent(
  page: RawVpPage,
  files: VpdocFiles,
  usedAttachments: Set<string>,
): { markdown: string; attachments: NotebookAttachment[]; skipped?: string } {
  const extras = siblingAttachments(files, page)
  let data = page.data
  if (!data) data = findFile(files, pageFileCandidates(page))
  if (!data && page.uuid) {
    const rtfd = collectRtfdFromFileMap(files, `pages/${page.uuid}`) ?? collectRtfdFromFileMap(files, `pages/${page.uuid[0]}/${page.uuid}`)
    if (rtfd) {
      const converted = rtfToMarkdown(rtfd.rtf, { attachmentFiles: rtfd.files, usedNames: usedAttachments })
      return converted
    }
  }
  if (!data) return { markdown: '', attachments: [], skipped: 'No page data found' }

  const kind = classifyUti(page.uti, data)
  if (kind === 'skip') return { markdown: '', attachments: [], skipped: `Skipped ${page.uti || 'alias'}` }
  if (kind === 'image') {
    const sniffed = sniffImage(data)
    const name = uniqueAttachmentName(`${page.title}.${sniffed?.ext ?? 'bin'}`, usedAttachments)
    return {
      markdown: `![${page.title}](attachments/${name})\n`,
      attachments: [makeAttachment(name, data)],
    }
  }

  if (kind === 'rtfd' || isSerializedFileWrapper(data)) {
    const pack = extractRtfdPackage(data, extras)
    if (pack) {
      return rtfToMarkdown(pack.rtf, { attachmentFiles: pack.files, usedNames: usedAttachments })
    }
  }

  if (kind === 'rtf' || extractRtfFromBinary(data)) {
    const rtf = extractRtfFromBinary(data) ?? utf8Decode(data)
    return rtfToMarkdown(rtf, { attachmentFiles: extras, usedNames: usedAttachments })
  }

  if (kind === 'html') {
    return { markdown: htmlToMarkdown(utf8Decode(data)), attachments: [] }
  }

  if (kind === 'text' || kind === 'markdown' || looksLikeUtf8Text(data)) {
    return { markdown: utf8Decode(data).replace(/\r\n/g, '\n'), attachments: [] }
  }

  return { markdown: '', attachments: [], skipped: `Unsupported type ${page.uti || 'unknown'}` }
}

async function unzipToFiles(bytes: Uint8Array): Promise<VpdocFiles> {
  const zip = await JSZip.loadAsync(bytes)
  const files: VpdocFiles = {}
  const entries = Object.values(zip.files)
  for (const entry of entries) {
    if (entry.dir) continue
    files[entry.name] = await entry.async('uint8array')
  }
  return files
}

export async function filesFromUpload(file: File): Promise<VpdocFiles> {
  const name = file.name
  const bytes = new Uint8Array(await file.arrayBuffer())
  const lower = name.toLowerCase()
  if (lower.endsWith('.zip') || lower.endsWith('.vpdoc')) {
    try {
      return await unzipToFiles(bytes)
    } catch {
      if (lower.endsWith('.vpdoc')) {
        return { [name]: bytes }
      }
      throw new Error('Could not read zip archive')
    }
  }
  return { [name || 'store.vpsqlite']: bytes }
}

export async function importVpdoc(files: VpdocFiles, source = 'vpdoc'): Promise<ImportSummary> {
  const skipped: ImportSkip[] = []
  const attachments: NotebookAttachment[] = []
  const usedAttachments = new Set<string>()
  const pages: WikiPage[] = []

  const sqliteBytes =
    findFile(files, ['store.vpsqlite', 'store.vpdata', 'cache.db']) ??
    Object.entries(files).find(([name]) => /\.(vpsqlite|vpdata|sqlite|db)$/i.test(name))?.[1]

  let rawPages: RawVpPage[] = []
  if (sqliteBytes) {
    const SQL = await loadSqlJs()
    const db = new SQL.Database(sqliteBytes)
    try {
      rawPages = readSqlitePages(db)
    } finally {
      db.close()
    }
  }

  if (rawPages.length === 0) {
    const plistPages = Object.entries(files).filter(([name]) => /pages\/.+\.plist$/i.test(name.replace(/\\/g, '/')))
    for (const [name, data] of plistPages) {
      const plist = parseXmlPlist(utf8Decode(data))
      const uuid = plistString(plist, 'uuid') ?? name.split('/').pop()?.replace(/\.plist$/i, '')
      rawPages.push({
        key: (plistString(plist, 'key') ?? uuid ?? name).toLowerCase(),
        title: plistString(plist, 'displayName') ?? uuid ?? name,
        uti: plistString(plist, 'uti') ?? '',
        uuid,
      })
    }
  }

  if (rawPages.length === 0) {
    skipped.push({ title: source, reason: 'No VoodooPad pages table or page plists found' })
  }

  for (const raw of rawPages) {
    const converted = convertPageContent(raw, files, usedAttachments)
    if (converted.skipped) {
      skipped.push({ title: raw.title, reason: converted.skipped })
      continue
    }
    attachments.push(...converted.attachments)
    const stamp = now()
    pages.push({
      id: createId(),
      title: raw.title,
      content: converted.markdown,
      createdAt: stamp,
      updatedAt: stamp,
    })
  }

  for (const [name, data] of Object.entries(files)) {
    const path = name.replace(/\\/g, '/')
    if (path.toLowerCase().startsWith('attachments/') && !path.endsWith('/')) {
      const filename = uniqueAttachmentName(path.split('/').pop() ?? path, usedAttachments)
      attachments.push(makeAttachment(filename, data))
    }
  }

  return {
    imported: pages.length,
    skipped,
    attachments: attachments.map((item) => item.name),
    pages,
    source,
    attachmentFiles: attachments,
  } as ImportSummary & { attachmentFiles: NotebookAttachment[] }
}

export function isVpdocSummaryWithFiles(
  summary: ImportSummary,
): summary is ImportSummary & { attachmentFiles: NotebookAttachment[] } {
  return Array.isArray((summary as ImportSummary & { attachmentFiles?: NotebookAttachment[] }).attachmentFiles)
}
