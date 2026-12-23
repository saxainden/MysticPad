import { describe, expect, it } from 'vitest'
import { serializeRtfd } from '../src/lib/rtfd'
import { createSampleVpdocSqlite, SAMPLE_PNG } from '../src/lib/sampleVpdoc'
import { loadSqlJs } from '../src/lib/sql'
import { importVpdoc } from '../src/lib/vpdoc'
import { utf8Encode } from '../src/lib/bytes'

async function sqliteWithPages(
  rows: Array<{ title: string; uti: string; data: Uint8Array }>,
): Promise<Uint8Array> {
  const SQL = await loadSqlJs()
  const db = new SQL.Database()
  db.run(`CREATE TABLE pages (
    key TEXT, displayName TEXT, uti TEXT, uuid TEXT, data BLOB, vp_data BLOB
  )`)
  const insert = db.prepare(
    'INSERT INTO pages (key, displayName, uti, uuid, data, vp_data) VALUES (?, ?, ?, ?, ?, ?)',
  )
  rows.forEach((row, index) => {
    insert.run([
      row.title.toLowerCase(),
      row.title,
      row.uti,
      `uuid-${index}`,
      row.data,
      null,
    ])
  })
  insert.free()
  const bytes = db.export()
  db.close()
  return bytes
}

describe('vpdoc import', () => {
  it('imports plain text, Markdown, and RTF pages from a synthetic store.vpsqlite fixture', async () => {
    const bytes = await sqliteWithPages([
      {
        title: 'Plain Notes',
        uti: 'public.utf8-plain-text',
        data: utf8Encode('Plain body from VoodooPad.'),
      },
      {
        title: 'Markdown Notes',
        uti: 'net.daringfireball.markdown',
        data: utf8Encode('# Markdown Notes\n\nHello **world** and [[Plain Notes]].\n'),
      },
      {
        title: 'Rich Page',
        uti: 'public.rtf',
        data: utf8Encode('{\\rtf1\\ansi Hello from \\b rich text\\b0.\\par Next line.}'),
      },
    ])

    const summary = await importVpdoc({ 'store.vpsqlite': bytes }, 'fixture.vpsqlite')
    expect(summary.imported).toBe(3)
    const byTitle = Object.fromEntries(summary.pages.map((page) => [page.title, page.content]))
    expect(byTitle['Plain Notes']).toContain('Plain body from VoodooPad.')
    expect(byTitle['Markdown Notes']).toContain('Hello **world**')
    expect(byTitle['Markdown Notes']).toContain('[[Plain Notes]]')
    expect(byTitle['Rich Page']).toContain('**rich text**')
    expect(byTitle['Rich Page']).toContain('Next line.')
  })

  it('extracts RTFD embedded images into attachments and Markdown image links', async () => {
    const rtfd = serializeRtfd(
      '{\\rtf1\\ansi Illustrated.\\par {{\\NeXTGraphic photo.png \\width1000 \\height1000}\n¬}}',
      { 'photo.png': SAMPLE_PNG },
    )
    const bytes = await sqliteWithPages([
      { title: 'Illustrated Page', uti: 'com.apple.rtfd', data: rtfd },
    ])
    const summary = await importVpdoc({ 'store.vpsqlite': bytes }, 'rtfd.vpsqlite')
    expect(summary.imported).toBe(1)
    expect(summary.pages[0]?.content).toMatch(/!\[.*]\(attachments\/photo\.png\)/)
    expect(summary.attachmentFiles?.some((file) => file.name === 'photo.png')).toBe(true)
    expect(summary.attachmentFiles?.[0]?.data.length).toBe(SAMPLE_PNG.length)
  })

  it('imports the bundled sample notebook including an RTFD image page', async () => {
    const bytes = await createSampleVpdocSqlite()
    const summary = await importVpdoc({ 'store.vpsqlite': bytes }, 'sample.vpsqlite')
    expect(summary.imported).toBe(4)
    expect(summary.pages.map((page) => page.title).sort()).toEqual([
      'Illustrated Page',
      'Markdown Notes',
      'Plain Notes',
      'Rich Page',
    ])
    expect(summary.attachments).toContain('photo.png')
  })
})
