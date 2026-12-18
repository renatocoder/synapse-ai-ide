const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('synapseAPI', {
  isElectron: true,
  platform: process.platform,
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  },
  storage: {
    load: () => ipcRenderer.invoke('storage:load'),
    save: (payload) => ipcRenderer.invoke('storage:save', payload),
  },
  fs: {
    openFolder: () => ipcRenderer.invoke('fs:openFolder'),
    saveFile: (args) => ipcRenderer.invoke('fs:saveFile', args),
  },
  ai: {
    chat: (req) => ipcRenderer.invoke('ai:chat', req),
    chatStream: (req) => ipcRenderer.invoke('ai:chatStream', req),
    onStreamEvent: (callback) => {
      if (typeof callback !== 'function') {
        return () => {};
      }
      const listener = (_event, payload) => callback(payload);
      ipcRenderer.on('ai:streamEvent', listener);
      return () => {
        ipcRenderer.removeListener('ai:streamEvent', listener);
      };
    },
    testProvider: (req) => ipcRenderer.invoke('ai:testProvider', req),
    syncBrainAll: (req) => ipcRenderer.invoke('ai:syncBrainAll', req),
  },
  bridges: {
    detectAll: () => ipcRenderer.invoke('bridges:detectAll'),
  },
  tools: {
    http: (req) => ipcRenderer.invoke('tool:http', req),
    shell: (req) => ipcRenderer.invoke('tool:shell', req),
    readFile: (req) => ipcRenderer.invoke('tool:readFile', req),
  },
  claude: {
    status: () => ipcRenderer.invoke('claude:status'),
    sendToSession: (req) => ipcRenderer.invoke('claude:sendToSession', req),
    syncBrainMd: (req) => ipcRenderer.invoke('claude:syncBrainMd', req),
  },
  vault: {
    openFolder: () => ipcRenderer.invoke('vault:openFolder'),
    saveNote: (req) => ipcRenderer.invoke('vault:saveNote', req),
  },
});
