const CONFLICT_PATTERNS = [
  /\(.*conflicted copy.*\)/i,
  /\(.*conflict.*\)/i,
  /conflicted copy/i,
  /\.sync-conflict-/i,
  /_conflict-/i,
]

export function isConflictFilename(filename: string): boolean {
  const base = filename.replace(/\\/g, '/').split('/').pop() ?? filename
  return CONFLICT_PATTERNS.some((pattern) => pattern.test(base))
}

export function relatedTitleFromConflict(filename: string): string {
  const base = (filename.replace(/\\/g, '/').split('/').pop() ?? filename).replace(/\.md$/i, '')
  return base
    .replace(/\s*\(.*conflicted copy.*\)\s*/i, '')
    .replace(/\s*\(.*conflict.*\)\s*/i, '')
    .replace(/\.sync-conflict-.*$/i, '')
    .replace(/_conflict-.*$/i, '')
    .trim()
}
