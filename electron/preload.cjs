const { contextBridge } = require('electron');

// Exposes minimal runtime metadata to the renderer with strict context isolation.
contextBridge.exposeInMainWorld('verseListenerDesktop', {
  isDesktop: true,
  platform: process.platform,
});
