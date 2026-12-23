import { mimeFromName, sniffImage } from './bytes'

export interface NotebookAttachment {
  name: string
  path?: string
  mime: string
  data: Uint8Array
}

export function attachmentPath(name: string): string {
  return `attachments/${name.replace(/^attachments\//, '')}`
}

export function uniqueAttachmentName(desired: string, used: Set<string>): string {
  const cleaned = desired.replace(/\\/g, '/').split('/').pop()?.replace(/[<>:"|?*]/g, '-') || 'file'
  if (!used.has(cleaned.toLowerCase())) {
    used.add(cleaned.toLowerCase())
    return cleaned
  }
  const dot = cleaned.lastIndexOf('.')
  const stem = dot > 0 ? cleaned.slice(0, dot) : cleaned
  const ext = dot > 0 ? cleaned.slice(dot) : ''
  let i = 2
  while (used.has(`${stem}-${i}${ext}`.toLowerCase())) i += 1
  const next = `${stem}-${i}${ext}`
  used.add(next.toLowerCase())
  return next
}

export function makeAttachment(name: string, data: Uint8Array, path?: string): NotebookAttachment {
  const sniffed = sniffImage(data)
  return {
    name,
    path: path ?? `attachments/${name}`,
    mime: sniffed?.mime ?? mimeFromName(name),
    data,
  }
}

export function isAttachmentMarkdownPath(src: string): boolean {
  const clean = src.replace(/^\.\//, '')
  if (/^(https?:|blob:|data:|mailto:)/i.test(clean)) return false
  return Boolean(clean)
}

export function attachmentNameFromSrc(src: string): string {
  const clean = src.replace(/^\.\//, '').replace(/\\/g, '/')
  return clean.split('/').pop() ?? clean
}

export function attachmentStorageKey(file: NotebookAttachment): string {
  return file.path ?? `attachments/${file.name}`
}
