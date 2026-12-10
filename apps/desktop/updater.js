// Автообновление приложения «Тренер» для Windows: при запуске спрашивает у GitHub последнюю версию (Releases);
// если она новее, предлагает скачать zip, распаковать, заменить файлы приложения и перезапуститься.
// Данные («Ученики» и др.) лежат в профиле пользователя, а не рядом с exe, поэтому не теряются.
const { app, dialog, net, shell } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile, spawn } = require('child_process');
const { pipeline } = require('stream/promises');
const { Readable } = require('stream');

const API = 'https://api.github.com/repos/NotixAndCompany/skating/releases/latest';
const PAGE = 'https://github.com/NotixAndCompany/skating/releases/latest';

const nums = v => { const p = String(v).replace(/[^0-9.]/g, '').split('.').map(Number); return [p[0] || 0, p[1] || 0, p[2] || 0]; };
const newer = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

function writable(dir) {
  try { const f = path.join(dir, '.write-test'); fs.writeFileSync(f, ''); fs.unlinkSync(f); return true; } catch (e) { return false; }
}
const run = (cmd, args) => new Promise((res, rej) => execFile(cmd, args, { windowsHide: true }, e => e ? rej(e) : res()));

async function checkForUpdate(win) {
  if (!app.isPackaged) return;
  try {
    const r = await net.fetch(API, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return;
    const rel = await r.json();
    const asset = (rel.assets || []).find(a => /windows\.zip$/i.test(a.name));
    if (!asset || !newer(rel.tag_name, app.getVersion())) return;
    const shown = String(rel.tag_name).replace(/^v/, '');
    const dir = path.dirname(process.execPath);
    const canReplace = writable(dir);
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', title: 'Обновление', buttons: [canReplace ? 'Обновить' : 'Открыть страницу загрузки', 'Позже'], defaultId: 0, cancelId: 1,
      message: `Доступна версия ${shown}`,
      detail: canReplace ? 'Приложение скачает её, перезапустится и откроется снова. Данные сохранятся.'
                         : 'Папка с приложением защищена от записи, поэтому заменить файлы автоматически нельзя. Скачайте архив вручную.'
    });
    if (response !== 0) return;
    if (!canReplace) { shell.openExternal(PAGE); return; }

    win.setProgressBar(2); // бегущая полоска на значке
    const work = fs.mkdtempSync(path.join(os.tmpdir(), 'trener-update-'));
    const zip = path.join(work, 'update.zip'), out = path.join(work, 'files');
    const d = await net.fetch(asset.browser_download_url);
    if (!d.ok) throw new Error('HTTP ' + d.status);
    await pipeline(Readable.fromWeb(d.body), fs.createWriteStream(zip));
    await run('powershell.exe', ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${out}' -Force`]);
    if (!fs.existsSync(path.join(out, path.basename(process.execPath)))) throw new Error('в архиве нет приложения');

    // Заменяем файлы уже после выхода: robocopy повторяет попытки, пока старые файлы заняты
    const ps1 = path.join(work, 'update.ps1');
    const exe = path.join(dir, path.basename(process.execPath));
    fs.writeFileSync(ps1, '﻿' +
      'Start-Sleep -Seconds 2\r\n' +
      `robocopy '${out}' '${dir}' /E /R:60 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null\r\n` +
      `Start-Process -FilePath '${exe}'\r\n`, 'utf8');
    spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', ps1],
      { detached: true, stdio: 'ignore', windowsHide: true }).unref();
    app.quit();
  } catch (e) {
    try { win.setProgressBar(-1); } catch (_) { }
    if (e && /^(HTTP|в архиве)/.test(e.message || '')) dialog.showMessageBox(win, { type: 'warning', message: 'Не удалось обновить', detail: String(e.message) });
    // нет сети: ничего не показываем, проверим при следующем запуске
  }
}

module.exports = { checkForUpdate };
