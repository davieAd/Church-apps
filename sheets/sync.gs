// Двостороння синхронізація «додаток ↔ таблиця». Один раз запустіть setup().
const URL_ = 'https://ggupnkhuzgpzdrhjpgyu.supabase.co';
const KEY = 'sb_publishable_p3i3EYymhsI8fucLMBETag_f3pCpCXi';
const SHEET_ID = '1pN8G0NbZb2efsuFH4gcBUj_x31dgqjYFkE0RysvnRXg';
const PRI = { 'Високий': '1 - Високий', 'Середній': '2 - Середній', 'Низький': '3 - Низький' };

function setup() {
  PropertiesService.getScriptProperties().setProperty('CODE', 'ВСТАВТЕ_КОД_СЮДИ');
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t));
  // Правка в таблиці йде в додаток одразу, зміни з додатка приходять щохвилини.
  ScriptApp.newTrigger('sync').forSpreadsheet(SpreadsheetApp.openById(SHEET_ID)).onEdit().create();
  ScriptApp.newTrigger('sync').timeBased().everyMinutes(1).create();
  sync();
}

function rpc(fn, args) {
  const code = PropertiesService.getScriptProperties().getProperty('CODE');
  const res = UrlFetchApp.fetch(URL_ + '/rest/v1/rpc/' + fn, {
    method: 'post', contentType: 'application/json', headers: { apikey: KEY },
    payload: JSON.stringify(Object.assign({ code: code }, args)), muteHttpExceptions: true
  });
  if (res.getResponseCode() >= 300) throw new Error(res.getContentText());
  const text = res.getContentText();
  return text ? JSON.parse(text) : null;
}

const lines = t => String(t).split('\n')
  .map(s => s.replace(/^\s*(?:•|🆕|-)\s*/u, '').trim())
  .filter(s => s && !/^НОВЕ(\s|\(|:|$)/.test(s));

const fromSheet = v => ({
  pri: v[0].replace(/^\d\s*-\s*/, '').trim() || 'Не вказано', deadline: v[1].trim(), name: v[3].trim(),
  desc: v[4].trim(), fns: lines(v[5]).join('\n'), git: v[7].trim()
});

const fromApp = d => ({
  pri: d.pri || 'Не вказано', deadline: (d.deadline || '').trim(), name: (d.name || '').trim(),
  desc: (d.desc || '').trim(), fns: (d.fns || []).map(f => f.name.replace(/\n/g, ' ').trim()).join('\n'),
  git: (d.git || '').trim()
});

// Зберігаємо статуси функцій, коли в таблиці міняли тільки текст.
function applyFns(old, text) {
  const names = text ? text.split('\n') : [];
  const today = new Date().toISOString().slice(0, 10);
  return names.map((n, i) => {
    const same = old.find(f => f.name.replace(/\n/g, ' ').trim() === n);
    if (same) return same;
    if (old[i] && names.indexOf(old[i].name) < 0) return Object.assign({}, old[i], { name: n });
    return { name: n, status: 'pl', added: today };
  });
}

function sync() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try { run(); } finally { lock.releaseLock(); }
}

function run() {
  const props = PropertiesService.getScriptProperties();
  const sheet = SpreadsheetApp.openById(SHEET_ID).getSheetByName('Додатки');
  const apps = rpc('get_state', { since: 0 }).apps;
  const count = Math.max(sheet.getLastRow(), 2) - 1;
  const values = sheet.getRange(2, 1, count, 8).getDisplayValues();
  const notes = sheet.getRange(2, 4, count, 1).getNotes().map(n => n[0]);
  const rows = {};
  notes.forEach((n, i) => { if (n && !(n in rows)) rows[n] = i; });
  apps.forEach(a => {
    if (a.id in rows) return;
    const i = values.findIndex((v, k) => !notes[k] && v[3].trim() === (a.data.name || '').trim());
    if (i >= 0) { rows[a.id] = i; notes[i] = a.id; }
  });

  // Новий рядок у таблиці = новий додаток у «Заплановані».
  values.forEach((v, i) => {
    if (notes[i] || !v[3].trim()) return;
    const s = fromSheet(v);
    const id = 'a' + Utilities.getUuid();
    const data = { group: 'plan', name: s.name, pri: s.pri, desc: s.desc, deadline: s.deadline, git: s.git, fns: applyFns([], s.fns) };
    rpc('save_app', { app_id: id, app: data, expected: 0 });
    sheet.getRange(i + 2, 4).setNote(id);
    notes[i] = id; rows[id] = i;
    props.setProperty('s_' + id, JSON.stringify(s));
    apps.push({ id: id, ver: 1, data: data });
  });

  apps.forEach(a => {
    let i = rows[a.id];
    if (i === undefined) {
      i = 0;
      while (i < values.length && (notes[i] || values[i][3].trim())) i++;
      notes[i] = a.id;
    }
    const inApp = fromApp(a.data);
    const inSheet = values[i] && values[i][3].trim() ? fromSheet(values[i]) : null;
    const base = JSON.parse(props.getProperty('s_' + a.id) || 'null');
    const merged = {};
    Object.keys(inApp).forEach(k => {
      const edited = base && inSheet && inSheet[k] !== base[k] && !(k === 'name' && !inSheet.name);
      merged[k] = edited ? inSheet[k] : inApp[k];
    });
    let data = a.data;
    if (Object.keys(inApp).some(k => merged[k] !== inApp[k])) {
      data = Object.assign({}, a.data, merged, { fns: merged.fns === inApp.fns ? a.data.fns : applyFns(a.data.fns, merged.fns) });
      try { rpc('save_app', { app_id: a.id, app: data, expected: a.ver }); }
      catch (e) { console.log(e.message); return; } // спробуємо наступного разу
    }
    const row = i + 2;
    const fns = data.fns.map(f => (f.added && Date.now() - Date.parse(f.added) < 14 * 864e5 ? '🆕 ' : '• ') + f.name.replace(/\n/g, ' ')).join('\n');
    [[1, PRI[merged.pri] || ''], [2, merged.deadline], [4, merged.name], [5, merged.desc], [6, fns], [8, merged.git]]
      .forEach(c => put(sheet, row, c[0], c[1]));
    sheet.getRange(row, 4).setNote(a.id);
    props.setProperty('s_' + a.id, JSON.stringify(merged));
  });
}

function put(sheet, row, col, value) {
  const cell = sheet.getRange(row, col);
  if (cell.getDisplayValue() === value) return;
  if (col !== 1) cell.setNumberFormat('@'); // текст як є: без формул і перетворення дат
  cell.setValue(value);
}
