import { hexToBytes, sniffImage, utf8Decode } from './bytes'
import type { NotebookAttachment } from './attachments'
import { uniqueAttachmentName } from './attachments'

export interface RtfConvertResult {
  markdown: string
  attachments: NotebookAttachment[]
}

interface RtfState {
  bold: boolean
  italic: boolean
  skip: boolean
  uc: number
}

const SKIP_DESTINATIONS = new Set([
  'fonttbl',
  'colortbl',
  'stylesheet',
  'info',
  'pict',
  'object',
  'header',
  'footer',
  'footerf',
  'headerf',
  'nonshppict',
  'datastore',
  'themedata',
  'colorschememapping',
  'latentstyles',
  'listtable',
  'listoverridetable',
  'revtbl',
  'xmlnstbl',
  'generator',
  'mmath',
])

function cloneState(state: RtfState): RtfState {
  return { ...state }
}

function decodeRtfBytes(bytes: Uint8Array): string {
  // RTF is mostly ASCII with \'hh escapes; keep latin1 so binary pict hex stays intact.
  let out = ''
  for (const byte of bytes) out += String.fromCharCode(byte)
  return out
}

function findGroupEnd(source: string, start: number): number {
  let depth = 0
  for (let i = start; i < source.length; i += 1) {
    const ch = source[i]
    if (ch === '\\') {
      i += 1
      continue
    }
    if (ch === '{') depth += 1
    if (ch === '}') {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return source.length - 1
}

function extractPict(group: string, used: Set<string>, attachments: NotebookAttachment[]): string {
  const lower = group.toLowerCase()
  let ext = 'bin'
  if (lower.includes('\\pngblip')) ext = 'png'
  else if (lower.includes('\\jpegblip')) ext = 'jpg'
  else if (lower.includes('\\emfblip')) ext = 'emf'
  else if (lower.includes('\\wmetafile')) ext = 'wmf'

  let data: Uint8Array | null = null
  const binMatch = group.match(/\\bin(\d+) ?/)
  if (binMatch && binMatch.index !== undefined) {
    const count = Number(binMatch[1])
    const start = binMatch.index + binMatch[0].length
    const slice = group.slice(start, start + count)
    data = Uint8Array.from(slice, (ch) => ch.charCodeAt(0) & 0xff)
  } else {
    const hex = group
      .replace(/\\'[0-9a-fA-F]{2}/g, '')
      .replace(/\\[a-zA-Z]+-?\d* ?/g, '')
      .replace(/[{}\\\s]/g, '')
    if (hex.length >= 8) data = hexToBytes(hex)
  }
  if (!data || data.length === 0) return ''
  const sniffed = sniffImage(data)
  const filename = uniqueAttachmentName(`image.${sniffed?.ext ?? ext}`, used)
  attachments.push({
    name: filename,
    mime: sniffed?.mime ?? 'application/octet-stream',
    data,
  })
  return `![${filename}](attachments/${filename})`
}

function extractNextGraphicName(group: string): string | null {
  const match = group.match(/\\NeXTGraphic\s+(.+?)(?:\\width|\\height|\\.|$)/)
  if (!match) return null
  return match[1]
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/[{}]/g, '')
    .trim()
}

export function rtfToMarkdown(
  input: string | Uint8Array,
  options?: {
    attachmentFiles?: Record<string, Uint8Array>
    usedNames?: Set<string>
  },
): RtfConvertResult {
  const source = typeof input === 'string' ? input : decodeRtfBytes(input)
  const used = options?.usedNames ?? new Set<string>()
  const attachments: NotebookAttachment[] = []
  const files = options?.attachmentFiles ?? {}

  if (!source.includes('\\rtf') && !source.trimStart().startsWith('{')) {
    return { markdown: source, attachments }
  }

  let i = 0
  let output = ''
  const stack: RtfState[] = [{ bold: false, italic: false, skip: false, uc: 1 }]
  const state = (): RtfState => stack[stack.length - 1]

  const writeText = (text: string) => {
    if (!state().skip) output += text
  }

  const wrapToggle = (kind: 'bold' | 'italic', on: boolean) => {
    if (state().skip) {
      state()[kind] = on
      return
    }
    if (state()[kind] === on) return
    output += kind === 'bold' ? '**' : '*'
    state()[kind] = on
  }

  while (i < source.length) {
    const ch = source[i]
    if (ch === '{') {
      const next = source.slice(i, i + 16)
      if (next.startsWith('{\\pict') || next.startsWith('{\\*\\shppict') || source.slice(i).startsWith('{\\pict')) {
        const end = findGroupEnd(source, i)
        const group = source.slice(i, end + 1)
        if (!state().skip) {
          const pictGroup = group.includes('\\pict') ? group : group
          const imageMd = extractPict(pictGroup, used, attachments)
          if (imageMd) output += imageMd
        }
        i = end + 1
        continue
      }
      if (source.slice(i).includes('\\NeXTGraphic') && source.slice(i, i + 20).includes('NeXTGraphic')) {
        const end = findGroupEnd(source, i)
        const group = source.slice(i, end + 1)
        const name = extractNextGraphicName(group)
        if (name && !state().skip) {
          const data = files[name] ?? files[name.split('/').pop() ?? name]
          const filename = uniqueAttachmentName(name.split('/').pop() ?? name, used)
          if (data) {
            const sniffed = sniffImage(data)
            attachments.push({
              name: filename,
              mime: sniffed?.mime ?? 'application/octet-stream',
              data,
            })
          }
          output += `![${filename}](attachments/${filename})`
        }
        i = end + 1
        continue
      }
      stack.push(cloneState(state()))
      i += 1
      continue
    }
    if (ch === '}') {
      if (state().bold) wrapToggle('bold', false)
      if (state().italic) wrapToggle('italic', false)
      if (stack.length > 1) stack.pop()
      i += 1
      continue
    }
    if (ch === '\\') {
      const next = source[i + 1]
      if (next === '\\' || next === '{' || next === '}') {
        writeText(next)
        i += 2
        continue
      }
      if (next === "'") {
        const hex = source.slice(i + 2, i + 4)
        writeText(String.fromCharCode(Number.parseInt(hex, 16)))
        i += 4
        continue
      }
      if (next === '*') {
        state().skip = true
        i += 2
        continue
      }
      if (next === '\n' || next === '\r') {
        writeText('\n')
        i += 2
        continue
      }
      const wordMatch = source.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)? ?/)
      if (!wordMatch) {
        i += 2
        continue
      }
      const word = wordMatch[1]
      const param = wordMatch[2] !== undefined ? Number(wordMatch[2]) : undefined
      i += 1 + wordMatch[0].length

      if (SKIP_DESTINATIONS.has(word)) {
        state().skip = true
        continue
      }
      if (word === 'u' && param !== undefined) {
        const code = param < 0 ? param + 65536 : param
        writeText(String.fromCharCode(code))
        let skip = state().uc
        while (skip > 0 && i < source.length) {
          if (source[i] === '\\' && source[i + 1] === "'") i += 4
          else i += 1
          skip -= 1
        }
        continue
      }
      if (word === 'uc' && param !== undefined) {
        state().uc = param
        continue
      }
      if (word === 'par' || word === 'line') {
        if (state().bold) wrapToggle('bold', false)
        if (state().italic) wrapToggle('italic', false)
        writeText('\n')
        continue
      }
      if (word === 'tab') {
        writeText('\t')
        continue
      }
      if (word === 'b') {
        wrapToggle('bold', param !== 0)
        continue
      }
      if (word === 'i') {
        wrapToggle('italic', param !== 0)
        continue
      }
      if (word === 'bullet') {
        writeText('• ')
        continue
      }
      if (word === 'emdash') {
        writeText('—')
        continue
      }
      if (word === 'endash') {
        writeText('–')
        continue
      }
      if (word === 'lquote') {
        writeText('‘')
        continue
      }
      if (word === 'rquote') {
        writeText('’')
        continue
      }
      if (word === 'ldblquote') {
        writeText('“')
        continue
      }
      if (word === 'rdblquote') {
        writeText('”')
        continue
      }
      continue
    }
    if (ch === '\r' || ch === '\n') {
      i += 1
      continue
    }
    writeText(ch)
    i += 1
  }

  if (state().bold) output += '**'
  if (state().italic) output += '*'

  const markdown = output
    .replace(/\u00ac/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

  return { markdown: markdown ? `${markdown}\n` : '', attachments }
}

export function extractRtfFromBinary(bytes: Uint8Array): string | null {
  const text = utf8Decode(bytes)
  const idx = text.indexOf('{\\rtf')
  if (idx >= 0) return text.slice(idx)
  const latin = decodeRtfBytes(bytes)
  const latinIdx = latin.indexOf('{\\rtf')
  if (latinIdx >= 0) return latin.slice(latinIdx)
  return null
}
