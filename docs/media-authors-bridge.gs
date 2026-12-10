// Bound to the working Google copy. Deploy as a web app executing as the owner.
// Writes only to the explicit workbook: membership D, aliases E/F, cohort G and size B.
const WORKBOOK_ID = '14pPkKu5bawgFWmbg5mbongAyCr4n0z-2LAUsfOtxiAk';
const AUTH_URL = 'https://wlqwwhshqrqanapsnsik.supabase.co';

function json_(value) { return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON); }
function key_(value) { return String(value || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim(); }
function personKey_(value) { return key_(value).split(' ').sort().join(' '); }
function lines_(value) { return String(value || '').split(/[\r\n]+/).map(function(v) { return v.trim(); }).filter(Boolean); }
function mergeLines_(before, added) { var result = lines_(before); added.forEach(function(v) { if (!result.some(function(x) { return key_(x) === key_(v); })) result.push(v); }); return result.join('\n'); }
function assignment_(book, rows, body, target) {
  var sourceName = String(body.sourceName || '').trim(), channels = body.channels;
  if (sourceName.length < 2 || sourceName.length > 200 || !Array.isArray(channels) || channels.length < 1 || channels.length > 20 || channels.some(function(c) { return typeof c !== 'string' || c.length > 300 || !c.trim(); })) throw new Error('Выберите каналы автора и укажите его полное имя.');
  var actual = {};
  ['10 сезон', '11 сезон'].forEach(function(title) {
    var values = book.getSheetByName(title).getDataRange().getValues(), header = values.shift() || [];
    var fio = header.indexOf('ФИО'), channel = header.indexOf('Канал/группа');
    if (fio < 0 || channel < 0) throw new Error('Не удалось проверить автора по выгрузке.');
    values.forEach(function(row) { if (key_(row[fio]) === key_(sourceName)) actual[key_(row[channel])] = String(row[channel] || '').trim(); });
  });
  channels = channels.map(function(c) { var found = actual[key_(c)]; if (!found) throw new Error('Канал не найден у этого автора в выгрузке. Обновите страницу.'); return found; });
  rows.forEach(function(row, index) {
    if (index === target) return;
    var aliases = String(row[4] || '').split(/[\r\n;]+/), known = lines_(row[5]);
    if (aliases.some(function(a) { return key_(a) === key_(sourceName); }) && (!known.length || channels.some(function(c) { return known.some(function(k) { return key_(k) === key_(c); }); }))) throw new Error('Этот канал уже привязан к другому человеку. Обновите список.');
  });
  return { sourceName: sourceName, channels: channels };
}
function heading_(value) {
  const text = String(value || '').trim(), m = text.match(/^(11[89]|12\d)\s*округ/i);
  return m ? m[1] : /^штаб(?:\s|$)/i.test(text) ? 'hq' : '';
}
function csv_(sheet) {
  const rows = sheet.getDataRange().getValues();
  return rows.filter(row => row.some(cell => cell !== '')).map(row => row.map(cell => {
    const value = cell instanceof Date ? Utilities.formatDate(cell, 'Europe/Moscow', 'yyyy-MM-dd') : String(cell);
    return '"' + value.replace(/"/g, '""') + '"';
  }).join(',')).join('\r\n');
}
// The website already publishes these source statistics through media-pd.
// This endpoint exposes the same three sheets, without giving edit access to the workbook.
function doGet(e) {
  try {
    if (e && e.parameter && e.parameter.action === 'status') return json_({ version: 2, build: '2026-12-10.1', actions: ['add','assign'], ready: true });
    const book = SpreadsheetApp.openById(WORKBOOK_ID);
    return json_({ authors: csv_(book.getSheetByName('Авторы')), archive: csv_(book.getSheetByName('10 сезон')), season: csv_(book.getSheetByName('11 сезон')) });
  } catch (e) { return json_({ error: 'Не удалось прочитать рабочую таблицу.' }); }
}
function profile_(token, apiKey) {
  if (typeof token !== 'string' || token.length < 30 || token.length > 8000 || typeof apiKey !== 'string' || apiKey.length > 1000) throw new Error('Войдите на сайт снова.');
  const options = { headers: { Authorization: 'Bearer ' + token, apikey: apiKey }, muteHttpExceptions: true };
  const auth = UrlFetchApp.fetch(AUTH_URL + '/auth/v1/user', options);
  if (auth.getResponseCode() !== 200) throw new Error('Войдите на сайт снова.');
  const uid = JSON.parse(auth.getContentText()).id;
  if (!/^[a-f0-9-]{36}$/i.test(uid || '')) throw new Error('Войдите на сайт снова.');
  const response = UrlFetchApp.fetch(AUTH_URL + '/rest/v1/profiles?id=eq.' + uid + '&select=data', options);
  if (response.getResponseCode() !== 200) throw new Error('Нет доступа к составу округа.');
  const rows = JSON.parse(response.getContentText()), p = rows[0] && rows[0].data;
  if (!p || p.active === false || p.pending || !['head', 'staff', 'coordinator'].includes(p.role)) throw new Error('Добавлять авторов могут координаторы и штаб.');
  return p;
}
function doPost(e) {
  let lock;
  try {
    if (!e || !e.postData || e.postData.contents.length > 18000) throw new Error('Некорректный запрос.');
    const body = JSON.parse(e.postData.contents), p = profile_(body.token, body.apiKey);
    const action = body.action || 'add';
    if (action !== 'add' && action !== 'assign') throw new Error('Неизвестное действие.');
    const group = String(body.groupId || ''), name = String(body.name || '').replace(/\s+/g, ' ').trim();
    if (!/^(11[89]|12\d|hq)$/.test(group) || (p.role === 'coordinator' && p.districtId !== group)) throw new Error('Можно добавлять авторов только в свой округ.');
    if (name.length < 4 || name.length > 120 || !/^[А-ЯЁа-яёA-Za-z][А-ЯЁа-яёA-Za-z ’'\-]+$/.test(name) || name.split(' ').length < 2) throw new Error('Укажите фамилию и имя автора.');
    if (body.cohort !== undefined && ['adult','youth'].indexOf(body.cohort) < 0 || group === 'hq' && body.cohort === 'youth') throw new Error('Выберите состав автора.');
    lock = LockService.getScriptLock();
    if (!lock.tryLock(10000)) throw new Error('Список сейчас обновляется. Повторите попытку.');
    const book = SpreadsheetApp.openById(WORKBOOK_ID), sheet = book.getSheetByName('Авторы');
    const rows = sheet.getDataRange().getValues();
    const start = rows.findIndex(row => heading_(row[0]) === group);
    if (start < 0) throw new Error('Блок округа не найден в таблице.');
    let end = start + 1;
    while (end < rows.length && !String(rows[end][0] || '').trim()) end++;
    const members = rows.slice(start, end).filter(row => String(row[3] || '').trim());
    const targets = rows.map(function(row, index) { return index >= start && index < end && personKey_(row[3]) === personKey_(name) ? index : -1; }).filter(function(index) { return index >= 0; });
    if (targets.length > 1) throw new Error('В округе несколько записей с этим именем. Сначала уточните состав.');
    const exists = targets.length === 1;
    if (exists && action === 'add' && body.cohort === undefined) return json_({ ok: true, exists: true, name, groupId: group });
    if (exists && action === 'add' && body.cohort !== undefined) {
      if ((key_(rows[targets[0]][6]) === 'молодежка' ? 'youth' : 'adult') !== body.cohort) throw new Error('Этот человек уже есть в другом составе округа. Проверьте его запись.');
      return json_({ ok: true, exists: true, name, groupId: group });
    }
    const assignment = action === 'assign' ? assignment_(book, rows, body, targets[0]) : null;
    if (exists) {
      const destination = targets[0], row = rows[destination];
      if (assignment) sheet.getRange(destination + 1, 5, 1, 3).setValues([[mergeLines_(row[4], [assignment.sourceName]), mergeLines_(row[5], assignment.channels), body.cohort === 'youth' ? 'Молодёжка' : body.cohort === 'adult' ? 'Взрослые' : row[6] || 'Взрослые']]);
      else if (body.cohort !== undefined) sheet.getRange(destination + 1, 7).setValue(body.cohort === 'youth' ? 'Молодёжка' : 'Взрослые');
      SpreadsheetApp.flush();
      return json_({ ok: true, exists: true, name, groupId: group, matched: !!assignment, sourceName: assignment && assignment.sourceName, channels: assignment && assignment.channels });
    }
    let destination = -1;
    for (let i = start + 1; i < end; i++) if (rows[i].every(cell => cell === '')) { destination = i; break; }
    if (destination < 0) {
      // Insert inside this block; following districts and their formatting move together.
      sheet.insertRowBefore(end + 1); destination = end;
    }
    if (assignment) sheet.getRange(destination + 1, 4, 1, 4).setValues([[name, assignment.sourceName, assignment.channels.join('\n'), body.cohort === 'youth' ? 'Молодёжка' : 'Взрослые']]);
    else { sheet.getRange(destination + 1, 4).setValue(name); if (body.cohort !== undefined) sheet.getRange(destination + 1, 7).setValue(body.cohort === 'youth' ? 'Молодёжка' : 'Взрослые'); }
    sheet.getRange(start + 1, 2).setValue(members.length + 1);
    SpreadsheetApp.flush();
    return json_({ ok: true, exists: false, name, groupId: group, matched: !!assignment, sourceName: assignment && assignment.sourceName, channels: assignment && assignment.channels });
  } catch (e) { return json_({ error: e instanceof Error ? e.message : 'Не удалось добавить автора.' }); }
  finally { if (lock) lock.releaseLock(); }
}
