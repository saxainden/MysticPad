# MysticPad

MysticPad is a Markdown personal wiki inspired by VoodooPad. Select any word or phrase, press `Ctrl/Cmd+L`, and MysticPad creates or opens the linked page immediately.

It runs as a desktop app on Linux, macOS, and Windows, and as a live web preview in the browser. Desktop notebooks are ordinary folders of Markdown files, nested directories, scripts, images, and other attachments, so they can live in Dropbox or Google Drive.

## Core workflow

1. Select a word or phrase in the editor.
2. Press `Ctrl+L` (Windows/Linux) or `Cmd+L` (macOS), use the toolbar button **Link to Page & Open**, or right-click and choose **Link to Page & Open**.
3. If a page with that title already exists, MysticPad links to it and opens it. Otherwise it creates the page and jumps into it.
4. Use **Back** / **Forward** (`Alt+Left` / `Alt+Right`, or `Ctrl/Cmd+[` / `Ctrl/Cmd+]`) to return.

Wiki links use `[[Page Title]]`. Existing page titles are auto-linked case-insensitively unless you turn **Auto-link** off.

Open **Help** inside the app with the **?** button, `F1`, or `Cmd+?` on macOS.

## Features

- Markdown editing with split, edit, and preview modes
- Clickable wiki links and auto-recognized page titles
- Left sidebar index as a collapsible folder tree of pages, scripts, images, and files
- Nested folders backed by real subdirectories in a desktop notebook
- Store arbitrary files by drag-and-drop or upload into `attachments/`, `files/`, or the selected folder
- Inline image preview, in-app editing of text and code files, and download/open for PDFs and other binaries
- Link to stored files from any Markdown page
- Backlinks panel
- Instant search / quick-open (`Ctrl/Cmd+K`) for pages and files
- Light and dark mode
- In-app Help sheet
- VoodooPad `.vpdoc` import, including RTF/RTFD pages and embedded images
- Desktop notebooks stored as a sync-friendly folder
- Web preview storage in IndexedDB, with import/export of `.vpdoc`, `.zip`, and `.md`

## Folders, scripts, images, and files

The sidebar lists everything in the notebook:

- Pages (`.md` files)
- Nested folders
- Images, PDFs, scripts, and other files

Use **New Folder** to create a nested folder. Select a folder first if you want the new folder, page, or upload to land inside it. Collapse or expand folders with the disclosure triangle.

Drop files onto the editor, the sidebar, or a folder row, or use **Add files**. Images default to `attachments/`. Scripts and other files default to `files/`. If a folder is selected, uploads go into that folder.

Examples:

```md
![diagram](attachments/diagram.png)
[deploy](files/deploy.sh)
[notes](Projects/research/notes.json)
```

Click a stored file in the sidebar or a Markdown file link to open it:

- Images preview inline
- Text and code files such as `.sh`, `.py`, `.js`, `.json`, and `.txt` open in an editor
- PDFs preview in the app when the browser or desktop runtime can display them
- Other binary files can be downloaded or opened

On the desktop app, every sidebar folder is a real subdirectory. Dropbox and Google Drive therefore sync the same tree you see in MysticPad.

## Web preview

```bash
npm install
npm run dev
```

If `NODE_ENV=production` is set, install development tools as well:

```bash
npm install --include=dev
```

Open the local URL Vite prints. The browser notebook is saved in IndexedDB and starts with starter pages that explain select-to-link, plus a sample nested `Guides` folder and `files/hello.sh`.

Useful web actions:

- **Import .vpdoc / .zip / .md**
- **Import .vpdoc folder**
- **Try sample VoodooPad import**
- **Export Markdown** (downloads a zip of pages, nested folders, `attachments/`, and `files/`)
- **Reset starter notebook**

The web preview is useful for trying MysticPad quickly. For Dropbox or Google Drive sync, use the desktop app and open a real folder.

## Desktop app

```bash
npm install
npm run dev:electron
```

If `NODE_ENV=production` is set, use `npm install --include=dev` so Electron and the other build tools are installed.

Desktop notebooks are folders, not a single SQLite file. Each page is a Markdown file with lightweight YAML frontmatter (`title`, `id`, `created`, `updated`). Nested pages live in subdirectories such as `Guides/Using Folders.md`. Attachments live in `attachments/`, scripts and other files live in `files/` or any folder you choose. A rebuildable index cache is stored outside the notebook folder in the app's user-data directory.

Use **Open Notebook Folder** to point MysticPad at any folder, including one inside Dropbox or Google Drive. Use **New Notebook** to create a folder.

Default desktop notebook location: `Documents/MysticPad Notebook`.

## Dropbox and Google Drive

1. Create or choose a folder such as `Dropbox/MysticPad` or `Google Drive/MysticPad`.
2. In the desktop app, choose **Open Notebook Folder** and select that folder.
3. Repeat on your other Linux, macOS, or Windows machines.

Because each page is a separate `.md` file and nested folders are real directories, Dropbox and Google Drive can sync page-level and file-level changes without rewriting a monolithic database. MysticPad watches the folder and reloads added, changed, or deleted pages and files. If the current page has unsaved edits, MysticPad asks whether to reload from disk or keep your edits.

If a sync client writes a conflicted copy such as `Welcome (conflicted copy 2026-12-23).md`, MysticPad leaves that file out of the page tree and shows it in the conflict banner so you can merge it by hand.

Avoid editing the same page or file on two machines before the first machine has finished syncing.

## Import from VoodooPad

MysticPad can import:

- a `.vpdoc` bundle/folder containing `store.vpsqlite` and `pages/`
- a zipped `.vpdoc`
- a bare `store.vpsqlite` file

The importer reads the VoodooPad SQLite `pages` table (`key`, `displayName`, `uti`, `data` / `vp_data`) and converts:

- plain text
- Markdown
- HTML
- RTF
- RTFD packages, including serialized rich-text page data

Embedded RTF pictures and RTFD attachments are copied into `attachments/` and rewritten as `![...](attachments/...)` Markdown links. TIFF images from older notebooks are converted for display when possible.

After import, MysticPad shows a summary of pages imported, skipped items, and attachments.

CLI helper:

```bash
npm run import-vpdoc -- ./MyNotes.vpdoc ./imported-notebook
```

## Desktop builds

Build on the target operating system when you can. `electron-builder` can produce some Windows artifacts from Linux, but macOS `.dmg` builds need macOS.

If `NODE_ENV=production` is set, run `npm install --include=dev` first so `electron-builder`, TypeScript, and the other packaging tools are available.

```bash
# Linux: AppImage, .deb, .rpm, and Arch .pacman
npm run dist:linux

# Linux, one format at a time
npm run dist:linux:appimage
npm run dist:linux:deb
npm run dist:linux:rpm
npm run dist:linux:arch

# macOS: .dmg
npm run dist:mac

# Windows: NSIS installer / .exe
npm run dist:win
```

Artifacts are written to `release/`. The installer product name is **MysticPad**.

### Troubleshooting `tsc: command not found`

`npm run build` and the `dist:*` scripts run `tsc -b` before Vite. If that fails with `tsc: command not found`, TypeScript is missing from `node_modules`, often because npm skipped development dependencies.

Check whether `tsc` is installed and whether npm is configured to skip dev dependencies:

```bash
ls node_modules/.bin/tsc
npm config get omit
```

If `npm config get omit` prints `dev`, clear it:

```bash
npm config delete omit
```

Then reinstall development dependencies:

```bash
NODE_ENV=development npm install --include=dev
```

### Debian / Ubuntu

```bash
npm run dist:linux:deb
sudo apt install ./release/mysticpad_*.deb
```

### Fedora / RHEL / openSUSE

```bash
npm run dist:linux:rpm
sudo dnf install ./release/mysticpad-*.rpm
```

On openSUSE, use `sudo zypper install ./release/mysticpad-*.rpm`.

### Arch Linux

```bash
npm run dist:linux:arch
sudo pacman -U release/mysticpad-*.pacman
```

Building the Arch package on Debian/Ubuntu needs `bsdtar` from `libarchive-tools`.

AppImage on Arch also needs `fuse2`:

```bash
sudo pacman -S fuse2
```

### AppImage

```bash
npm run dist:linux:appimage
```

To build a fresh AppImage without invoking `tsc` (Vite compiles TypeScript directly):

```bash
npx vite build && npx electron-builder --linux AppImage
```

That writes `release/MysticPad-0.1.0.AppImage`, or the current version's AppImage in `release/`.

If the file is not executable yet:

```bash
chmod +x release/MysticPad-*.AppImage
```

Launch an already-built AppImage with:

```bash
./release/MysticPad-0.1.0.AppImage
```

AppImage requires FUSE. On Debian/Ubuntu install `libfuse2`; on Fedora install `fuse fuse-libs`.

You can also run a production build of the web UI with:

```bash
npm run build
npm run preview
```

## Tests

```bash
npm test
npm run build
npm run lint
```

Tests cover page creation, select-to-link and open, backlinks, auto-linking, search, nested folder notebooks, stored files, folder sync helpers, and `.vpdoc` import of plain text, Markdown, RTF, and RTFD pages with images.

## Keyboard shortcuts

| Action | Shortcut |
| --- | --- |
| Link selection to a page and open it | `Ctrl/Cmd+L` |
| Quick open / search | `Ctrl/Cmd+K` |
| New page | `Ctrl/Cmd+N` |
| Help | `F1` or `?` (`Cmd+?` on macOS) |
| Back | `Alt+Left` or `Ctrl/Cmd+[` |
| Forward | `Alt+Right` or `Ctrl/Cmd+]` |
| Cycle edit / split / preview | `Ctrl/Cmd+E` |
| Save | `Ctrl/Cmd+S` |
