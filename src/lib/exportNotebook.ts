import JSZip from 'jszip'
import { attachmentStorageKey, type NotebookAttachment } from './attachments'
import { markdownFilesFromPages } from './folderNotebook'
import type { WikiPage } from './types'

export async function exportNotebookZip(
  pages: WikiPage[],
  attachments: NotebookAttachment[],
): Promise<Blob> {
  const zip = new JSZip()
  for (const file of markdownFilesFromPages(pages)) {
    zip.file(file.path, file.content)
  }
  for (const attachment of attachments) {
    zip.file(attachmentStorageKey(attachment), attachment.data)
  }
  return zip.generateAsync({ type: 'blob' })
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
