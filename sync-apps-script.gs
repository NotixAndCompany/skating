/**
 * Синхронизация данных страницы «Тренер» между устройствами (ученики, финансы, заметки, типы недель).
 * Вставьте этот код в новую Google Таблицу: Расширения → Apps Script.
 * Параметры проекта → Свойства скрипта → добавьте SYNC_KEY со своим ключом (его придумывает страница).
 * Развернуть → Новое развёртывание → Веб-приложение: выполнять от имени «я», доступ «все».
 * Без ключа скрипт ничего не отдаёт и не принимает. Данные лежат в листе «sync» этой таблицы.
 */
const SHEET = 'sync';
const HEAD = ['set', 'id', 'u', 'del', 'json', 'updated'];

function sheet_() {
  const ss = SpreadsheetApp.getActive();
  return ss.getSheetByName(SHEET) || ss.insertSheet(SHEET);
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return json_({ ok: true, info: 'trener-sync' });
}

/* Запрос: {key, recs:[{s, id, u, d, j}]}. Ответ: все записи после слияния: побеждает запись с большим u (время правки). */
function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) {}
  const key = PropertiesService.getScriptProperties().getProperty('SYNC_KEY');
  if (!key || body.key !== key) return json_({ ok: false, error: 'key' });
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const sh = sheet_();
    const vals = sh.getDataRange().getValues();
    const map = {};
    for (let i = 1; i < vals.length; i++) {
      const r = vals[i];
      if (!r[0]) continue;
      map[r[0] + '|' + r[1]] = { s: String(r[0]), id: String(r[1]), u: Number(r[2]) || 0, d: Number(r[3]) ? 1 : 0, j: String(r[4] || '') };
    }
    (body.recs || []).forEach(function (r) {
      if (!r || !r.s || r.id === undefined) return;
      const k = r.s + '|' + r.id, old = map[k], u = Number(r.u) || 0;
      if (!old || u > old.u) map[k] = { s: String(r.s), id: String(r.id), u: u, d: r.d ? 1 : 0, j: r.d ? '' : String(r.j || '') };
    });
    const all = Object.keys(map).map(function (k) { return map[k]; });
    const rows = [HEAD].concat(all.map(function (r) { return [r.s, r.id, r.u, r.d, r.j, new Date(r.u).toISOString()]; }));
    sh.clearContents();
    sh.getRange(1, 1, rows.length, HEAD.length).setNumberFormat('@').setValues(rows);
    return json_({ ok: true, recs: all });
  } finally {
    lock.release();
  }
}
