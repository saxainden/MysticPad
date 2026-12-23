function stripInvalidFilenameChars(title: string): string {
  return Array.from(title, (ch) => {
    const code = ch.charCodeAt(0)
    if (code < 32 || '<>:"/\\|?*'.includes(ch)) return '-'
    return ch
  }).join('')
}

export function normalizeNotebookPath(rel: string): string {
  return rel
    .replace(/\\/g, '/')
    .split('/')
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/')
}

export function joinNotebookPath(...parts: Array<string | undefined>): string {
  return normalizeNotebookPath(parts.filter(Boolean).join('/'))
}

export function parentNotebookPath(rel: string): string {
  const normalized = normalizeNotebookPath(rel)
  const idx = normalized.lastIndexOf('/')
  return idx === -1 ? '' : normalized.slice(0, idx)
}

export function notebookBasename(rel: string): string {
  const normalized = normalizeNotebookPath(rel)
  return normalized.split('/').pop() ?? normalized
}

export function titleToFilename(title: string): string {
  const cleaned = stripInvalidFilenameChars(title.trim())
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
  const base = cleaned.length > 0 ? cleaned : 'Untitled'
  return `${base.slice(0, 120)}.md`
}

export function uniqueFilename(title: string, used: Set<string>): string {
  return uniquePagePath(title, '', used)
}

export function uniquePagePath(title: string, folder: string, used: Set<string>): string {
  const dir = normalizeNotebookPath(folder)
  const initialName = titleToFilename(title)
  const initial = dir ? `${dir}/${initialName}` : initialName
  if (!used.has(initial.toLowerCase())) {
    used.add(initial.toLowerCase())
    return initial
  }
  const stem = initialName.replace(/\.md$/i, '')
  let i = 2
  while (true) {
    const name = `${stem} ${i}.md`
    const next = dir ? `${dir}/${name}` : name
    if (!used.has(next.toLowerCase())) {
      used.add(next.toLowerCase())
      return next
    }
    i += 1
  }
}

export function uniqueFilePath(folder: string, fileName: string, used: Set<string>): string {
  const dir = normalizeNotebookPath(folder)
  const cleaned = notebookBasename(fileName).replace(/[<>:"|?*]/g, '-') || 'file'
  const initial = dir ? `${dir}/${cleaned}` : cleaned
  if (!used.has(initial.toLowerCase())) {
    used.add(initial.toLowerCase())
    return initial
  }
  const dot = cleaned.lastIndexOf('.')
  const stem = dot > 0 ? cleaned.slice(0, dot) : cleaned
  const ext = dot > 0 ? cleaned.slice(dot) : ''
  let i = 2
  while (true) {
    const name = `${stem}-${i}${ext}`
    const next = dir ? `${dir}/${name}` : name
    if (!used.has(next.toLowerCase())) {
      used.add(next.toLowerCase())
      return next
    }
    i += 1
  }
}

export function isMarkdownFilename(name: string): boolean {
  return notebookBasename(name).toLowerCase().endsWith('.md') && !notebookBasename(name).startsWith('.')
}

export function isIgnoredNotebookEntry(name: string): boolean {
  const base = notebookBasename(name)
  const lower = base.toLowerCase()
  return (
    base.startsWith('.') ||
    lower.endsWith('.tmp') ||
    lower.endsWith('.dropbox') ||
    lower === 'desktop.ini' ||
    lower === 'thumbs.db' ||
    lower.startsWith('~')
  )
}

export function isIgnoredNotebookPath(rel: string): boolean {
  return normalizeNotebookPath(rel)
    .split('/')
    .filter(Boolean)
    .some((part) => isIgnoredNotebookEntry(part))
}

export function ancestorFolders(rel: string): string[] {
  const parts = normalizeNotebookPath(rel).split('/').filter(Boolean)
  const folders: string[] = []
  for (let i = 1; i < parts.length; i += 1) {
    folders.push(parts.slice(0, i).join('/'))
  }
  return folders
}
