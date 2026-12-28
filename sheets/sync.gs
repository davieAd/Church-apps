// Переносить дані з додатка в цю таблицю (щохвилини). Один раз запустіть setup().
const URL_ = 'https://ggupnkhuzgpzdrhjpgyu.supabase.co';
const KEY = 'sb_publishable_p3i3EYymhsI8fucLMBETag_f3pCpCXi';

function setup() {
  PropertiesService.getScriptProperties().setProperty('CODE', 'ВСТАВТЕ_КОД_СЮДИ');
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(1).create();
  sync();
}

function sync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  const code = PropertiesService.getScriptProperties().getProperty('CODE');
  const res = UrlFetchApp.fetch(URL_ + '/rest/v1/rpc/get_state', {
    method: 'post', contentType: 'application/json', headers: { apikey: KEY },
    payload: JSON.stringify({ code: code, since: 0 })
  });
  const apps = JSON.parse(res.getContentText()).apps;
  const sheet = SpreadsheetApp.getActive().getSheetByName('Додатки');
  const pri = { 'Високий': '1 - Високий', 'Середній': '2 - Середній', 'Низький': '3 - Низький' };
  apps.forEach(a => {
    const d = a.data;
    const last = sheet.getLastRow();
    const names = sheet.getRange(1, 4, last, 1).getValues();
    const notes = sheet.getRange(1, 4, last, 1).getNotes();
    let i = notes.findIndex(n => n[0] === a.id);
    if (i < 0) i = names.findIndex((n, k) => k > 0 && !notes[k][0] && n[0] === d.name);
    if (i < 0) { i = 1; while (i < names.length && names[i][0]) i++; }
    const row = i + 1;
    const fns = d.fns.map(f => {
      const fresh = f.added && Date.now() - Date.parse(f.added) < 14 * 864e5;
      return (fresh ? '🆕 ' : '• ') + f.name;
    }).join('\n');
    put(sheet, row, 1, pri[d.pri] || '');
    put(sheet, row, 2, d.deadline || '');
    put(sheet, row, 4, d.name);
    put(sheet, row, 5, d.desc || '');
    put(sheet, row, 6, fns);
    put(sheet, row, 8, d.git || '');
    sheet.getRange(row, 4).setNote(a.id);
  });
  lock.releaseLock();
}

function put(sheet, row, col, value) {
  const cell = sheet.getRange(row, col);
  const safe = /^[=+\-]/.test(value) ? "'" + value : value;
  if (cell.getDisplayValue() !== String(value)) cell.setValue(safe);
}
