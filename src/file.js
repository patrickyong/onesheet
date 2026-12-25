/* ---------- the file: this page saves its workbook into its own HTML ---------- */
const OPEN = '<scr' + 'ipt type="application/onesheet+json" id="onesheet-doc">', CLOSE = '</' + 'script>';
let handle = null, stamp = 0, dirty = false, saving = null, saveT = 0, draftT = 0, conflict = false, saveErr = '', baseText = '';   // baseText: the workbook text this page last read from or wrote to the file
const HERE = location.protocol + location.pathname, fileName = () => (doc.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ').trim() || 'Untitled');
const cutDoc = html => { const i = html.lastIndexOf(OPEN); if (i < 0) return null; const s = i + OPEN.length, e = html.indexOf(CLOSE, s); return e < 0 ? null : [s, e]; };
const withDoc = (html, json) => { const c = cutDoc(html); if (!c) throw Error('This HTML file does not contain a Onesheet workbook.'); return html.slice(0, c[0]) + '\n' + json + '\n' + html.slice(c[1]); };
const textOf = html => { const c = cutDoc(html); if (!c) throw Error('This HTML file does not contain a Onesheet workbook.'); return html.slice(...c).replace(/\r\n/g, '\n').trim(); }, jsonOf = html => JSON.parse(textOf(html));
const baseId = () => baseText.length + ':' + crc32(new TextEncoder().encode(baseText));
const pageHTML = json => withDoc(SOURCE, json);
function status() { const s = $('status'), c = $('connect'); s.className = conflict || saveErr ? 'bad' : dirty && !handle ? 'warn' : ''; s.title = saveErr;
  s.textContent = conflict ? 'Changed elsewhere' : saveErr ? 'Could not save' : saving || (dirty && handle) ? 'Saving…' : handle ? '● Saved · ' + handle.name : dirty ? (draftOK ? 'Unsaved · kept in this browser' : 'Unsaved changes') : '';
  c.hidden = !!handle && !saveErr && !conflict; c.textContent = conflict ? 'Choose a version' : saveErr ? 'Try again' : !window.showOpenFilePicker ? 'Download copy' : pending ? 'Resume saving' : 'Save to this file'; }
let draftOK = true, pending = null; const DK = () => 'onesheet-draft:' + HERE + ':' + doc.id;
function markDirty() { dirty = true; if (handle && !conflict) { clearTimeout(saveT); saveT = setTimeout(write, 500); } clearTimeout(draftT); draftT = setTimeout(draft, 400); status(); }
function draft() { clearTimeout(draftT); if (dirty) draftOK = store.set(DK(), JSON.stringify({ base: baseId(), at: Date.now(), doc: serialize() })); status(); }
async function write() {
  clearTimeout(saveT); if (!handle || conflict) return; if (saving) { await saving; if (!dirty) return; }
  saving = (async () => { try {
    const f = await handle.getFile(); const html = await f.text(); if (textOf(html) !== baseText) { conflict = true; return; }
    const w = await handle.createWritable(); let json; try { dirty = false; doc.saved = new Date().toISOString(); json = serialize(); await w.write(withDoc(html, json)); await w.close(); } catch (e) { try { await w.abort(); } catch {} throw e; }
    baseText = json; stamp = (await handle.getFile()).lastModified; saveErr = ''; if (!dirty) store.set(DK(), null);
  } catch (e) { dirty = true; saveErr = e.message || String(e); draft(); } })(); status(); await saving; saving = null; status(); if (conflict) return resolveConflict(); if (dirty && !saveErr) { clearTimeout(saveT); saveT = setTimeout(write, 500); }
}
async function resolveConflict() { const a = await ask('This file was changed somewhere else', 'Another window or program saved a different version while you had unsaved changes here. Which one do you want to keep?', ['Decide later', 'Use the file’s version', 'Keep mine']); if (a === 'Keep mine') { try { baseText = textOf(await (await handle.getFile()).text()); } catch {} conflict = false; dirty = true; write(); } else if (a) { conflict = false; await pull(); } status(); }
async function pull() { const f = await handle.getFile(), t = textOf(await f.text()), D = fromJSON(JSON.parse(t)); stamp = f.lastModified; baseText = t; load(D, true); store.set(DK(), null); }
function load(D, keep) { if (edit) cancel(); if (keep) D.sheets.forEach(S => { const o = findSheet(S.name); if (o) S.view = { ...o.view }; }), D.active = Math.max(0, D.sheets.findIndex(S => S.name === cur().name)); doc = D; undo = []; redo = []; clip = null; dirty = false; saveErr = ''; refresh(); paint(); const v = cur().view; scr.scrollTo(v.x, v.y); status(); }
async function connect() {
  if (conflict) return resolveConflict(); if (handle) return write(); if (!window.showOpenFilePicker) return download();
  try {
    let h = pending; if (h) { if (await h.requestPermission({ mode: 'readwrite' }) !== 'granted') return; }
    else { if (location.protocol !== 'file:') { const a = await ask('Save your own copy', 'This page was opened from a web address, so it cannot write to itself. Save a copy to your computer and it will keep that copy up to date from here.', ['Cancel', 'Choose where to save']); if (!a || a === 'Cancel') return; return saveAs(); }
      toast('Pick the HTML file you have open: ' + decodeURIComponent(location.pathname.split('/').pop())); [h] = await showOpenFilePicker({ id: 'onesheet', types: [{ description: 'Onesheet workbook', accept: { 'text/html': ['.html'] } }] }); }
    const f = await h.getFile(), t = textOf(await f.text()), j = JSON.parse(t); if (j.id !== doc.id) return ask('That is a different workbook', `“${f.name}” holds “${j.title}”. Pick the same file that is open here, or choose File › Save as… to make a new one.`, ['OK']);
    if (await h.requestPermission({ mode: 'readwrite' }) !== 'granted') return toast('Without permission to write, changes stay in this browser only.');
    handle = h; pending = null; stamp = f.lastModified; remember(h); if (t !== baseText) { if (dirty) { conflict = true; status(); return resolveConflict(); } await pull(); toast('Loaded the newer version from the file.'); } else if (dirty) await write(); status(); grab();
  } catch (e) { if (e.name === 'AbortError') return; pending = null; status(); toast(e.name === 'NotFoundError' ? 'The file was moved or renamed. Click “Save to this file” and pick it again.' : e.message); }
}
async function saveAs() { if (!window.showSaveFilePicker) return download(); try { const h = await showSaveFilePicker({ id: 'onesheet', suggestedName: fileName() + '.html', types: [{ description: 'Onesheet workbook', accept: { 'text/html': ['.html'] } }] }); const at = new Date().toISOString(), old = doc.saved; doc.saved = at; const json = serialize(), html = pageHTML(json); try { const w = await h.createWritable(); await w.write(html); await w.close(); } catch (e) { doc.saved = old; throw e; } store.set(DK(), null); handle = h; pending = null; conflict = false; saveErr = ''; dirty = false; baseText = json; stamp = (await h.getFile()).lastModified; status(); toast('Saved. Changes now go to ' + h.name + '.'); } catch (e) { if (e.name !== 'AbortError') toast(e.message); } }
function blobDown(data, name, type) { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); el('a', { href: u, download: name }).click(); setTimeout(() => URL.revokeObjectURL(u), 20000); }
function download() { blobDown(pageHTML(serialize({ ...doc, saved: new Date().toISOString() })), fileName() + '.html', 'text/html'); toast('Downloaded a copy with your changes. Open that one next time.'); }
function saveNow() { if (edit) commit(); if (handle) { dirty ? write() : toast('Everything is saved in ' + handle.name + '.'); } else connect(); }
const DB = mode => new Promise((ok, no) => { const r = indexedDB.open('onesheet', 1); r.onupgradeneeded = () => r.result.createObjectStore('h'); r.onerror = () => no(r.error); r.onsuccess = () => ok(r.result.transaction('h', mode).objectStore('h')); });
async function remember(h) { if (location.protocol !== 'file:') return; try { (await DB('readwrite')).put(h, HERE); } catch {} }
async function recall() { if (location.protocol !== 'file:' || !window.showOpenFilePicker) return; try { const s = await DB('readonly'), h = await new Promise((ok, no) => { const r = s.get(HERE); r.onsuccess = () => ok(r.result); r.onerror = no; }); if (!h) return; pending = h; status(); if (await h.queryPermission({ mode: 'readwrite' }) === 'granted') connect(); } catch {} }
setInterval(async () => { if (!handle || saving || conflict || document.hidden) return; const h = handle; try { const f = await h.getFile(); if (h !== handle || saving || f.lastModified === stamp) return; const t = textOf(await f.text()); if (saving || h !== handle) return; if (t === baseText) { stamp = f.lastModified; return; } if (!dirty && !edit) { const D = fromJSON(JSON.parse(t)); stamp = f.lastModified; baseText = t; load(D, true); toast('Loaded changes from the file.'); } else if (dirty) { conflict = true; status(); resolveConflict(); } } catch (e) { if (e.name === 'NotFoundError') { handle = null; pending = null; saveErr = ''; dirty = true; draft(); toast('The file was moved or deleted. Use File › Save as… to save again.'); } } }, 1500);
addEventListener('pagehide', () => { if (dirty) draft(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) { draft(); write(); } }); addEventListener('beforeunload', e => { if (edit) commit(); if (dirty) { draft(); if (!draftOK || handle) e.preventDefault(); } });

/* ---------- import, export, print ---------- */
async function importFile(f) {
  if (!f) return; if (edit) commit(); try {
    let add, note = ''; const base = f.name.replace(/\.[^.]+$/, '').replace(/[[\]*?:/\\]/g, ' ').slice(0, 50) || 'Import';
    if (/\.xlsx$/i.test(f.name)) { const r = await fromXlsx(await f.arrayBuffer()); add = r.sheets; if (r.merged) note = ` ${r.merged} merged area${r.merged > 1 ? 's were' : ' was'} split into single cells.`; }
    else if (/\.xls$/i.test(f.name)) throw Error('Old .xls files cannot be read. Save it as .xlsx first.');
    else if (/\.html?$/i.test(f.name)) add = fromJSON(jsonOf(await f.text())).sheets;
    else { const t = await f.text(), l = t.split('\n', 1)[0], n = c => l.split(c).length, sep = /\.tsv$/i.test(f.name) || n('\t') > n(',') ? '\t' : n(';') > n(',') ? ';' : ',', S = newSheet(base); tx = []; try { parseDelim(t, sep).forEach((row, r) => row.forEach((x, c) => { if (x !== '' && r < MAXR && c < COLS) enter(S, r, c, x, true); })); } finally { tx = null; } S.cache = new Map(); for (let c = 0; c < Math.min(S.cols, 60); c++) { tx = []; if (used(S).c >= c) autoCol(S, c); tx = null; } add = [S]; }
    const names = new Set(doc.sheets.map(s => s.name.toLowerCase())), ren = new Map(); for (const S of add) { let n = S.name, i = 2; while (names.has(n.toLowerCase())) n = S.name + ' ' + i++; names.add(n.toLowerCase()); if (n !== S.name) { ren.set(S.name.toLowerCase(), n); S.name = n; } S.used = S.geo = null; S.cache = new Map(); }
    if (ren.size) for (const S of add) for (const [k, v] of S.cells) if (isF(v)) S.cells.set(k, rewrite(v, r => { const n = r.sheet != null && ren.get(r.sheet.toLowerCase()); if (!n) return undefined; r.sheet = n; return r; }));
    act(() => { prop(doc, 'sheets', [...doc.sheets, ...add]); doc.active = doc.sheets.length - add.length; }); scr.scrollTo(0, 0); const un = new Set(); for (const S of add) for (const v of S.cells.values()) if (isF(v)) for (const k of tokens(v.slice(1))) if (k.t === 'fn' && !FN[k.x.toUpperCase()]) un.add(k.x.toUpperCase()); if (un.size) note += ` Not supported here: ${[...un].slice(0, 4).join(', ')}.`;
    toast(`Added ${add.length} sheet${add.length > 1 ? 's' : ''} from ${f.name}.` + note, ['Undo', () => step(undo, redo, true)]);
  } catch (e) { toast(`Could not import ${f.name}. ${e.message}`); }
}
$('pick').onchange = () => { importFile($('pick').files[0]); $('pick').value = ''; };
addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); }); addEventListener('drop', async e => { if (e.dataTransfer.files.length) { e.preventDefault(); for (const f of [...e.dataTransfer.files]) await importFile(f); } });
addEventListener('beforeprint', () => { const S = cur(), U = used(S); $('print').innerHTML = '<h1>' + esc(S.name) + '</h1>' + tableHTML(S, { r1: 0, c1: 0, r2: U.r, c2: U.c }); }); addEventListener('afterprint', () => $('print').replaceChildren());
async function newBook() { const D = { id: uid(), title: 'Untitled', saved: '', active: 0, sheets: [newSheet('Sheet 1')] }; blobDown(pageHTML(serialize(D)), 'Untitled.html', 'text/html'); toast('Downloaded a blank workbook. Open Untitled.html to start on it.'); }
function helpBox() { const d = el('dl'); for (const [k, t] of [[MOD + 'S', 'Save'], [MOD + 'Z / ' + MOD + 'Y', 'Undo / redo'], ['F2 or double-click', 'Edit the cell'], ['Alt+Enter', 'New line inside a cell'], [MOD + 'Enter', 'Put the entry in every selected cell'], ['F4', 'While editing a formula: switch A1, $A$1, A$1, $A1'], [MOD + 'arrow', 'Jump to the edge of the data (add Shift to select)'], ['Ctrl+Space / Shift+Space', 'Select the column / row'], [MOD + 'A', 'Select the table, then the sheet'], [MOD + 'D / ' + MOD + 'R', 'Fill down / right'], [MOD + 'Shift+V', 'Paste values only'], [MOD + ';', 'Insert today’s date'], [MOD + 'F', 'Find and replace']]) d.append(el('dt', { textContent: k }), el('dd', { textContent: t })); ask('Keyboard shortcuts', d, ['Close']); }
function fnBox() { const q = el('input', { type: 'search', placeholder: 'Search functions', ariaLabel: 'Search functions' }), d = el('dl'); d.style.gridTemplateColumns = '1fr'; q.style.cssText = 'width:100%;margin-bottom:12px'; q.oninput = () => d.replaceChildren(...Object.keys(FN).sort().filter(n => (n + FN[n].desc).toLowerCase().includes(q.value.toLowerCase())).map(n => el('div', {}, el('b', { textContent: FN[n].sig }), el('dd', { textContent: FN[n].desc })))); q.oninput(); ask(Object.keys(FN).length + ' functions', el('div', {}, q, d), ['Close']); q.focus(); }
$('file').onclick = e => { if (edit) commit(); menu($('file'), [['Save', saveNow, MOD + 'S'], ['Save as…', saveAs], ['Download a copy', download], ['New blank workbook', newBook], null, ['Import .xlsx, .csv or .html…', () => $('pick').click()], ['Export to Excel (.xlsx)', async () => { try { blobDown(await toXlsx(), fileName() + '.xlsx'); } catch (x) { toast('Could not export. ' + x.message); } }], ['Export this sheet (.csv)', () => blobDown('\ufeff' + toCSV(cur()), fileName() + ' - ' + cur().name + '.csv', 'text/csv')], ['Print…', () => print(), MOD + 'P'], null, [dark ? 'Light theme' : 'Dark theme', () => { store.set('onesheet-theme', dark ? 'light' : 'dark'); readTheme(); paint(); }], ['Functions', fnBox], ['Keyboard shortcuts', helpBox]]); };
$('connect').onclick = () => { if (edit) commit(); connect(); }; matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => { readTheme(); paint(); });

/* ---------- scripting: window.onesheet ---------- */
window.onesheet = {
  version: '1.0.0', doc: () => JSON.parse(serialize()), load: j => { load(fromJSON(typeof j === 'string' ? JSON.parse(j) : j)); markDirty(); },
  get: (a, sheet) => { const S = sheet ? findSheet(sheet) : cur(), p = parseA1(a), v = getVal(S, p.r1, p.c1); return v instanceof XErr ? v.e : v; }, text: (a, sheet) => { const S = sheet ? findSheet(sheet) : cur(), p = parseA1(a); return show(getVal(S, p.r1, p.c1), styleOf(S, p.r1, p.c1)); },
  raw: (a, sheet) => { const p = parseA1(a); return (sheet ? findSheet(sheet) : cur()).cells.get(K(p.r1, p.c1)); },
  set: (a, text, sheet) => { const S = sheet ? findSheet(sheet) : cur(), p = parseA1(a); act(() => enter(S, p.r1, p.c1, String(text))); }, select: a => { selBox(parseA1(a)); reveal(cur().view.r, cur().view.c); }, undo: () => step(undo, redo, true), redo: () => step(redo, undo, false),
  html: () => pageHTML(serialize()), xlsx: toXlsx, csv: () => toCSV(cur()), importFile, saveAs, flush: write, status: () => ({ connected: !!handle, dirty, conflict, error: saveErr }),
};

/* ---------- start ---------- */
readTheme(); buildTools(); ed.classList.add('idle');
try { doc = fromJSON(JSON.parse(DOCTEXT)); } catch (e) { doc = fromJSON({ format: 'onesheet/workbook', sheets: [{ name: 'Sheet 1' }] }); ask('The workbook in this file could not be read', e.message + ' A blank sheet is shown instead. Your file has not been changed.', ['OK']); }
baseText = DOCTEXT.replace(/\r\n/g, '\n').trim(); refresh(); paint(); paintUI(); status(); grab();
{ const d = store.get(DK()); if (d) try { const j = JSON.parse(d), D = fromJSON(JSON.parse(j.doc)), use = () => { load(D); markDirty(); }; if (j.base === baseId()) { use(); toast('Restored changes that were not saved to the file yet.', ['Discard', () => { store.set(DK(), null); dirty = false; location.reload(); }]); } else ask('Unsaved changes from ' + new Date(j.at).toLocaleString(), 'This browser kept changes that never reached the file, and the file has changed since. Restore them?', ['Delete them', 'Restore']).then(a => { if (a === 'Restore') use(); else if (a) store.set(DK(), null); }); } catch { store.set(DK(), null); } }
recall();
