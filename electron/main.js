// Lịch của tôi – app máy tính (Windows .exe / macOS .dmg)
// Dữ liệu lịch nằm trong thư mục dữ liệu người dùng của app (userData),
// KHÔNG nằm trong thư mục cài đặt, nên cài bản mới đè lên vẫn giữ nguyên lịch.
const { app, BrowserWindow, Tray, Menu, nativeImage, protocol, net, shell } = require('electron');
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
      backgroundThrottling: false // để nhắc lịch vẫn chạy khi cửa sổ thu nhỏ
    }
  });
  win.loadURL('app://lich/index.html');
  win.once('ready-to-show', () => win.show());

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
}

function buildTrayMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  return Menu.buildFromTemplate([
    { label: 'Mở Lịch của tôi', click: showWindow },
    { type: 'separator' },
    {
      label: 'Khởi động cùng máy',
      type: 'checkbox',
      checked: login,
      click: item => { app.setLoginItemSettings({ openAtLogin: item.checked, openAsHidden: true }); tray.setContextMenu(buildTrayMenu()); }
    },
    { label: 'Kiểm tra bản cập nhật', enabled: !!(autoUpdater && app.isPackaged), click: () => autoUpdater.checkForUpdatesAndNotify().catch(() => {}) },
    { label: 'Phiên bản ' + app.getVersion(), enabled: false },
    { type: 'separator' },
    { label: 'Thoát', click: () => { quitting = true; app.quit(); } }
  ]);
}

app.whenReady().then(() => {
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
    autoUpdater.checkForUpdatesAndNotify().catch(() => {});
    setInterval(() => autoUpdater.checkForUpdatesAndNotify().catch(() => {}), 6 * 3600 * 1000);
  }
});

app.on('activate', showWindow);
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') { /* vẫn chạy ở khay */ } });
