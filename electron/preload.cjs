const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('mysticpad', {
  isDesktop: true,
  platform: process.platform,
  loadNotebook: () => ipcRenderer.invoke('notebook:load'),
  chooseNotebookFolder: () => ipcRenderer.invoke('notebook:choose'),
  newNotebookFolder: () => ipcRenderer.invoke('notebook:new'),
  savePage: (page) => ipcRenderer.invoke('notebook:savePage', page),
  deletePage: (page) => ipcRenderer.invoke('notebook:deletePage', page),
  saveAttachment: (attachment) => ipcRenderer.invoke('notebook:saveAttachment', attachment),
  readAttachment: (name) => ipcRenderer.invoke('notebook:readAttachment', name),
  deleteAttachment: (name) => ipcRenderer.invoke('notebook:deleteAttachment', name),
  createFolder: (rel) => ipcRenderer.invoke('notebook:createFolder', rel),
  deleteFolder: (rel) => ipcRenderer.invoke('notebook:deleteFolder', rel),
  exportMarkdown: () => ipcRenderer.invoke('notebook:export'),
  importVpdoc: () => ipcRenderer.invoke('notebook:importVpdoc'),
  onNotebookChanged: (callback) => {
    const listener = (_event, payload) => callback(payload)
    ipcRenderer.on('notebook:changed', listener)
    return () => ipcRenderer.removeListener('notebook:changed', listener)
  },
})
