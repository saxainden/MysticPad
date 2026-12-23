/// <reference types="vite/client" />

import type { NotebookAttachment } from './lib/attachments'
import type { ConflictFile, NotebookSettings, WikiPage } from './lib/types'

export interface DesktopNotebookPayload {
  name: string
  path: string
  pages: WikiPage[]
  settings: NotebookSettings
  conflicts: ConflictFile[]
  attachments: Array<{ name: string; path?: string; mime: string; data: Uint8Array }>
  folders?: string[]
}

export interface MysticPadDesktopApi {
  isDesktop: true
  platform: string
  loadNotebook: () => Promise<DesktopNotebookPayload>
  chooseNotebookFolder: () => Promise<DesktopNotebookPayload | null>
  newNotebookFolder: () => Promise<DesktopNotebookPayload | null>
  savePage: (page: WikiPage) => Promise<WikiPage>
  deletePage: (page: WikiPage) => Promise<void>
  saveAttachment: (attachment: NotebookAttachment) => Promise<void>
  readAttachment: (name: string) => Promise<NotebookAttachment | null>
  deleteAttachment: (name: string) => Promise<void>
  createFolder: (rel: string) => Promise<void>
  deleteFolder: (rel: string) => Promise<boolean>
  exportMarkdown: () => Promise<string | null>
  importVpdoc: () => Promise<{ canceled: boolean; files?: Record<string, Uint8Array>; source?: string }>
  onNotebookChanged: (callback: (payload: DesktopNotebookPayload) => void) => () => void
}

declare global {
  interface Window {
    mysticpad?: MysticPadDesktopApi
  }
}
