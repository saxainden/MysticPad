import { attachmentStorageKey, type NotebookAttachment } from '../attachments'
import { collectNotebookFolders } from '../notebookTree'
import { createStarterFiles, createStarterPages, STARTER_FOLDERS, STARTER_SETTINGS } from '../starter'
import type { NotebookSettings, NotebookSnapshot, WikiPage } from '../types'
import { DEFAULT_SETTINGS } from '../types'

const DB_NAME = 'mysticpad-wiki'
const DB_VERSION = 2

interface StoredAttachment {
  name: string
  path: string
  mime: string
  data: ArrayBuffer | Uint8Array
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = (event) => {
      const db = request.result
      const tx = request.transaction
      if (!db.objectStoreNames.contains('pages')) db.createObjectStore('pages', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta')
      if (!db.objectStoreNames.contains('attachments')) {
        db.createObjectStore('attachments', { keyPath: 'path' })
        return
      }
      const store = tx?.objectStore('attachments')
      if (!store || store.keyPath === 'path') return
      const getAll = store.getAll()
      getAll.onsuccess = () => {
        const items = (getAll.result ?? []) as StoredAttachment[]
        db.deleteObjectStore('attachments')
        const next = db.createObjectStore('attachments', { keyPath: 'path' })
        for (const item of items) {
          next.put({
            name: item.name,
            path: item.path || `attachments/${item.name}`,
            mime: item.mime,
            data: item.data,
          })
        }
      }
      void event
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function normalizeStored(item: StoredAttachment): NotebookAttachment {
  const path = item.path || `attachments/${item.name}`
  return {
    name: item.name || path.split('/').pop() || path,
    path,
    mime: item.mime,
    data: item.data instanceof Uint8Array ? item.data : new Uint8Array(item.data),
  }
}

export interface WebNotebook extends NotebookSnapshot {
  attachments: NotebookAttachment[]
  folders: string[]
}

function starterSnapshot(): WebNotebook {
  return {
    name: 'Web Notebook',
    pages: createStarterPages(),
    settings: STARTER_SETTINGS,
    attachments: createStarterFiles(),
    folders: [...STARTER_FOLDERS],
  }
}

export async function loadWebNotebook(): Promise<WebNotebook> {
  const db = await openDb()
  const pages = await requestToPromise(db.transaction('pages').objectStore('pages').getAll()) as WikiPage[]
  const settings = ((await requestToPromise(db.transaction('meta').objectStore('meta').get('settings'))) as
    | NotebookSettings
    | undefined) ?? DEFAULT_SETTINGS
  const name = ((await requestToPromise(db.transaction('meta').objectStore('meta').get('name'))) as string | undefined) ??
    'Web Notebook'
  const folders = ((await requestToPromise(db.transaction('meta').objectStore('meta').get('folders'))) as
    | string[]
    | undefined) ?? []
  const stored = (await requestToPromise(
    db.transaction('attachments').objectStore('attachments').getAll(),
  )) as StoredAttachment[]
  db.close()

  if (pages.length === 0) {
    const starter = starterSnapshot()
    await saveWebNotebook(starter)
    return starter
  }

  const attachments = stored.map(normalizeStored)
  return {
    name,
    pages,
    settings: { ...DEFAULT_SETTINGS, ...settings },
    attachments,
    folders: collectNotebookFolders(pages, attachments, folders),
  }
}

export async function saveWebNotebook(snapshot: {
  name: string
  pages: WikiPage[]
  settings: NotebookSettings
  attachments: NotebookAttachment[]
  folders?: string[]
}): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(['pages', 'meta', 'attachments'], 'readwrite')
  const pageStore = tx.objectStore('pages')
  pageStore.clear()
  for (const page of snapshot.pages) pageStore.put(page)
  tx.objectStore('meta').put(snapshot.settings, 'settings')
  tx.objectStore('meta').put(snapshot.name, 'name')
  tx.objectStore('meta').put(
    collectNotebookFolders(snapshot.pages, snapshot.attachments, snapshot.folders ?? []),
    'folders',
  )
  const attachmentStore = tx.objectStore('attachments')
  attachmentStore.clear()
  for (const attachment of snapshot.attachments) {
    attachmentStore.put({
      name: attachment.name,
      path: attachmentStorageKey(attachment),
      mime: attachment.mime,
      data: attachment.data,
    } satisfies StoredAttachment)
  }
  await txDone(tx)
  db.close()
}

export async function resetWebNotebook(): Promise<WebNotebook> {
  const starter = starterSnapshot()
  await saveWebNotebook(starter)
  return starter
}
