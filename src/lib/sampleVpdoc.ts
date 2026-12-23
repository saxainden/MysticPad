import { serializeRtfd } from './rtfd'
import { loadSqlJs } from './sql'
import { utf8Encode } from './bytes'

const SAMPLE_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAALQAAAB4CAIAAADUhU+qAAABEUlEQVR42u3SMQ0AIAwAwerBDlariZUFARhg6UbgklfwucjepGNhgeAQHIJDcAgOwSE4BIfgEBwSHIJDcAgOwSE4BIfgEByCo9iaQzcHh+AQHIJDcAgOwQEHHHDAAQcccMABh+AQHIJDcAgOwQEHHHDAAQcccMABh+AQHIJDcAgOweE+HHDAAQcccMABh+AQHIJDcAgOwSE44IADDjjggAMOOOAQHIJDcAgOwSE44IADDjjggAMOOOAQHIJDcAgOwSE44IADDjjggAMOOOAQHIJDcAgOwSE4BAcccMABBxxwwAEHHIJDcAgOwSE4BIe+CA7BITgEh+AQHIJDcAgOwSE4JDgEh+AQHIJDcAgOwaFn2y947TEEIowpAAAAAElFTkSuQmCC'),
  (ch) => ch.charCodeAt(0),
)

export async function createSampleVpdocSqlite(): Promise<Uint8Array> {
  const SQL = await loadSqlJs()
  const db = new SQL.Database()
  db.run(`CREATE TABLE pages (
    key TEXT,
    displayName TEXT,
    uti TEXT,
    uuid TEXT,
    data BLOB,
    vp_data BLOB
  )`)

  const insert = db.prepare(
    'INSERT INTO pages (key, displayName, uti, uuid, data, vp_data) VALUES (?, ?, ?, ?, ?, ?)',
  )

  insert.run([
    'plain notes',
    'Plain Notes',
    'public.utf8-plain-text',
    '11111111-1111-1111-1111-111111111111',
    utf8Encode('These are plain notes from VoodooPad.\nSee Rich Page for a picture.'),
    null,
  ])
  insert.run([
    'markdown notes',
    'Markdown Notes',
    'net.daringfireball.markdown',
    '22222222-2222-2222-2222-222222222222',
    utf8Encode('# Markdown Notes\n\nA **markdown** page with a link to [[Plain Notes]].\n'),
    null,
  ])
  insert.run([
    'rich page',
    'Rich Page',
    'public.rtf',
    '33333333-3333-3333-3333-333333333333',
    utf8Encode('{\\rtf1\\ansi Hello from \\b rich text\\b0.\\par Second paragraph.}'),
    null,
  ])

  const rtfd = serializeRtfd(
    '{\\rtf1\\ansi Photo page.\\par {{\\NeXTGraphic photo.png \\width1000 \\height1000}\n¬}}',
    { 'photo.png': SAMPLE_PNG },
    'Illustrated Page',
  )
  insert.run([
    'illustrated page',
    'Illustrated Page',
    'com.apple.rtfd',
    '44444444-4444-4444-4444-444444444444',
    rtfd,
    null,
  ])
  insert.free()

  const bytes = db.export()
  db.close()
  return bytes
}

export { SAMPLE_PNG }
