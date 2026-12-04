// Lịch của tôi – app máy tính (Windows .exe / macOS .dmg)
// Dữ liệu lịch nằm trong thư mục dữ liệu người dùng của app (userData),
// KHÔNG nằm trong thư mục cài đặt, nên cài bản mới đè lên vẫn giữ nguyên lịch.
const { app, BrowserWindow, Tray, Menu, nativeImage, protocol, net, shell, ipcMain, screen, dialog, powerMonitor } = require('electron');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');

let autoUpdater = null;
try { autoUpdater = require('electron-updater').autoUpdater; } catch (e) { /* chạy thử khi chưa cài */ }

// Địa chỉ cố định app://lich/ – giữ nguyên qua mọi bản cập nhật để dữ liệu không bị tách ra
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }
]);

const ROOT = path.join(__dirname, '..');
const WWW = path.join(ROOT, 'www');
const ICON = path.join(ROOT, 'build', 'icon.png');
const TRAY = path.join(ROOT, 'build', 'tray.png');
const PRELOAD = path.join(__dirname, 'preload.js');

// Cài đặt riêng của bản máy tính (lưu trong thư mục dữ liệu, giữ qua các bản cập nhật)
const SETTINGS = () => path.join(app.getPath('userData'), 'desktop-settings.json');
let settings = { mini: true, autoStartAsked: false };
// Mở cùng máy ở chế độ ẩn (không bật cửa sổ chính, chỉ chạy ngầm ở khay)
const HIDDEN_START = process.argv.includes('--hidden') || (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAsHidden);
function loadSettings() { try { settings = { ...settings, ...JSON.parse(fs.readFileSync(SETTINGS(), 'utf8')) }; } catch (e) {} }
function saveSettings() { try { fs.writeFileSync(SETTINGS(), JSON.stringify(settings)); } catch (e) {} }

// ---------- cửa sổ nhỏ ở góc phải màn hình ----------
let mini = null;
let miniData = { cur: null, next: null, done: 0, total: 0 };
let alertData = null;
let alertTimer = null;
let miniExtra = 0; // chiều cao thêm khi mở phần cài đặt âm thanh trong cửa sổ nhỏ
const MINI_W = 340, MINI_H = 204, MINI_ALERT_H = 200;

function mainVisible() { return !!(win && win.isVisible() && !win.isMinimized()); }

function placeMini(h) {
  if (!mini) return;
  const wa = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  mini.setBounds({ x: Math.round(wa.x + wa.width - MINI_W - 12), y: Math.round(wa.y + wa.height - h - 12), width: MINI_W, height: h });
}

function createMini() {
  mini = new BrowserWindow({
    width: MINI_W, height: MINI_H, show: false, frame: false, transparent: true, backgroundColor: '#00000000', resizable: false,
    minimizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true,
    hasShadow: false, focusable: true, title: 'Lịch – cửa sổ nhỏ',
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, backgroundThrottling: false, autoplayPolicy: 'no-user-gesture-required' }
  });
  mini.setAlwaysOnTop(true, 'floating');
  if (process.platform === 'darwin') mini.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mini.loadURL('app://lich/mini.html');
  mini.webContents.on('did-finish-load', sendMini);
  mini.on('closed', () => { mini = null; });
}

function sendMini() { if (mini) mini.webContents.send('mini:data', { ...miniData, alert: alertData }); }

function showMini(isAlert) {
  if (!mini) createMini();
  placeMini(isAlert ? MINI_ALERT_H : MINI_H + miniExtra);
  sendMini();
  if (!mini.isVisible()) mini.showInactive();
}
function hideMini() { if (mini && mini.isVisible()) mini.hide(); }

// Quyết định có hiện cửa sổ nhỏ hay không
function refreshMini() {
  if (alertData) return showMini(true);
  if (settings.mini && !mainVisible()) showMini(false); else hideMini();
}

function clearAlert() { alertData = null; clearTimeout(alertTimer); refreshMini(); }

ipcMain.on('mini:update', (_e, d) => { miniData = d || miniData; sendMini(); });
ipcMain.on('mini:alert', (_e, d) => {
  if (!d) return;
  if (!d.force && mainVisible() && win.isFocused()) return; // đang mở app: popup trong app đã nhắc
  alertData = d;
  clearTimeout(alertTimer);
  alertTimer = setTimeout(clearAlert, 2 * 60 * 1000); // tự thu gọn sau 2 phút
  showMini(true);
});
ipcMain.on('mini:open', () => { alertData = null; clearTimeout(alertTimer); showWindow(); });
ipcMain.on('mini:done', (_e, id, k) => { if (win) win.webContents.send('main:markDone', id, k); clearAlert(); });
ipcMain.on('mini:snooze', (_e, id, k) => { if (win) win.webContents.send('main:snooze', id, k); clearAlert(); });
ipcMain.on('mini:dismiss', clearAlert);
ipcMain.on('mini:hide', () => { hideMini(); });
ipcMain.on('mini:resize', (_e, extra) => {
  miniExtra = Math.max(0, Math.min(400, Math.round(+extra) || 0));
  if (mini && mini.isVisible() && !alertData) placeMini(MINI_H + miniExtra);
});

let win = null;
let tray = null;
let quitting = false;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());
}

if (process.platform === 'win32') app.setAppUserModelId('com.lichcuatoi.app'); // để thông báo Windows hiện đúng tên app

function showWindow() {
  if (!win) return createWindow();
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 380,
    minHeight: 600,
    title: 'Lịch của tôi',
    icon: ICON,
    backgroundColor: '#f6f9ff',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false, // để nhắc lịch vẫn chạy khi cửa sổ thu nhỏ
      preload: PRELOAD
    }
  });
  win.loadURL('app://lich/index.html');
  win.once('ready-to-show', () => { if (!HIDDEN_START) win.show(); else setTimeout(refreshMini, 300); });

  // Liên kết ngoài mở bằng trình duyệt
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });

  // Bấm nút đóng: ẩn xuống khay/Dock để vẫn nhắc lịch. Thoát hẳn bằng menu khay hoặc Cmd+Q.
  win.on('close', e => {
    if (!quitting) { e.preventDefault(); win.hide(); }
  });
  win.on('closed', () => { win = null; });
  for (const ev of ['hide', 'minimize', 'show', 'restore', 'focus']) win.on(ev, () => setTimeout(refreshMini, 150));
}

function setAutoStart(on) {
  try { app.setLoginItemSettings({ openAtLogin: on, openAsHidden: true, args: on ? ['--hidden'] : [] }); } catch (e) {}
}

function buildTrayMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  return Menu.buildFromTemplate([
    { label: 'Mở Lịch của tôi', click: showWindow },
    { type: 'separator' },
    {
      label: 'Cửa sổ nhỏ ở góc màn hình khi chạy ngầm',
      type: 'checkbox',
      checked: settings.mini,
      click: item => { settings.mini = item.checked; saveSettings(); refreshMini(); tray.setContextMenu(buildTrayMenu()); }
    },
    {
      label: 'Khởi động cùng máy',
      type: 'checkbox',
      checked: login,
      click: item => { setAutoStart(item.checked); tray.setContextMenu(buildTrayMenu()); }
    },
    { label: 'Hiện cửa sổ nhỏ ngay', click: () => showMini(false) },
    { label: 'Kiểm tra bản cập nhật', enabled: !!(autoUpdater && app.isPackaged), click: () => checkUpdates(true) },
    { label: 'Phiên bản ' + app.getVersion(), enabled: false },
    { type: 'separator' },
    { label: 'Thoát', click: () => { quitting = true; app.quit(); } }
  ]);
}

app.whenReady().then(() => {
  loadSettings();
  // Phục vụ các file trong thư mục www qua app://lich/
  protocol.handle('app', req => {
    const u = new URL(req.url);
    let p = decodeURIComponent(u.pathname);
    if (!p || p === '/') p = '/index.html';
    const file = path.normalize(path.join(WWW, p));
    if (!file.startsWith(WWW)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

  createWindow();

  // Lần đầu chạy bản đóng gói: tự bật "khởi động cùng máy" để lịch luôn chạy ngầm (tắt được ở menu khay)
  if (app.isPackaged && !settings.autoStartAsked) { settings.autoStartAsked = true; saveSettings(); setAutoStart(true); }

  // Máy thức dậy sau khi ngủ: báo cửa sổ kiểm tra lại nhắc lịch/khoản định kỳ ngay
  try { powerMonitor.on('resume', () => { if (win) win.webContents.send('main:wake'); }); } catch (e) {}

  const img = nativeImage.createFromPath(TRAY).resize({ width: process.platform === 'darwin' ? 18 : 16, height: process.platform === 'darwin' ? 18 : 16 });
  tray = new Tray(img);
  tray.setToolTip('Lịch của tôi');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', showWindow);

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' }
    ]));
  } else {
    Menu.setApplicationMenu(null);
  }

  // Tự cập nhật từ GitHub Releases (Windows). Dữ liệu không bị ảnh hưởng.
  if (autoUpdater && app.isPackaged) {
    // App luôn chạy ngầm nên hiếm khi thoát hẳn: tải xong bản mới thì hỏi để khởi động lại ngay
    autoUpdater.autoInstallOnAppQuit = true;
    autoUpdater.on('update-downloaded', info => {
      dialog.showMessageBox({
        type: 'info', buttons: ['Cập nhật ngay', 'Để sau'], defaultId: 0, cancelId: 1,
        title: 'Lịch của tôi', message: 'Đã tải xong bản mới ' + (info && info.version ? info.version : ''),
        detail: 'Bấm "Cập nhật ngay" để khởi động lại app với bản mới. Dữ liệu lịch của bạn giữ nguyên.'
      }).then(r => { if (r.response === 0) { quitting = true; autoUpdater.quitAndInstall(true, true); } }).catch(() => {});
    });
    checkUpdates(false);
    setInterval(() => checkUpdates(false), 3 * 3600 * 1000);
  }
});

function checkUpdates(manual) {
  if (!autoUpdater || !app.isPackaged) return;
  autoUpdater.checkForUpdates().then(r => {
    const v = r && r.updateInfo && r.updateInfo.version;
    if (manual && (!v || v === app.getVersion())) dialog.showMessageBox({ type: 'info', title: 'Lịch của tôi', message: 'Bạn đang dùng bản mới nhất (' + app.getVersion() + ').' });
    else if (manual) dialog.showMessageBox({ type: 'info', title: 'Lịch của tôi', message: 'Đang tải bản ' + v + '… App sẽ hỏi khi tải xong.' });
  }).catch(err => { if (manual) dialog.showMessageBox({ type: 'warning', title: 'Lịch của tôi', message: 'Chưa kiểm tra được bản cập nhật.', detail: String(err && err.message || err).slice(0, 300) }); });
}

app.on('activate', showWindow);
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') { /* vẫn chạy ở khay */ } });
