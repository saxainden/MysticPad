import fs from 'node:fs'
import path from 'node:path'
import { markdownFilesFromPages } from '../src/lib/folderNotebook'
import { importVpdoc } from '../src/lib/vpdoc'

function walk(root: string, prefix = ''): Record<string, Uint8Array> {
  const files: Record<string, Uint8Array> = {}
  for (const name of fs.readdirSync(root)) {
    const full = path.join(root, name)
    const rel = prefix ? `${prefix}/${name}` : name
    if (fs.statSync(full).isDirectory()) Object.assign(files, walk(full, rel))
    else files[rel] = new Uint8Array(fs.readFileSync(full))
  }
  return files
}

async function main() {
  const input = process.argv[2]
  const output = process.argv[3] ?? './imported-notebook'
  if (!input) {
    console.error('Usage: npm run import-vpdoc -- <file-or-folder.vpdoc> [output-folder]')
    process.exit(1)
  }
  const stat = fs.statSync(input)
  const files = stat.isDirectory()
    ? walk(input)
    : { [path.basename(input)]: new Uint8Array(fs.readFileSync(input)) }
  const summary = await importVpdoc(files, path.basename(input))
  fs.mkdirSync(path.join(output, 'attachments'), { recursive: true })
  for (const file of markdownFilesFromPages(summary.pages)) {
    const dest = path.join(output, file.path)
    fs.mkdirSync(path.dirname(dest), { recursive: true })
    fs.writeFileSync(dest, file.content)
  }
  for (const attachment of summary.attachmentFiles ?? []) {
    fs.writeFileSync(path.join(output, 'attachments', attachment.name), attachment.data)
  }
  console.log(`Imported ${summary.imported} pages and ${summary.attachments.length} attachments into ${output}`)
  for (const skip of summary.skipped) console.log(`Skipped ${skip.title}: ${skip.reason}`)
}

void main()
