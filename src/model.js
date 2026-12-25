/* ---------- document model: load, serialize, change, undo ---------- */
const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
const DEF_W = 100, DEF_H = 25;
function newSheet(name, o = {}) { return { name, rows: 1000, cols: 26, fr: 0, fc: 0, cells: new Map(), styles: new Map(), colW: new Map(), rowH: new Map(), filter: null, gantt: null, cache: new Map(), busy: new Set(), used: null, geo: null, view: { r: 0, c: 0, hr: 0, hc: 0, x: 0, y: 0 }, ...o }; }
const parseA1 = s => { const m = /^\$?([A-Z]{1,3})\$?(\d{1,7})(?::\$?([A-Z]{1,3})\$?(\d{1,7}))?$/i.exec(s.trim()); if (!m) return null; const a = { r: m[2] - 1, c: colNum(m[1]) }, b = m[3] ? { r: m[4] - 1, c: colNum(m[3]) } : a;
  if (Math.min(a.r, b.r) < 0 || Math.max(a.r, b.r) >= MAXR || Math.max(a.c, b.c) >= COLS) return null; return { r1: Math.min(a.r, b.r), c1: Math.min(a.c, b.c), r2: Math.max(a.r, b.r), c2: Math.max(a.c, b.c) }; };
const boxA1 = b => addr(b.r1, b.c1) + (b.r1 === b.r2 && b.c1 === b.c2 ? '' : ':' + addr(b.r2, b.c2));

function fromJSON(j) {
  if (!j || j.format !== 'onesheet/workbook' || !Array.isArray(j.sheets) || !j.sheets.length) throw Error('This is not a Onesheet workbook.');
  if (j.version > 1) throw Error('This workbook was made by a newer version of Onesheet.');
  const names = new Set(), D = { id: String(j.id || uid()), title: String(j.title || 'Untitled'), saved: j.saved || '', active: 0, sheets: [] };
  for (const s of j.sheets) {
    let name = String(s.name || 'Sheet').slice(0, 60), base = name, n = 2; while (names.has(name.toLowerCase())) name = base + ' ' + n++; names.add(name.toLowerCase());
    const S = newSheet(name), int = (v, d, m) => Math.min(m, Math.max(1, v | 0 || d));
    S.rows = int(s.rows, 1000, MAXR); S.cols = int(s.cols, 26, COLS); S.fr = Math.max(0, (s.freeze || [])[0] | 0); S.fc = Math.max(0, (s.freeze || [])[1] | 0);
    for (const a in s.cells || {}) { const p = parseA1(a), v = s.cells[a]; if (!p || !['string', 'number', 'boolean'].includes(typeof v) || v === '') continue; S.cells.set(K(p.r1, p.c1), v); S.rows = Math.max(S.rows, p.r1 + 1); S.cols = Math.max(S.cols, p.c1 + 1); }
    for (const [a, st] of s.styles || []) { const p = parseA1(a); if (!p || !st || typeof st !== 'object') continue; const o = Object.freeze({ ...st }); for (let r = p.r1; r <= Math.min(p.r2, S.rows - 1); r++) for (let c = p.c1; c <= Math.min(p.c2, S.cols - 1); c++) S.styles.set(K(r, c), o); }
    for (const c in s.colW || {}) if (/^[A-Z]{1,3}$/.test(c)) S.colW.set(colNum(c), Math.max(20, +s.colW[c] || DEF_W));
    for (const r in s.rowH || {}) if (r > 0) S.rowH.set(r - 1, Math.max(12, +s.rowH[r] || DEF_H));
    if (s.filter && parseA1(s.filter.range || '')) { const h = {}; for (const c in s.filter.hide || {}) h[colNum(c)] = s.filter.hide[c].map(String); S.filter = { ...parseA1(s.filter.range), hide: h }; }
    if (s.gantt && typeof s.gantt === 'object') { const x = s.gantt, c = v => typeof v === 'string' && /^[A-Z]{1,3}$/i.test(v) ? colNum(v) : -1, G = { r: int(x.header, 1, MAXR) - 1, task: c(x.task), start: c(x.start), end: c(x.end), days: c(x.days), prog: c(x.progress), dep: c(x.depends), id: c(x.id), zoom: /^(day|week|month)$/.test(x.zoom) ? x.zoom : 'week', show: x.show !== false, push: x.push !== false, w: +x.width || .5 }; if (G.start >= 0) S.gantt = G; }
    D.sheets.push(S);
  }
  D.active = Math.min(D.sheets.length - 1, Math.max(0, j.active | 0)); return D;
}
function stylesOut(S) { // [["A1:C1",{…}],…]: runs down each column, then merged across
  const by = new Map(); for (const k of [...S.styles.keys()].sort((a, b) => a - b)) { const c = kc(k); if (!by.has(c)) by.set(c, []); by.get(c).push(k); }
  const runs = [], js = new Map(), J = s => { let x = js.get(s); if (!x) js.set(s, x = JSON.stringify(s)); return x; };
  for (const c of [...by.keys()].sort((a, b) => a - b)) { let cur = null; for (const k of by.get(c)) { const r = kr(k), j = J(S.styles.get(k)); if (cur && cur.j === j && cur.r2 === r - 1) cur.r2 = r; else runs.push(cur = { r1: r, r2: r, c1: c, c2: c, j }); } }
  const open = new Map(), out = [];
  for (const u of runs) { const key = u.r1 + ':' + u.r2 + u.j, p = open.get(key); if (p && p.c2 === u.c1 - 1) p.c2 = u.c1; else { open.set(key, u); out.push(u); } }
  return out.map(u => [boxA1(u), JSON.parse(u.j)]);
}
function serialize(D = doc) { // one spreadsheet row per line, so diffs and scripts stay simple
  const q = JSON.stringify, sheets = D.sheets.map(S => {
    const rows = new Map(); for (const k of [...S.cells.keys()].sort((a, b) => a - b)) { const r = kr(k); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(q(addr(r, kc(k))) + ':' + q(S.cells.get(k))); }
    const f = S.filter, head = { name: S.name, rows: S.rows, cols: S.cols };
    if (S.fr || S.fc) head.freeze = [S.fr, S.fc];
    if (S.colW.size) head.colW = Object.fromEntries([...S.colW].sort((a, b) => a[0] - b[0]).map(([c, w]) => [colName(c), w])); if (S.rowH.size) head.rowH = Object.fromEntries([...S.rowH].map(([r, h]) => [r + 1, h]));
    if (f) head.filter = { range: boxA1(f), hide: Object.fromEntries(Object.entries(f.hide).map(([c, v]) => [colName(+c), v])) };
    if (S.gantt) { const G = S.gantt, o = { header: G.r + 1 }; for (const [k, n] of [['task', 'task'], ['start', 'start'], ['end', 'end'], ['days', 'days'], ['prog', 'progress'], ['dep', 'depends'], ['id', 'id']]) if (G[k] >= 0) o[n] = colName(G[k]); head.gantt = { ...o, zoom: G.zoom, show: G.show, push: G.push, width: G.w }; }
    return q(head).slice(0, -1) + ',\n"cells":{' + (rows.size ? '\n' + [...rows.values()].map(r => r.join(',')).join(',\n') + '\n' : '') + '},\n"styles":[' + stylesOut(S).map(x => '\n' + q(x)).join(',') + ']}';
  });
  const h = q({ format: 'onesheet/workbook', version: 1, id: D.id, title: D.title, saved: D.saved, active: D.active });
  return (h.slice(0, -1) + ',"sheets":[\n' + sheets.join(',\n') + '\n]}').replace(/</g, '\\u003c');
}

let tx = null, undo = [], redo = [];
const cur = () => doc.sheets[doc.active];
function put(m, k, v) { const o = m.get(k); if (o === v) return; tx.push([m, k, o, v]); v === undefined ? m.delete(k) : m.set(k, v); }
function prop(o, k, v) { if (o[k] === v) return; tx.push([o, k, o[k], v]); o[k] = v; }
function replay(ops, back) { for (let i = 0; i < ops.length; i++) { const [m, k, o, n] = ops[back ? ops.length - 1 - i : i], v = back ? o : n; if (m instanceof Map) v === undefined ? m.delete(k) : m.set(k, v); else m[k] = v; } }
function act(fn) { // every change goes through here, as one undo step
  if (tx) return fn();
  const before = { a: doc.active, v: { ...cur().view } }; tx = [];
  try { fn(); } catch (e) { replay(tx, true); tx = null; refresh(); throw e; }
  const ops = tx; tx = null; if (!ops.length) return refresh();
  undo.push({ ops, before, after: { a: doc.active, v: { ...cur().view } } }); if (undo.length > 300) undo.shift(); redo = []; changed();
}
function step(from, to, back) { const u = from.pop(); if (!u) return; replay(u.ops, back); to.push(u); const s = back ? u.before : u.after; doc.active = Math.min(s.a, doc.sheets.length - 1); const x = cur().view; Object.assign(x, s.v, { x: x.x, y: x.y }); changed(); reveal(); }

const setCell = (S, r, c, v) => { if (r >= S.rows) prop(S, 'rows', Math.min(MAXR, r + 1)); if (c >= S.cols) prop(S, 'cols', Math.min(COLS, c + 1)); put(S.cells, K(r, c), v); };
const styleOf = (S, r, c) => S.styles.get(K(r, c));
const stylePool = new Map();
function setStyle(S, r, c, patch, whole) { const o = whole ? { ...patch } : { ...styleOf(S, r, c), ...patch }; for (const k in o) if (o[k] === undefined || o[k] === null || o[k] === false || o[k] === '') delete o[k];
  const ks = Object.keys(o).sort(); if (!ks.length) return put(S.styles, K(r, c), undefined); const j = JSON.stringify(ks.map(k => [k, o[k]])); let p = stylePool.get(j); if (!p) stylePool.set(j, p = Object.freeze(o)); put(S.styles, K(r, c), p); }

const eachFormula = fn => { for (const S of doc.sheets) for (const [k, v] of [...S.cells]) if (isF(v)) { const n = fn(v, S, k); if (n !== v) put(S.cells, k, n); } };
/* n > 0 inserts before `at`, n < 0 deletes -n rows/columns starting at `at` */
function insDel(S, axis, at, n) {
  const row = axis === 'r', lim = row ? 'rows' : 'cols', del = n < 0 ? -n : 0, end = at + del;
  if (del >= S[lim]) return toast('A sheet needs at least one ' + (row ? 'row' : 'column') + '.');
  if (S[lim] + n > (row ? MAXR : COLS)) return toast('The sheet is at its size limit.');
  const mv = i => del ? (i < at ? i : i < end ? -1 : i - del) : i >= at ? i + n : i;
  const span = (a, b) => { if (!del) return [mv(a), mv(b)]; const x = a < at ? a : a < end ? at : a - del, y = b < at ? b : b < end ? at - 1 : b - del; return y < x ? null : [x, y]; };
  eachFormula((f, W) => rewrite(f, k => {
    if ((k.sheet == null ? W : findSheet(k.sheet)) !== S || k.kind === (row ? 'cols' : 'rows')) return undefined;
    const lo = k.a[axis] <= k.b[axis] ? k.a : k.b, hi = lo === k.a ? k.b : k.a, s = span(lo[axis], k.kind === 'cell' ? lo[axis] : hi[axis]);
    if (!s) return null; if (k.kind !== 'cell') hi[axis] = s[1]; lo[axis] = s[0]; return k;
  }));
  const remap = m => { const o = new Map(); for (const [k, v] of m) { const i = mv(row ? kr(k) : kc(k)); if (i >= 0) o.set(row ? K(i, kc(k)) : K(kr(k), i), v); } return o; };
  const cells = remap(S.cells), styles = remap(S.styles);
  if (n > 0 && at > 0) for (const [k, v] of S.styles) if ((row ? kr(k) : kc(k)) === at - 1) for (let i = 0; i < n; i++) styles.set(row ? K(at + i, kc(k)) : K(kr(k), at + i), v); // new lines look like their neighbour
  prop(S, 'cells', cells); prop(S, 'styles', styles);
  const sz = row ? 'rowH' : 'colW', o = new Map(); for (const [i, v] of S[sz]) if (mv(i) >= 0) o.set(mv(i), v); prop(S, sz, o);
  const fz = row ? 'fr' : 'fc'; if (S[fz] > at) prop(S, fz, del ? Math.max(at, S[fz] - del) : S[fz] + n);
  if (S.filter) { const f = S.filter, s = row ? span(f.r1, f.r2) : span(f.c1, f.c2), gone = row && del && f.r1 >= at && f.r1 < end;
    if (!s || gone) prop(S, 'filter', null); else { const h = {}; for (const c in f.hide) { const x = row ? +c : mv(+c); if (x >= 0) h[x] = f.hide[c]; } prop(S, 'filter', row ? { ...f, r1: s[0], r2: s[1], hide: h } : { ...f, c1: s[0], c2: s[1], hide: h }); } }
  if (S.gantt) { const G = { ...S.gantt }; if (row) G.r = mv(G.r); else for (const k of ['task', 'start', 'end', 'days', 'prog', 'dep', 'id']) if (G[k] >= 0) G[k] = mv(G[k]); prop(S, 'gantt', G.r < 0 || G.start < 0 ? null : G); }
  prop(S, lim, S[lim] + n);
}
function renameSheet(S, name) {
  name = name.trim().slice(0, 60); if (!name || name === S.name) return true; const o = findSheet(name);
  if (o && o !== S) { toast('There is already a sheet called “' + name + '”.'); return false; } if (/[[\]*?:/\\]/.test(name)) { toast('Sheet names cannot contain [ ] * ? : / or \\'); return false; }
  act(() => { const old = S.name.toLowerCase(); eachFormula(f => rewrite(f, k => { if (k.sheet == null || k.sheet.toLowerCase() !== old) return undefined; k.sheet = name; return k; })); prop(S, 'name', name); }); return true;
}
const freeName = b => { let n = b, i = 2; while (findSheet(n)) n = b + ' ' + i++; return n; };
/* moves a block (cut and paste): formulas that pointed at it follow it */
function moveBlock(S, b, T, r0, c0) {
  const dr = r0 - b.r1, dc = c0 - b.c1, inB = (r, c) => r >= b.r1 && r <= b.r2 && c >= b.c1 && c <= b.c2, items = [];
  eachFormula((f, W, key) => { const moving = W === S && inB(kr(key), kc(key)), home = moving ? T : W; return rewrite(f, k => {
    const R = k.sheet == null ? W : findSheet(k.sheet);
    if (R === S && (k.kind === 'cell' || k.kind === 'range') && inB(k.a.r, k.a.c) && inB(k.b.r, k.b.c)) { for (const p of k.kind === 'cell' ? [k.a] : [k.a, k.b]) { p.r += dr; p.c += dc; } if (S !== T || k.sheet != null) k.sheet = home === T && S !== T ? null : T.name; return k; }
    if (moving && S !== T && k.sheet == null) { k.sheet = S.name; return k; } return undefined; }); });
  for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) { const k = K(r, c); items.push([r, c, S.cells.get(k), S.styles.get(k)]); put(S.cells, k, undefined); put(S.styles, k, undefined); }
  for (const [r, c, v, s] of items) { setCell(T, r + dr, c + dc, v); put(T.styles, K(r + dr, c + dc), s); }
}
function sortRows(S, b, col, desc) {
  const rows = []; for (let r = b.r1; r <= b.r2; r++) { const v = getVal(S, r, col); rows.push({ r, v: v instanceof XErr ? v.e : v, cells: [], n: 0 }); }
  for (const o of rows) for (let c = b.c1; c <= b.c2; c++) { const k = K(o.r, c), v = S.cells.get(k); o.cells.push([v, S.styles.get(k)]); }
  const blank = o => o.v === null || o.v === ''; rows.sort((x, y) => blank(x) - blank(y) || (blank(x) ? 0 : (desc ? -1 : 1) * (typeof x.v === 'string' && typeof y.v === 'string' ? x.v.localeCompare(y.v, undefined, { numeric: true, sensitivity: 'base' }) : cmp(x.v, y.v))) || x.r - y.r);
  rows.forEach((o, i) => { const r = b.r1 + i; o.cells.forEach(([v, s], j) => { const k = K(r, b.c1 + j); put(S.cells, k, isF(v) ? shiftF(v, r - o.r, 0) : v); put(S.styles, k, s); }); });
}
function region(S, r, c) { // the block of filled cells around a cell
  let b = { r1: r, r2: r, c1: c, c2: c }; const U = used(S), has = (r1, c1, r2, c2) => { for (let i = Math.max(0, r1); i <= Math.min(r2, U.r); i++) for (let j = Math.max(0, c1); j <= Math.min(c2, U.c); j++) if (S.cells.has(K(i, j))) return true; return false; };
  for (let go = true; go;) { go = false; if (b.r1 > 0 && has(b.r1 - 1, b.c1 - 1, b.r1 - 1, b.c2 + 1)) { b.r1--; go = true; } if (has(b.r2 + 1, b.c1 - 1, b.r2 + 1, b.c2 + 1)) { b.r2++; go = true; } if (b.c1 > 0 && has(b.r1 - 1, b.c1 - 1, b.r2 + 1, b.c1 - 1)) { b.c1--; go = true; } if (has(b.r1 - 1, b.c2 + 1, b.r2 + 1, b.c2 + 1)) { b.c2++; go = true; } }
  b.r2 = Math.min(b.r2, S.rows - 1); b.c2 = Math.min(b.c2, S.cols - 1); return b;
}
function hasHeader(S, b) { if (b.r2 <= b.r1) return false; let diff = false; for (let c = b.c1; c <= b.c2; c++) { const h = getVal(S, b.r1, c); if (h !== null && typeof h !== 'string') return false; const x = getVal(S, b.r1 + 1, c), s = styleOf(S, b.r1, c), t = styleOf(S, b.r1 + 1, c); if (h !== null && ((x !== null && typeof x !== 'string') || (s && s.b && !(t && t.b)))) diff = true; } return diff; }
function series(vals, n) { // continues a run of source cells by n cells
  const N = vals.length, out = [], nm = vals.every(v => typeof v.v === 'number'), dt = nm && vals.every(v => isDateFmt(v.nf));
  if (nm && (N > 1 || dt)) {
    if (dt && N > 1) { const p = vals.map(v => toDate(v.v)), mo = p.map(d => d.getUTCFullYear() * 12 + d.getUTCMonth()), g = mo[1] - mo[0]; if (g && p.every((d, i) => d.getUTCDate() === p[0].getUTCDate() && (!i || mo[i] - mo[i - 1] === g))) { for (let i = 1; i <= n; i++) out.push(addMonths(vals[N - 1].v, g * i)); return out; } }
    const s = N > 1 ? vals[1].v - vals[0].v : 1; if (vals.every((v, i) => !i || Math.abs(v.v - vals[i - 1].v - s) < 1e-9)) { for (let i = 1; i <= n; i++) out.push(+(vals[N - 1].v + s * i).toPrecision(14)); return out; }
  }
  for (const L of [MONTHS, DAYS, MONTHS.map(m => m.slice(0, 3)), DAYS.map(d => d.slice(0, 3))]) { const ix = vals.map(v => L.indexOf(v.v)); if (ix.every(i => i >= 0)) { const s = N > 1 ? ix[1] - ix[0] : 1; for (let i = 1; i <= n; i++) out.push(L[(((ix[N - 1] + s * i) % L.length) + L.length) % L.length]); return out; } }
  const m = vals.map(v => typeof v.v === 'string' && !isF(v.v) ? /^(.*?)(\d{1,9})$/.exec(v.v) : null);
  if (m.every(x => x && x[1] && x[1] === m[0][1])) { const s = N > 1 ? m[1][2] - m[0][2] : 1; if (m.every((x, i) => !i || x[2] - m[i - 1][2] === s)) { for (let i = 1; i <= n; i++) out.push(m[0][1] + String(Math.max(0, +m[N - 1][2] + s * i)).padStart(m[0][2][0] === '0' ? m[0][2].length : 0, '0')); return out; } }
  return null;
}
function fill(S, src, dst) { // dst contains src and extends it in one direction
  const down = dst.r2 > src.r2, up = dst.r1 < src.r1, vert = down || up, back = up || dst.c1 < src.c1;
  const L = vert ? src.r2 - src.r1 + 1 : src.c2 - src.c1 + 1, n = (vert ? dst.r2 - dst.r1 : dst.c2 - dst.c1) + 1 - L;
  for (let x = vert ? src.c1 : src.r1; x <= (vert ? src.c2 : src.r2); x++) {
    const at = i => vert ? [src.r1 + i, x] : [x, src.c1 + i], ids = [...Array(L).keys()]; if (back) ids.reverse();
    const vals = ids.map(i => { const [r, c] = at(i), s = styleOf(S, r, c); return { v: S.cells.get(K(r, c)), nf: s && s.nf, r, c, s }; }), ser = series(vals, n);
    for (let i = 0; i < n; i++) { const [r, c] = at(back ? -1 - i : L + i), o = vals[i % L]; setCell(S, r, c, ser ? ser[i] : isF(o.v) ? shiftF(o.v, r - o.r, c - o.c) : o.v); put(S.styles, K(r, c), o.s); }
  }
}
function toCSV(S, sep = ',') { const U = used(S), o = []; for (let r = 0; r <= U.r; r++) { const l = []; for (let c = 0; c <= U.c; c++) { const s = show(getVal(S, r, c), styleOf(S, r, c)); l.push(/["\n\r]/.test(s) || s.includes(sep) ? '"' + s.replace(/"/g, '""') + '"' : s); } o.push(l.join(sep)); } return o.join('\r\n'); }
function parseDelim(t, sep) { const rows = [[]]; let i = 0, f = '', q = false; t = t.replace(/^\ufeff/, '');
  for (; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; } else if (c === '"' && f === '') q = true; else if (c === sep) { rows[rows.length - 1].push(f); f = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; rows[rows.length - 1].push(f); f = ''; rows.push([]); } else f += c; }
  rows[rows.length - 1].push(f); const l = rows[rows.length - 1]; if (rows.length > 1 && l.length === 1 && l[0] === '') rows.pop(); return rows; }
/* typed or pasted text into a cell; "=" starts a formula, a leading ' keeps text as it is */
function enter(S, r, c, text, plainFormula) {
  const st = styleOf(S, r, c) || {}; let v, nf;
  if (text === '') return setCell(S, r, c, undefined);
  if (text[0] === "'") { const t = text.slice(1); v = t && /^[=']/.test(t) ? "'" + t : t; if (v && typeof parseInput(v).v !== 'string') v = t; if (v === '') v = undefined; }
  else if (isTextFmt(st.nf)) v = /^[=']/.test(text) ? "'" + text : text;
  else if (text[0] === '=' && text.length > 1 && !plainFormula) { v = tidy(text); if (!st.nf) nf = inheritNf(S, v); }
  else { const p = parseInput(text); v = p.v; nf = p.nf; if (typeof v === 'string' && /^['=]/.test(v)) v = "'" + v; if (typeof v === 'number' && !p.nf && st.nf && /%/.test(st.nf)) v = +(v / 100).toPrecision(15); }
  setCell(S, r, c, v); if (nf && (!st.nf || (isDateFmt(nf) !== isDateFmt(st.nf)))) setStyle(S, r, c, { nf });
}
function inheritNf(S, f) { const T = tokens(f.slice(1)), fn = T.filter(k => k.t === 'fn').map(k => k.x);
  if (/^=(TODAY|DATE|EDATE|EOMONTH|WORKDAY|DATEVALUE)\(/.test(f)) return 'yyyy-mm-dd'; if (/^=NOW\(\)/.test(f)) return 'yyyy-mm-dd hh:mm';
  if (fn.some(x => !/^(SUM|SUMIFS?|AVERAGE|AVERAGEIFS?|MIN|MAX|MEDIAN|ROUND|ABS|IF|IFERROR)$/.test(x)) || T.some(k => /^[/^&]$/.test(k.x))) return;
  const k = T.find(k => k.t === 'ref'), R = k && (k.sheet == null ? S : findSheet(k.sheet)), s = R && styleOf(R, k.kind === 'cols' ? 1 : k.a.r, k.a.c); if (s && s.nf && !isTextFmt(s.nf) && !(isDateFmt(s.nf) && (fn.length ? !/^(MIN|MAX)$/.test(fn[0]) : T.some(k => k.t === 'op')))) return s.nf; }
function editText(S, r, c) { const v = S.cells.get(K(r, c)), st = styleOf(S, r, c); if (v === undefined) return ''; if (isF(v)) return v;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') { if (st && isDateFmt(st.nf)) { const f = v % 1, d = v >= 1; return fmtCode(v, (d ? 'yyyy-mm-dd' : '') + (d && f ? ' ' : '') + (f || !d ? (Math.round(f * 86400) % 60 ? 'hh:mm:ss' : 'hh:mm') : '')); } if (st && /%/.test(st.nf || '')) return general(+(v * 100).toPrecision(15)) + '%'; return String(v); }
  const t = lit(v); return !isTextFmt(st && st.nf) && (/^['=]/.test(t) || typeof parseInput(t).v !== 'string') ? "'" + t : t; }
