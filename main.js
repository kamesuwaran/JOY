const { app, BrowserWindow, Tray, Menu, ipcMain, screen, dialog, nativeImage, nativeTheme, powerMonitor } = require('electron');
const fs = require('fs'), path = require('path'), { execFile } = require('child_process');

let s = { enabled: true, every: 30, theme: 'system', quiet: true, from: '22:00', to: '08:00',
  chars: ['joy', 'cat', 'bear', 'bunny', 'cloud', 'star'], day: '', count: 0, pausedUntil: 0, asked: false };
let tray, popup, panel, timer, file;
const web = { preload: path.join(__dirname, 'preload.js') };
const today = () => new Date().toDateString();
const save = () => fs.writeFileSync(file, JSON.stringify(s));
const state = () => ({ ...s, count: s.day === today() ? s.count : 0, login: app.getLoginItemSettings().openAtLogin });

const run = (cmd, args) => new Promise(r => execFile(cmd, args, { timeout: 3000 }, (e, out) => r(e ? '' : out)));
const BUSY = /Keynote|PowerPoint|zoom\.us|Teams|Webex|FaceTime|Steam|OBS|Minecraft|Roblox/i;
async function busy() {
  if (powerMonitor.getSystemIdleTime() > 300) return true;          // you're away
  const a = await run('/usr/bin/pmset', ['-g', 'assertions']);       // video, slideshow, call, most games
  if (/PreventUserIdleDisplaySleep\s+1/.test(a)) return true;
  const front = (await run('/usr/bin/lsappinfo', ['front'])).trim();
  return !!front && BUSY.test(await run('/usr/bin/lsappinfo', ['info', '-only', 'name', front]));
}
function quietNow() {
  if (!s.quiet || s.from === s.to) return false;
  const n = new Date().toTimeString().slice(0, 5);
  return s.from < s.to ? n >= s.from && n < s.to : n >= s.from || n < s.to;
}
function schedule() {
  clearTimeout(timer);
  if (!s.enabled) return;
  timer = setTimeout(async () => {
    if (Date.now() > s.pausedUntil && !quietNow() && !(await busy())) pop('hello');
    schedule();
  }, s.every * 60000 * (0.6 + Math.random() * 0.8));
}
function pop(kind) {
  if (popup && !popup.isDestroyed()) popup.destroy();
  const list = s.chars.length ? s.chars : ['joy'];
  const c = list[Math.floor(Math.random() * list.length)];
  const { workArea: a } = screen.getPrimaryDisplay();
  const w = popup = new BrowserWindow({ width: 360, height: 310, x: a.x + a.width - 372, y: a.y + 8,
    type: 'panel', frame: false, transparent: true, hasShadow: false, resizable: false, show: false,
    alwaysOnTop: true, acceptFirstMouse: true, webPreferences: web });
  w.loadFile('popup.html', { query: { c, kind } });
  w.once('ready-to-show', () => w.showInactive());
}
function bump() {
  if (s.day !== today()) { s.day = today(); s.count = 0; }
  s.count++; save();
  if (panel && !panel.isDestroyed()) panel.webContents.send('state', state());
}
const act = kind => { bump(); pop(kind); };
function openPanel() {
  if (panel && !panel.isDestroyed()) { panel.show(); return app.focus({ steal: true }); }
  panel = new BrowserWindow({ width: 420, height: 720, title: 'JOY', titleBarStyle: 'hiddenInset',
    vibrancy: 'under-window', visualEffectState: 'active', backgroundColor: '#00000000', webPreferences: web });
  panel.loadFile('panel.html');
  app.focus({ steal: true });
}
function apply() {
  nativeTheme.themeSource = s.theme; save(); schedule();
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Give me happiness', click: () => act('happy') },
    { label: 'Send me a surprise', click: () => act('surprise') },
    { type: 'separator' },
    { label: 'Pop-ups on', type: 'checkbox', checked: s.enabled, click: i => { s.enabled = i.checked; s.pausedUntil = 0; apply(); } },
    { label: 'Pause for 1 hour', click: () => { s.pausedUntil = Date.now() + 36e5; save(); } },
    { label: 'Open JOY…', click: openPanel },
    { label: 'Quit JOY', role: 'quit' }
  ]));
}
ipcMain.handle('get', () => state());
ipcMain.handle('set', (_, p) => {
  if ('login' in p) app.setLoginItemSettings({ openAtLogin: p.login });
  else { Object.assign(s, p); apply(); }
  return state();
});
ipcMain.on('do', (e, name) => {
  if (name === 'close') BrowserWindow.fromWebContents(e.sender)?.close();
  else if (name === 'tap') bump();
  else act(name);
});

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(async () => {
  file = path.join(app.getPath('userData'), 'settings.json');
  try { Object.assign(s, JSON.parse(fs.readFileSync(file))); } catch {}
  app.dock?.hide();
  tray = new Tray(nativeImage.createEmpty()); tray.setTitle('💗');
  apply();
  app.on('second-instance', openPanel);
  app.on('activate', openPanel);
  if (!s.asked) {
    openPanel();
    if (app.isPackaged) {
      const { response } = await dialog.showMessageBox({ message: 'Start JOY when you log in?', buttons: ['Yes, please', 'Not now'], cancelId: 1 });
      app.setLoginItemSettings({ openAtLogin: response === 0 });
      s.asked = true; save();
    }
  }
});
app.on('window-all-closed', () => {});   // keep running in the menu bar
