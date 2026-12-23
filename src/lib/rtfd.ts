import { startsWithBytes, utf8Decode, utf8Encode } from './bytes'

export interface RtfdPackage {
  rtf: string
  files: Record<string, Uint8Array>
}

function u32(bytes: Uint8Array, offset: number): number {
  return (
    bytes[offset] |
    (bytes[offset + 1] << 8) |
    (bytes[offset + 2] << 16) |
    (bytes[offset + 3] << 24)
  ) >>> 0
}

function writeU32(value: number): Uint8Array {
  return Uint8Array.of(value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff, (value >> 24) & 0xff)
}

function readPascal(bytes: Uint8Array, offset: number): { value: string; next: number } {
  const length = u32(bytes, offset)
  const start = offset + 4
  const slice = bytes.subarray(start, start + length)
  return { value: utf8Decode(slice), next: start + length }
}

function parseFileChunk(chunk: Uint8Array): Uint8Array {
  if (chunk.length < 8) return chunk
  const marker = u32(chunk, 0)
  if (marker !== 1) return chunk
  const sizeOrFlag = u32(chunk, 4)
  if (sizeOrFlag === 0x80000000) {
    const realSize = u32(chunk, 8)
    const padding = u32(chunk, 12)
    const start = 16 + padding
    return chunk.subarray(start, start + realSize)
  }
  return chunk.subarray(8, 8 + sizeOrFlag)
}

function parseDirectory(bytes: Uint8Array, offset: number): { files: Record<string, Uint8Array | Record<string, unknown>>; next: number } {
  const type = u32(bytes, offset)
  if (type !== 3) {
    throw new Error('Expected serialized directory wrapper')
  }
  let cursor = offset + 4
  const count = u32(bytes, cursor)
  cursor += 4
  const names: string[] = []
  for (let i = 0; i < count; i += 1) {
    const item = readPascal(bytes, cursor)
    names.push(item.value)
    cursor = item.next
  }
  const sizes: number[] = []
  for (let i = 0; i < count; i += 1) {
    sizes.push(u32(bytes, cursor))
    cursor += 4
  }
  const files: Record<string, Uint8Array> = {}
  for (let i = 0; i < count; i += 1) {
    const chunk = bytes.subarray(cursor, cursor + sizes[i])
    cursor += sizes[i]
    const name = names[i]
    if (name.startsWith('__@') || name === '.') continue
    if (chunk.length >= 4 && u32(chunk, 0) === 3) {
      const nested = parseDirectory(chunk, 0)
      for (const [nestedName, data] of Object.entries(nested.files)) {
        files[`${name}/${nestedName}`] = data as Uint8Array
      }
    } else {
      files[name] = parseFileChunk(chunk)
    }
  }
  return { files, next: cursor }
}

export function isSerializedFileWrapper(bytes: Uint8Array): boolean {
  return startsWithBytes(bytes, 'rtfd')
}

export function parseSerializedFileWrapper(bytes: Uint8Array): Record<string, Uint8Array> {
  if (!isSerializedFileWrapper(bytes)) {
    throw new Error('Not a serialized NSFileWrapper')
  }
  const parsed = parseDirectory(bytes, 8)
  return parsed.files as Record<string, Uint8Array>
}

function serializeFileChunk(data: Uint8Array): Uint8Array {
  const header = new Uint8Array(8)
  header.set(writeU32(1), 0)
  header.set(writeU32(data.length), 4)
  const out = new Uint8Array(8 + data.length)
  out.set(header, 0)
  out.set(data, 8)
  return out
}

function serializeDirectory(files: Record<string, Uint8Array>, preferredName: string): Uint8Array {
  const entries: Array<{ name: string; chunk: Uint8Array }> = []
  for (const [name, data] of Object.entries(files)) {
    entries.push({ name, chunk: serializeFileChunk(data) })
  }
  entries.push({ name: '__@PreferredName@__', chunk: serializeFileChunk(utf8Encode(preferredName)) })
  entries.push({ name: '__@UTF8PreferredName@__', chunk: serializeFileChunk(utf8Encode(preferredName)) })
  entries.push({ name: '.', chunk: serializeFileChunk(utf8Encode('')) })

  const parts: Uint8Array[] = [writeU32(3), writeU32(entries.length)]
  for (const entry of entries) {
    const nameBytes = utf8Encode(entry.name)
    parts.push(writeU32(nameBytes.length), nameBytes)
  }
  for (const entry of entries) parts.push(writeU32(entry.chunk.length))
  for (const entry of entries) parts.push(entry.chunk)

  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export function serializeRtfd(rtf: string, files: Record<string, Uint8Array> = {}, preferredName = 'page'): Uint8Array {
  const payload: Record<string, Uint8Array> = { 'TXT.rtf': utf8Encode(rtf), ...files }
  const directory = serializeDirectory(payload, preferredName)
  const out = new Uint8Array(8 + directory.length)
  out.set(utf8Encode('rtfd'), 0)
  out.set(directory, 8)
  return out
}

export function extractRtfdPackage(
  bytes: Uint8Array,
  extraFiles: Record<string, Uint8Array> = {},
): RtfdPackage | null {
  if (isSerializedFileWrapper(bytes)) {
    const files = parseSerializedFileWrapper(bytes)
    const rtfBytes = files['TXT.rtf'] ?? files['txt.rtf']
    if (!rtfBytes) return null
    const attachments = { ...extraFiles }
    for (const [name, data] of Object.entries(files)) {
      if (name.toLowerCase() === 'txt.rtf') continue
      attachments[name] = data
    }
    return { rtf: utf8Decode(rtfBytes), files: attachments }
  }

  const asText = utf8Decode(bytes)
  if (asText.includes('\\rtf')) {
    return { rtf: asText.slice(asText.indexOf('{\\rtf')), files: extraFiles }
  }
  return null
}

export function collectRtfdFromFileMap(
  files: Record<string, Uint8Array>,
  prefix: string,
): RtfdPackage | null {
  const normalized = prefix.replace(/\\/g, '/').replace(/\/$/, '')
  const rtfKey = Object.keys(files).find((key) => {
    const path = key.replace(/\\/g, '/')
    return path === `${normalized}/TXT.rtf` || path === `${normalized}/txt.rtf`
  })
  if (!rtfKey) return null
  const attachments: Record<string, Uint8Array> = {}
  for (const [key, data] of Object.entries(files)) {
    const path = key.replace(/\\/g, '/')
    if (!path.startsWith(`${normalized}/`)) continue
    const name = path.slice(normalized.length + 1)
    if (name.toLowerCase() === 'txt.rtf') continue
    attachments[name] = data
  }
  return { rtf: utf8Decode(files[rtfKey]), files: attachments }
}
