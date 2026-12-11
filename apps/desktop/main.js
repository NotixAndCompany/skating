// Приложение «Тренер» для Windows: окно с сайтом. Правки сайта приходят сами, пересобирать EXE не нужно.
// Без интернета: страница из кэша сайта (service worker), если его ещё нет — копия страницы внутри приложения
// под тем же адресом, чтобы данные вкладки «Ученики» не терялись.
const { app, BrowserWindow, shell, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const { checkForUpdate } = require('./updater');

const TB = 36; // высота верхней полосы, px
const TB_CSS = `:root{--sat:${TB}px!important}
#app-drag{position:fixed;top:0;left:0;right:150px;height:${TB}px;z-index:40;-webkit-app-region:drag;display:flex;align-items:center;padding:0 14px;color:#8fa1b3;font:600 12px/1 'Golos Text',system-ui,sans-serif;letter-spacing:.02em;user-select:none}`;
const TB_JS = `if(!document.getElementById('app-drag')){const d=document.createElement('div');d.id='app-drag';d.textContent='Тренер';document.body.appendChild(d)}`;
const SITE = 'https://notixandcompany.github.io/skating/';

if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 360, minHeight: 500,
    backgroundColor: '#0d1318',
    title: 'Тренер',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    // своя верхняя полоса в цветах приложения; кнопки окна Windows рисует поверх, в тон
    titleBarStyle: 'hidden',
    titleBarOverlay: { color: '#0f161c', symbolColor: '#e8eef5', height: TB },
    webPreferences: { contextIsolation: true, sandbox: true, spellcheck: false }
  });
  Menu.setApplicationMenu(null);

  let offlineShown = false;
  win.webContents.on('did-fail-load', (e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || offlineShown || code === -3) return; // -3 — переход отменён, это не ошибка сети
    offlineShown = true;
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    win.loadURL('data:text/html;charset=utf-8;base64,' + Buffer.from(html).toString('base64'), { baseURLForDataURL: SITE });
  });

  // внешние ссылки — в обычном браузере
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(SITE) && !url.startsWith('data:')) { e.preventDefault(); shell.openExternal(url); }
  });
  // F5 — обновить, Ctrl+колесо/Ctrl+= — масштаб
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && input.key === 'F5') { offlineShown = false; win.loadURL(SITE); }
  });

  win.webContents.on('dom-ready', () => { win.webContents.insertCSS(TB_CSS); win.webContents.executeJavaScript(TB_JS).catch(() => {}); });

  win.loadURL(SITE);
  win.webContents.once('did-finish-load', () => setTimeout(() => checkForUpdate(win), 3000)); // новая версия приложения на GitHub?
}

app.on('second-instance', () => {
  const w = BrowserWindow.getAllWindows()[0];
  if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
});
app.whenReady().then(createWindow);
app.on('window-all-closed', () => app.quit());
