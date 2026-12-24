const { app, BrowserWindow, dialog, ipcMain, shell } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const JSZip = require('jszip')
const notebook = require('./notebook.cjs')

let mainWindow = null
let notebookPath = null
let watcher = null
let reloadTimer = null
const recentWrites = new Map()

function stateFile() {
  return path.join(app.getPath('userData'), 'state.json')
}

function cacheDir() {
  return path.join(app.getPath('userData'), 'indexes')
}

function defaultNotebookPath() {
  return path.join(app.getPath('documents'), 'MysticPad Notebook')
}

function resolveAppIcon() {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'icon.png') : null,
    process.resourcesPath ? path.join(process.resourcesPath, 'icons', '512x512.png') : null,
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icons', '512x512.png'),
    path.join(app.getAppPath(), 'build', 'icon.png'),
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch {
      // Ignore unreadable candidate paths and keep looking.
    }
  }
  return undefined
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
  } catch {
    return {}
  }
}

function writeState(next) {
  fs.mkdirSync(path.dirname(stateFile()), { recursive: true })
  fs.writeFileSync(stateFile(), JSON.stringify(next, null, 2))
}

function markWrite(filePath) {
  recentWrites.set(filePath, Date.now())
}

function recentlyWrote(filePath) {
  const stamp = recentWrites.get(filePath)
  return stamp && Date.now() - stamp < 1500
}

function snapshot() {
  const loaded = notebook.loadNotebook(notebookPath)
  notebook.writeIndexCache(cacheDir(), notebookPath, loaded)
  return loaded
}

function sendReload() {
  if (!mainWindow || !notebookPath) return
  mainWindow.webContents.send('notebook:changed', snapshot())
}

function startWatcher() {
  if (watcher) {
    watcher.close()
    watcher = null
  }
  if (!notebookPath) return
  watcher = fs.watch(notebookPath, { recursive: true }, (_event, filename) => {
    if (!filename) return
    const full = path.join(notebookPath, filename.toString())
    if (recentlyWrote(full)) return
    if (filename.toString().endsWith('.tmp')) return
    clearTimeout(reloadTimer)
    reloadTimer = setTimeout(sendReload, 250)
  })
}

function setNotebook(folder) {
  notebookPath = folder
  notebook.ensureNotebook(folder)
  writeState({ ...readState(), notebookPath: folder })
  startWatcher()
  return snapshot()
}

async function unzipIfNeeded(filePath, bytes) {
  const lower = filePath.toLowerCase()
  if (lower.endsWith('.zip') || lower.endsWith('.vpdoc')) {
    try {
      const zip = await JSZip.loadAsync(bytes)
      const files = {}
      for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue
        files[entry.name] = await entry.async('uint8array')
      }
      return files
    } catch {
      return { [path.basename(filePath)]: bytes }
    }
  }
  return { [path.basename(filePath)]: bytes }
}

function createWindow() {
  const icon = resolveAppIcon()
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 720,
    minHeight: 520,
    title: 'MysticPad',
    backgroundColor: '#f4efe6',
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  const devUrl = process.env.MYSTICPAD_DEV_URL
  if (devUrl) mainWindow.loadURL(devUrl)
  else mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

app.whenReady().then(() => {
  const stored = readState().notebookPath
  notebookPath = stored && fs.existsSync(stored) ? stored : defaultNotebookPath()
  notebook.ensureNotebook(notebookPath)
  startWatcher()

  ipcMain.handle('notebook:load', () => snapshot())
  ipcMain.handle('notebook:choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Open MysticPad Notebook Folder',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || !result.filePaths[0]) return null
    return setNotebook(result.filePaths[0])
  })
  ipcMain.handle('notebook:new', async () => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'New MysticPad Notebook Folder',
      defaultPath: path.join(app.getPath('documents'), 'MysticPad Notebook'),
      properties: ['createDirectory'],
    })
    if (result.canceled || !result.filePath) return null
    fs.mkdirSync(result.filePath, { recursive: true })
    return setNotebook(result.filePath)
  })
  ipcMain.handle('notebook:savePage', (_event, page) => {
    const saved = notebook.savePage(notebookPath, page)
    if (saved.filename) markWrite(path.join(notebookPath, saved.filename))
    notebook.writeIndexCache(cacheDir(), notebookPath, snapshot())
    return saved
  })
  ipcMain.handle('notebook:deletePage', (_event, page) => {
    notebook.deletePage(notebookPath, page)
    if (page.filename) markWrite(path.join(notebookPath, page.filename))
  })
  ipcMain.handle('notebook:saveAttachment', (_event, attachment) => {
    notebook.saveAttachment(notebookPath, attachment)
    markWrite(path.join(notebookPath, attachment.path || `attachments/${attachment.name}`))
  })
  ipcMain.handle('notebook:readAttachment', (_event, name) => notebook.readAttachment(notebookPath, name))
  ipcMain.handle('notebook:deleteAttachment', (_event, name) => {
    notebook.deleteAttachment(notebookPath, name)
    markWrite(path.join(notebookPath, name))
  })
  ipcMain.handle('notebook:createFolder', (_event, rel) => {
    notebook.createFolder(notebookPath, rel)
    markWrite(path.join(notebookPath, rel))
  })
  ipcMain.handle('notebook:deleteFolder', (_event, rel) => {
    const removed = notebook.deleteFolder(notebookPath, rel)
    if (removed) markWrite(path.join(notebookPath, rel))
    return removed
  })
  ipcMain.handle('notebook:export', async () => {
    await dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Export Markdown',
      message: 'This notebook is already a folder of Markdown files.',
      detail: notebookPath,
    })
    shell.openPath(notebookPath)
    return notebookPath
  })
  ipcMain.handle('notebook:importVpdoc', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Import VoodooPad .vpdoc',
      properties: ['openFile', 'openDirectory'],
      filters: [
        { name: 'VoodooPad', extensions: ['vpdoc', 'zip', 'vpsqlite', 'sqlite', 'db'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    })
    if (result.canceled || !result.filePaths[0]) return { canceled: true }
    const target = result.filePaths[0]
    const stat = fs.statSync(target)
    if (stat.isDirectory()) {
      return { canceled: false, files: notebook.walkFiles(target), source: path.basename(target) }
    }
    const bytes = new Uint8Array(fs.readFileSync(target))
    return { canceled: false, files: await unzipIfNeeded(target, bytes), source: path.basename(target) }
  })

  createWindow()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow()
})
