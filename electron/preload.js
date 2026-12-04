// Cầu nối an toàn giữa giao diện và phần máy tính (Electron)
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('lichDesktop', {
  // cửa sổ chính gửi tóm tắt lịch hôm nay và lời nhắc
  update: data => ipcRenderer.send('mini:update', data),
  alert: data => ipcRenderer.send('mini:alert', data),
  onMarkDone: cb => ipcRenderer.on('main:markDone', (_e, id, k) => cb(id, k)),
  onWake: cb => ipcRenderer.on('main:wake', () => cb()),
  onSnooze: cb => ipcRenderer.on('main:snooze', (_e, id, k) => cb(id, k)),
  // cửa sổ nhỏ ở góc màn hình
  onData: cb => ipcRenderer.on('mini:data', (_e, d) => cb(d)),
  openMain: () => ipcRenderer.send('mini:open'),
  markDone: (id, k) => ipcRenderer.send('mini:done', id, k),
  snooze: (id, k) => ipcRenderer.send('mini:snooze', id, k),
  dismiss: () => ipcRenderer.send('mini:dismiss'),
  hide: () => ipcRenderer.send('mini:hide'),
  resize: extra => ipcRenderer.send('mini:resize', extra)
});
