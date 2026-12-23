export function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes)
}

export function utf8Encode(text: string): Uint8Array {
  return new TextEncoder().encode(text)
}

export function startsWithBytes(bytes: Uint8Array, prefix: number[] | string): boolean {
  const needle = typeof prefix === 'string' ? utf8Encode(prefix) : Uint8Array.from(prefix)
  if (bytes.length < needle.length) return false
  for (let i = 0; i < needle.length; i += 1) {
    if (bytes[i] !== needle[i]) return false
  }
  return true
}

export function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= haystack.length - needle.length; i += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) continue outer
    }
    return i
  }
  return -1
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

export function hexToBytes(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '')
  const out = new Uint8Array(Math.floor(clean.length / 2))
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function looksLikeUtf8Text(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true
  let suspicious = 0
  const sample = bytes.subarray(0, Math.min(bytes.length, 800))
  for (const byte of sample) {
    if (byte === 0) return false
    if (byte < 9 || (byte > 13 && byte < 32)) suspicious += 1
  }
  return suspicious / sample.length < 0.05
}

export function sniffImage(bytes: Uint8Array): { mime: string; ext: string } | null {
  if (startsWithBytes(bytes, [0x89, 0x50, 0x4e, 0x47])) return { mime: 'image/png', ext: 'png' }
  if (startsWithBytes(bytes, [0xff, 0xd8, 0xff])) return { mime: 'image/jpeg', ext: 'jpg' }
  if (startsWithBytes(bytes, 'GIF8')) return { mime: 'image/gif', ext: 'gif' }
  if (startsWithBytes(bytes, 'RIFF') && bytes.length > 12 && utf8Decode(bytes.subarray(8, 12)) === 'WEBP') {
    return { mime: 'image/webp', ext: 'webp' }
  }
  if (startsWithBytes(bytes, 'BM')) return { mime: 'image/bmp', ext: 'bmp' }
  if (startsWithBytes(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWithBytes(bytes, [0x4d, 0x4d, 0x00, 0x2a])) {
    return { mime: 'image/tiff', ext: 'tiff' }
  }
  if (startsWithBytes(bytes, '%PDF')) return { mime: 'application/pdf', ext: 'pdf' }
  return null
}

export function mimeFromName(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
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
    case 'py':
    case 'sh':
    case 'yml':
    case 'yaml':
      return 'text/plain'
    default:
      return 'application/octet-stream'
  }
}

export function isImageMime(mime: string): boolean {
  return mime.startsWith('image/')
}
