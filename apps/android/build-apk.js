// Сборка APK без Android Studio и Gradle: aapt2 → javac → d8 → zipalign → apksigner.
// Инструменты берутся из Android SDK и OpenJDK, которые ставит Unity (пути ниже), либо из ANDROID_SDK / JAVA_HOME.
// Ключ подписи создаётся один раз в apps/android/keys/ (папка не попадает в git). Его нельзя терять:
// обновление приложения на телефоне ставится поверх только с тем же ключом.
// Запуск из корня проекта: node build.js && node apps/android/build-apk.js
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { iconPng, iconLayer } = require('../../icon');

const ROOT = path.join(__dirname, '..', '..');
const UNITY = 'C:/Program Files/Unity/Hub/Editor/2022.3.62f3/Editor/Data/PlaybackEngines/AndroidPlayer';
const SDK = process.env.ANDROID_SDK || UNITY + '/SDK';
const JAVA_HOME = process.env.JAVA_HOME || UNITY + '/OpenJDK';
const BT = SDK + '/build-tools/34.0.0';
const ANDROID_JAR = SDK + '/platforms/android-34/android.jar';
const VERSION = require('./version.json');

for (const p of [BT + '/aapt2.exe', ANDROID_JAR, JAVA_HOME + '/bin/javac.exe'])
  if (!fs.existsSync(p)) throw new Error('Не найдено: ' + p);

const env = { ...process.env, JAVA_HOME, PATH: path.join(JAVA_HOME, 'bin') + path.delimiter + process.env.PATH };
const q = s => '"' + s + '"';
const run = cmd => execSync(cmd, { env, stdio: ['ignore', 'pipe', 'inherit'] }).toString();

// Сборка идёт во временной папке с латинским путём: часть инструментов Android не любит кириллицу.
const W = path.join(os.tmpdir(), 'skating-apk-build');
fs.rmSync(W, { recursive: true, force: true });
fs.mkdirSync(W, { recursive: true });

/* иконки */
const DENS = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
for (const [d, px] of Object.entries(DENS)) {
  fs.mkdirSync(path.join(W, 'res', 'mipmap-' + d), { recursive: true });
  fs.writeFileSync(path.join(W, 'res', 'mipmap-' + d, 'ic_launcher.png'), iconPng(px, { round: true }));   // Android до 8.0
}
/* адаптивная иконка (Android 8+, на Pixel 13+ ещё и тематическая): слои 108 dp, знак внутри безопасной зоны */
fs.mkdirSync(path.join(W, 'res', 'drawable-nodpi'), { recursive: true });
fs.mkdirSync(path.join(W, 'res', 'mipmap-anydpi-v26'), { recursive: true });
for (const [name, layer] of [['ic_launcher_bg', 'bg'], ['ic_launcher_fg', 'fg'], ['ic_launcher_mono', 'mono']])
  fs.writeFileSync(path.join(W, 'res', 'drawable-nodpi', name + '.png'), iconLayer(432, layer));
fs.writeFileSync(path.join(W, 'res', 'mipmap-anydpi-v26', 'ic_launcher.xml'),
  '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n' +
  '  <background android:drawable="@drawable/ic_launcher_bg"/>\n  <foreground android:drawable="@drawable/ic_launcher_fg"/>\n  <monochrome android:drawable="@drawable/ic_launcher_mono"/>\n</adaptive-icon>\n');
/* копия страницы для работы без интернета */
fs.mkdirSync(path.join(W, 'assets'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'docs', 'index.html'), path.join(W, 'assets', 'index.html'));
fs.copyFileSync(path.join(__dirname, 'AndroidManifest.xml'), path.join(W, 'AndroidManifest.xml'));
fs.cpSync(path.join(__dirname, 'src'), path.join(W, 'src'), { recursive: true });

/* ключ подписи: создаётся один раз */
const KEYS = path.join(__dirname, 'keys');
const KS = path.join(KEYS, 'skating-coach.keystore'), KP = path.join(KEYS, 'keystore.json');
if (!fs.existsSync(KS)) {
  fs.mkdirSync(KEYS, { recursive: true });
  const pass = crypto.randomBytes(18).toString('base64url');
  run(`${q(JAVA_HOME + '/bin/keytool.exe')} -genkeypair -keystore ${q(path.join(W, 'k.keystore'))} -alias coach -keyalg RSA -keysize 2048 -validity 10000 -storepass ${pass} -keypass ${pass} -dname "CN=Skating Coach"`);
  fs.copyFileSync(path.join(W, 'k.keystore'), KS);
  fs.writeFileSync(KP, JSON.stringify({ alias: 'coach', pass }, null, 1));
  console.log('Создан ключ подписи:', KS, '— сохраните папку keys в надёжное место.');
}
const key = JSON.parse(fs.readFileSync(KP, 'utf8'));
fs.copyFileSync(KS, path.join(W, 'k.keystore'));

const at = p => path.join(W, p);
console.log('1/5 ресурсы');
run(`${q(BT + '/aapt2.exe')} compile --dir ${q(at('res'))} -o ${q(at('res.zip'))}`);
run(`${q(BT + '/aapt2.exe')} link -I ${q(ANDROID_JAR)} --manifest ${q(at('AndroidManifest.xml'))} -A ${q(at('assets'))} ` +
  `--min-sdk-version 24 --target-sdk-version 34 --version-code ${VERSION.code} --version-name ${VERSION.name} ` +
  `-o ${q(at('base.apk'))} ${q(at('res.zip'))}`);

console.log('2/5 javac');
const javaFiles = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.java') && javaFiles.push(p); } })(at('src'));
fs.mkdirSync(at('classes'));
run(`${q(JAVA_HOME + '/bin/javac.exe')} -encoding UTF-8 -source 8 -target 8 -nowarn -Xlint:-options -bootclasspath ${q(ANDROID_JAR)} -d ${q(at('classes'))} ${javaFiles.map(q).join(' ')}`);

console.log('3/5 d8');
const classFiles = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); fs.statSync(p).isDirectory() ? walk(p) : p.endsWith('.class') && classFiles.push(p); } })(at('classes'));
fs.mkdirSync(at('dex'));
run(`${q(BT + '/d8.bat')} --release --min-api 24 --lib ${q(ANDROID_JAR)} --output ${q(at('dex'))} ${classFiles.map(q).join(' ')}`);
run(`cd /d ${q(at('dex'))} && ${q(BT + '/aapt.exe')} add ${q(at('base.apk'))} classes.dex`);

console.log('4/5 zipalign');
run(`${q(BT + '/zipalign.exe')} -p -f 4 ${q(at('base.apk'))} ${q(at('aligned.apk'))}`);

console.log('5/5 подпись');
run(`${q(BT + '/apksigner.bat')} sign --ks ${q(at('k.keystore'))} --ks-key-alias ${key.alias} --ks-pass pass:${key.pass} --key-pass pass:${key.pass} --out ${q(at('app.apk'))} ${q(at('aligned.apk'))}`);
run(`${q(BT + '/apksigner.bat')} verify ${q(at('app.apk'))}`);

const DIST = path.join(ROOT, 'dist');
fs.mkdirSync(DIST, { recursive: true });
const out = path.join(DIST, `Trener-${VERSION.name}.apk`);
fs.copyFileSync(at('app.apk'), out);
console.log('Готово:', out, Math.round(fs.statSync(out).size / 1024), 'КБ');
