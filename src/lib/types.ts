export interface WikiPage {
  id: string
  title: string
  content: string
  createdAt: number
  updatedAt: number
  filename?: string
}

export type ViewMode = 'edit' | 'preview' | 'split'
export type ThemeMode = 'light' | 'dark' | 'system'

export interface NotebookSettings {
  autoLink: boolean
  theme: ThemeMode
  viewMode: ViewMode
}

export interface NotebookSnapshot {
  name: string
  pages: WikiPage[]
  settings: NotebookSettings
  path?: string
  conflicts?: ConflictFile[]
  folders?: string[]
}

export interface ConflictFile {
  filename: string
  relatedTitle: string
  content: string
}

export interface SearchHit {
  page: WikiPage
  score: number
  snippet: string
}

export interface Backlink {
  page: WikiPage
  snippet: string
}

export interface ImportSkip {
  title: string
  reason: string
}

export interface ImportSummary {
  imported: number
  skipped: ImportSkip[]
  attachments: string[]
  pages: WikiPage[]
  source: string
  attachmentFiles?: { name: string; mime: string; data: Uint8Array }[]
}

export const DEFAULT_SETTINGS: NotebookSettings = {
  autoLink: true,
  theme: 'system',
  viewMode: 'split',
}
