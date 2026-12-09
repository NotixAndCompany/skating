// Сборка приложения для Windows: папка с Trener.exe и zip-архив в dist/.
// Запуск из корня проекта: node build.js && (cd apps/desktop && npm install && node build-exe.js)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');
const { iconPng, iconIco } = require('../../icon');

const ROOT = path.join(__dirname, '..', '..');
const pkg = require('./package.json');

// Свежая копия страницы и иконки рядом с main.js
fs.copyFileSync(path.join(ROOT, 'docs', 'index.html'), path.join(__dirname, 'index.html'));
fs.writeFileSync(path.join(__dirname, 'icon.png'), iconPng(256));
fs.writeFileSync(path.join(__dirname, 'icon.ico'), iconIco(256));

(async () => {
  const { packager } = require('@electron/packager');
  // Сборка во временной папке с латинским путём, потом результат переносится в dist/.
  const OUT = path.join(os.tmpdir(), 'skating-exe-build');
  fs.rmSync(OUT, { recursive: true, force: true });
  const [dir] = await packager({
    dir: __dirname,
    out: OUT,
    name: 'Trener',
    executableName: 'Trener',
    platform: 'win32',
    arch: 'x64',
    icon: path.join(__dirname, 'icon.ico'),
    overwrite: true,
    asar: true,
    prune: true,
    ignore: [/^\/out($|\/)/, /^\/build-exe\.js$/],
    win32metadata: { CompanyName: 'Skating Coach', FileDescription: 'Тренер — фигурное катание', ProductName: 'Тренер' },
    appVersion: pkg.version
  });
  const DIST = path.join(ROOT, 'dist');
  fs.mkdirSync(DIST, { recursive: true });
  const zip = path.join(DIST, `Trener-${pkg.version}-windows.zip`);
  fs.rmSync(zip, { force: true });
  const zipTmp = path.join(OUT, 'app.zip');
  execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${dir}\\*' -DestinationPath '${zipTmp}' -Force"`, { stdio: 'inherit' });
  fs.copyFileSync(zipTmp, zip);
  const folder = path.join(DIST, 'Trener-windows');
  fs.rmSync(folder, { recursive: true, force: true });
  fs.cpSync(dir, folder, { recursive: true });
  console.log('Готово:', zip, Math.round(fs.statSync(zip).size / 1048576), 'МБ;', 'папка:', folder);
})().catch(e => { console.error(e); process.exit(1); });
