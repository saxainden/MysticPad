import { makeAttachment, type NotebookAttachment } from './attachments'
import { createId, now } from './ids'
import type { NotebookSettings, WikiPage } from './types'
import { DEFAULT_SETTINGS } from './types'

export const STARTER_SETTINGS: NotebookSettings = { ...DEFAULT_SETTINGS }

export const STARTER_FOLDERS = ['attachments', 'files', 'Guides']

export function createStarterPages(): WikiPage[] {
  const stamp = now()
  const page = (title: string, content: string, filename: string): WikiPage => ({
    id: createId(),
    title,
    content,
    createdAt: stamp,
    updatedAt: stamp,
    filename,
  })

  return [
    page(
      'Welcome',
      `# Welcome to MysticPad

MysticPad is a Markdown personal wiki. Pages live as ordinary notes, and any word or phrase can become a link.

## Try the core gesture

1. Select the words **Select to Link** in this sentence.
2. Press **Ctrl+L** (Windows/Linux) or **Cmd+L** (macOS).
3. MysticPad creates that page if needed, inserts a wiki link, and opens it immediately.
4. Use **Back** to return here.

You can do the same from the toolbar button **Link to Page & Open**, or by right-clicking a selection.

Existing pages such as Keyboard Shortcuts and Images and Attachments are recognized automatically, even without brackets.

The left sidebar is a folder tree of pages, scripts, images, and other files. Nested folders match real subdirectories in a desktop notebook.

Drop an image onto the editor to store it in \`attachments/\` and insert a Markdown image link.

Open **Help** with the **?** button or **F1** for shortcuts, files, import, and Dropbox or Google Drive sync.
`,
      'Welcome.md',
    ),
    page(
      'Select to Link',
      `# Select to Link

This page exists so you can practice jumping between notes.

Select **Welcome** and press Ctrl/Cmd+L to link back.

Wiki links look like this: [[Welcome]] and [[Keyboard Shortcuts]].
`,
      'Select to Link.md',
    ),
    page(
      'Keyboard Shortcuts',
      `# Keyboard Shortcuts

| Action | Shortcut |
| --- | --- |
| Link selection to a page and open it | Ctrl/Cmd+L |
| Quick open / search | Ctrl/Cmd+K |
| New page | Ctrl/Cmd+N |
| Help | F1 or ? |
| Back | Alt+Left or Ctrl/Cmd+[ |
| Forward | Alt+Right or Ctrl/Cmd+] |
| Toggle preview | Ctrl/Cmd+E |
| Save | Ctrl/Cmd+S |

See also Welcome and Images and Attachments.
`,
      'Keyboard Shortcuts.md',
    ),
    page(
      'Images and Attachments',
      `# Images and Attachments

Drop image files onto the editor, or paste them, to copy them into the notebook \`attachments/\` folder.

Scripts and other files go into \`files/\`, or into any nested folder you select in the sidebar.

Imported VoodooPad rich-text pages keep their pictures the same way:

\`![photo](attachments/photo.png)\`

The preview pane renders those images inline. TIFF files from older notebooks are converted for display when possible.

A sample script is stored at [hello.sh](files/hello.sh).

Return to Welcome when you are ready.
`,
      'Images and Attachments.md',
    ),
    page(
      'Import from VoodooPad',
      `# Import from VoodooPad

Use **Import .vpdoc** to bring in a VoodooPad notebook.

MysticPad reads:

- a \`.vpdoc\` folder with \`store.vpsqlite\` and \`pages/\`
- a zipped \`.vpdoc\`
- a bare \`store.vpsqlite\` file

Plain text, Markdown, HTML, RTF, and RTFD pages are converted to Markdown. Embedded pictures are extracted into \`attachments/\`.

A sample import is available from the Import dialog in the web preview.
`,
      'Import from VoodooPad.md',
    ),
    page(
      'Using Folders',
      `# Using Folders

Create nested folders from the sidebar. Pages, scripts, images, and other files live in those folders.

On the desktop app, each folder is a real subdirectory, so Dropbox and Google Drive sync the same tree you see in MysticPad.

Open [hello.sh](files/hello.sh) from the sidebar to view or edit a stored script.
`,
      'Guides/Using Folders.md',
    ),
  ]
}

export function createStarterFiles(): NotebookAttachment[] {
  const script = `#!/bin/sh
echo "Hello from MysticPad"
`
  return [makeAttachment('hello.sh', new TextEncoder().encode(script), 'files/hello.sh')]
}
