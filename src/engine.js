/* ---------- addresses, dates, errors ---------- */
const COLS = 16384, MAXR = 1048576;
const K = (r, c) => r * COLS + c, kr = k => Math.floor(k / COLS), kc = k => k % COLS;
const colName = c => { let s = ''; for (c++; c > 0; c = Math.floor((c - 1) / 26)) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s; };
const colNum = s => { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
const addr = (r, c) => colName(c) + (r + 1);
class XErr { constructor(e, why) { this.e = e; this.why = why || ''; } toString() { return this.e; } }
const E = {
  DIV: new XErr('#DIV/0!', 'Division by zero'), VAL: new XErr('#VALUE!', 'A value has the wrong type'),
  REF: new XErr('#REF!', 'Points to a cell or sheet that no longer exists'), NAME: new XErr('#NAME?', 'Unknown function or name'),
  NUM: new XErr('#NUM!', 'Number out of range'), NA: new XErr('#N/A', 'No match found'),
  CYC: new XErr('#CYCLE!', 'The formula depends on its own cell'), SYN: new XErr('#ERROR!', 'The formula could not be read'),
};
const DAY = 864e5, EPOCH = 25569;
const serial = (y, m, d) => { const t = new Date(0); t.setUTCFullYear(y, m, d); return t.getTime() / DAY + EPOCH; };
const toDate = n => new Date(Math.round((n - EPOCH) * DAY / 1000) * 1000);
const nowSerial = () => { const d = new Date(); return serial(d.getFullYear(), d.getMonth(), d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DAY_FIRST = (() => { try { return new Intl.DateTimeFormat().formatToParts(new Date()).find(p => p.type === 'day' || p.type === 'month').type === 'day'; } catch { return false; } })();

/* ---------- turning typed text into values ---------- */
const CUR = '$€£¥₩₹';
function parseInput(text) {
  const t = text.trim();
  if (t === '') return { v: text === '' ? undefined : text };
  if (/^(true|false)$/i.test(t)) return { v: t.toLowerCase() === 'true' };
  let m = /^([-+]?)\s*([$€£¥₩₹]|RM\s?)?\s*([-+]?)((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?|\.\d+)(e[-+]?\d+)?\s*(%?)$/i.exec(t);
  if (m && !(m[1] && m[3])) {
    let n = parseFloat(m[4].replace(/,/g, '') + (m[5] || ''));
    if (!isFinite(n)) return { v: text };
    if (m[1] === '-' || m[3] === '-') n = -n;
    const d = (m[4].split('.')[1] || '').length, dec = d ? '.' + '0'.repeat(d) : '';
    if (m[6]) return { v: +(n / 100).toPrecision(15), nf: '0' + dec + '%' };
    if (m[2]) return { v: n, nf: curCode(m[2].trim(), d ? 2 : 0) };
    if (m[4].includes(',')) return { v: n, nf: '#,##0' + dec };
    return { v: n };
  }
  const time = s => { if (!s) return 0; const q = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(s.trim()); if (!q) return NaN;
    let h = +q[1]; if (q[4]) { if (h < 1 || h > 12) return NaN; h = h % 12 + (/pm/i.test(q[4]) ? 12 : 0); }
    return h > 23 || +q[2] > 59 || +(q[3] || 0) > 59 ? NaN : (h * 3600 + q[2] * 60 + +(q[3] || 0)) / 86400; };
  const mk = (y, mo, d, tm) => { y = +y; if (y < 100) y += y < 50 ? 2000 : 1900; mo = +mo - 1; d = +d; const n = serial(y, mo, d), D = toDate(n), f = time(tm);
    if (y < 1900 || y > 9999 || D.getUTCMonth() !== mo || D.getUTCDate() !== d || isNaN(f)) return null;
    return { v: n + f, nf: tm ? 'yyyy-mm-dd hh:mm' : 'yyyy-mm-dd' }; };
  const T = '(?:[ T]+(\\d{1,2}:\\d{2}(?::\\d{2})?\\s*(?:am|pm)?))?$';
  let o = null;
  if (m = new RegExp('^(\\d{4})[-/.](\\d{1,2})[-/.](\\d{1,2})' + T, 'i').exec(t)) o = mk(m[1], m[2], m[3], m[4]);
  else if (m = new RegExp('^(\\d{1,2})[-/](\\d{1,2})[-/](\\d{4}|\\d{2})' + T, 'i').exec(t)) o = DAY_FIRST ? mk(m[3], m[2], m[1], m[4]) : mk(m[3], m[1], m[2], m[4]);
  else if (m = /^(\d{1,2})[ -]([a-z]{3,9})\.?,?[ -](\d{4})$/i.exec(t)) { const i = monthIdx(m[2]); if (i >= 0) o = mk(m[3], i + 1, m[1]); }
  else if (m = /^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i.exec(t)) { const i = monthIdx(m[1]); if (i >= 0) o = mk(m[3], i + 1, m[2]); }
  else if (/^\d{1,2}:\d{2}/.test(t)) { const f = time(t); if (!isNaN(f)) o = { v: f, nf: 'hh:mm' }; }
  return o || { v: text };
}
const monthIdx = s => MONTHS.findIndex(m => m.toLowerCase() === s.toLowerCase() || m.slice(0, 3).toLowerCase() === s.toLowerCase());
const curCode = (sym, d) => (sym.length > 1 ? '"' + sym + ' "' : sym) + '#,##0' + (d ? '.' + '0'.repeat(d) : '');

/* ---------- number formats (Excel codes, e.g. "#,##0.00", "yyyy-mm-dd") ---------- */
const nfCache = new Map();
function nfParse(code) {
  let p = nfCache.get(code); if (p) return p;
  const secs = []; let cur = [], i = 0;
  while (i < code.length) {
    const rest = code.slice(i); let m;
    if (rest[0] === ';') { secs.push(cur); cur = []; i++; }
    else if (m = /^"([^"]*)"?/.exec(rest)) { cur.push(['s', m[1]]); i += m[0].length; }
    else if (rest[0] === '\\') { cur.push(['s', rest[1] || '']); i += 2; }
    else if (rest[0] === '_') { cur.push(['s', ' ']); i += 2; }
    else if (rest[0] === '*') i += 2;
    else if (m = /^\[\$([^\]-]*)[^\]]*\]/.exec(rest)) { cur.push(['s', m[1]]); i += m[0].length; }
    else if (m = /^\[(h+|m+|s+)\]/i.exec(rest)) { cur.push(['el', m[1][0].toLowerCase()]); i += m[0].length; }
    else if (m = /^\[[^\]]*\]/.exec(rest)) i += m[0].length;
    else if (m = /^general/i.exec(rest)) { cur.push(['g']); i += 7; }
    else if (m = /^(am\/pm|a\/p)/i.exec(rest)) { cur.push(['ap']); i += m[0].length; }
    else if (m = /^(y+|m+|d+|h+|s+)/i.exec(rest)) { cur.push(['d', m[1][0].toLowerCase(), m[1].length]); i += m[0].length; }
    else if (m = /^[#0?][#0?,]*(?:\.[#0?]*)?(?:e[+-]0+)?|^\.[#0?]+/i.exec(rest)) { cur.push(['n', m[0]]); i += m[0].length; }
    else { cur.push(['s', rest[0]]); i++; }
  }
  secs.push(cur);
  for (const s of secs) {
    s.date = s.some(t => t[0] === 'd' || t[0] === 'el'); s.pct = s.filter(t => t[0] === 's' && t[1] === '%').length; s.ap = s.some(t => t[0] === 'ap');
    const d = s.filter(t => t[0] === 'd' || t[0] === 'el');
    d.forEach((t, j) => { if (t[1] === 'm' && t[0] === 'd' && t[2] < 3 && ((d[j - 1] && d[j - 1][1] === 'h') || (d[j + 1] && d[j + 1][1] === 's'))) t[1] = 'M'; });
  }
  nfCache.set(code, p = secs); return p;
}
const isDateFmt = nf => !!nf && nfParse(nf)[0].date;
const isTextFmt = nf => nf === '@';
const general = n => { if (!isFinite(n)) return '#NUM!'; const a = Math.abs(n); if (a !== 0 && (a >= 1e15 || a < 1e-9)) return n.toExponential(5).replace(/\.?0+e/, 'e').replace('e', 'E'); return String(+n.toPrecision(12)); };
function fixed(n, d) { // rounds halves away from zero, as spreadsheets do
  const p = Math.min(d, 20); if (n < 1e21 && p < 16) { const e = Number(Math.round(Number(n + 'e' + p)) + 'e-' + p); if (isFinite(e)) return e.toFixed(p); } return n.toFixed(p);
}
function numPart(n, f) {
  const em = /^(.*?)e([+-])(0+)$/i.exec(f);
  if (em) { const d = ((em[1].split('.')[1]) || '').length, [a, b] = n.toExponential(d).split('e'); return a + 'E' + (b[0] === '-' ? '-' : em[2] === '+' ? '+' : '') + b.slice(1).padStart(em[3].length, '0'); }
  let [ip, dp = ''] = f.split('.'); const trail = /,+$/.exec(ip); if (trail) { n /= 1000 ** trail[0].length; ip = ip.slice(0, -trail[0].length); }
  let [a, b = ''] = fixed(n, dp.length).split('.');
  const min = (ip.match(/0/g) || []).length; a = a === '0' && !min ? '' : a.padStart(min, '0');
  if (ip.includes(',')) a = a.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const keep = dp.replace(/[#?]+$/, '').length; while (b.length > keep && b.endsWith('0')) b = b.slice(0, -1);
  return a + (b || (dp && keep) ? '.' + b : '');
}
function fmtCode(v, code) {
  const S = nfParse(code);
  if (typeof v === 'string') { const s = S[3] || (code.includes('@') ? S[S.length - 1] : null); return s ? s.map(t => t[0] === 's' ? (t[1] === '@' ? v : t[1]) : '').join('') : v; }
  if (code === '@') return general(v);
  let s = S[0], n = v, sign = '';
  if (v < 0 && S[1] && S[1].length) { s = S[1]; n = -v; } else if (v === 0 && S[2] && S[2].length) s = S[2]; else if (v < 0 && !s.date) { n = -v; sign = '-'; }
  if (s.date) {
    if (v < 0 || v > 2958466) return '#NUM!';
    const D = toDate(v), h = D.getUTCHours(), z = (x, l) => String(x).padStart(l, '0');
    return s.map(([k, a, l]) => {
      if (k === 's') return a; if (k === 'ap') return h < 12 ? 'AM' : 'PM';
      if (k === 'el') return Math.floor(v * (a === 'h' ? 24 : a === 'm' ? 1440 : 86400) + 1e-7);
      if (k !== 'd') return '';
      const mo = D.getUTCMonth(), d = D.getUTCDate(), w = DAYS[D.getUTCDay()];
      switch (a) {
        case 'y': return l > 2 ? z(D.getUTCFullYear(), 4) : z(D.getUTCFullYear() % 100, 2);
        case 'm': return l > 3 ? MONTHS[mo] : l === 3 ? MONTHS[mo].slice(0, 3) : z(mo + 1, l);
        case 'd': return l > 3 ? w : l === 3 ? w.slice(0, 3) : z(d, l);
        case 'h': return z(s.ap ? h % 12 || 12 : h, l);
        case 'M': return z(D.getUTCMinutes(), l);
        case 's': return z(D.getUTCSeconds(), l);
      }
    }).join('');
  }
  for (let i = 0; i < s.pct; i++) n = +(n * 100).toPrecision(15);
  const out = s.map(t => t[0] === 's' ? t[1] : t[0] === 'g' ? general(n) : t[0] === 'n' ? numPart(n, t[1]) : '').join('');
  return sign && /[1-9]/.test(out) ? sign + out : out;
}
function show(v, st) {
  if (v === null || v === undefined) return '';
  if (v instanceof XErr) return v.e;
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (st && st.nf) return fmtCode(v, st.nf);
  return typeof v === 'number' ? general(v) : v;
}
function shiftDecimals(nf, d, v) {
  if (nf && isDateFmt(nf)) return nf;
  if (!nf || nf === '@') { const n = typeof v === 'number' ? (general(v).split('.')[1] || '').length : 0; const x = Math.max(0, n + d); return x ? '0.' + '0'.repeat(x) : '0'; }
  return nf.replace(/([#0?][#0?,]*)(?:\.([#0?]*))?/g, (_, a, b = '') => { const n = Math.max(0, Math.min(10, b.length + d)); return a + (n ? '.' + '0'.repeat(n) : ''); });
}

/* ---------- formula text: tokens and reference rewriting ---------- */
const RX = {
  ws: /\s+/uy, str: /"(?:[^"]|"")*"/uy, err: /#(?:REF!|N\/A|DIV\/0!|VALUE!|NAME\?|NUM!)/iuy,
  ref: /(?:('(?:[^']|'')+'|[\p{L}_][\p{L}\p{N}_.]*)!)?(?:(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?::(\$?)([A-Z]{1,3})(\$?)(\d{1,7}))?|(\$?)([A-Z]{1,3}):(\$?)([A-Z]{1,3})|(\$?)(\d{1,7}):(\$?)(\d{1,7}))(?![\p{L}\p{N}_(.!])/iuy,
  num: /(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/iuy, fn: /[\p{L}_][\p{L}\p{N}_.]*(?=\s*\()/uy, id: /[\p{L}_][\p{L}\p{N}_.]*/uy, op: /<=|>=|<>|[-+*/^&=<>%(),;:]/uy,
};
const tokCache = new Map();
function tokens(src) { // src without the leading "="
  let out = tokCache.get(src); if (out) return out;
  out = []; let i = 0;
  scan: while (i < src.length) {
    for (const t in RX) {
      const rx = RX[t]; rx.lastIndex = i; const m = rx.exec(src); if (!m) continue;
      const k = { t, x: m[0], s: i, e: i + m[0].length };
      if (t === 'ref') {
        k.sheet = m[1] ? (m[1][0] === "'" ? m[1].slice(1, -1).replace(/''/g, "'") : m[1]) : null;
        if (m[3]) { k.kind = m[7] ? 'range' : 'cell'; k.a = { c: colNum(m[3]), r: m[5] - 1, ac: !!m[2], ar: !!m[4] }; k.b = m[7] ? { c: colNum(m[7]), r: m[9] - 1, ac: !!m[6], ar: !!m[8] } : k.a; }
        else if (m[11]) { k.kind = 'cols'; k.a = { c: colNum(m[11]), ac: !!m[10], r: 0 }; k.b = { c: colNum(m[13]), ac: !!m[12], r: MAXR - 1 }; }
        else { k.kind = 'rows'; k.a = { r: m[15] - 1, ar: !!m[14], c: 0 }; k.b = { r: m[17] - 1, ar: !!m[16], c: COLS - 1 }; }
        if (Math.min(k.a.r, k.b.r) < 0 || Math.max(k.a.r, k.b.r) >= MAXR || Math.max(k.a.c, k.b.c) >= COLS) continue;
      }
      out.push(k); i = k.e; continue scan;
    }
    out.push({ t: 'bad', x: src[i], s: i, e: ++i });
  }
  if (tokCache.size > 50000) tokCache.clear();
  tokCache.set(src, out); return out;
}
const qSheet = n => /^[\p{L}_][\p{L}\p{N}_]*$/u.test(n) && !/^[A-Z]{1,3}\d+$/i.test(n) ? n : "'" + n.replace(/'/g, "''") + "'";
function refText(k) {
  const C = p => (p.ac ? '$' : '') + colName(p.c), R = p => (p.ar ? '$' : '') + (p.r + 1), pre = k.sheet != null ? qSheet(k.sheet) + '!' : '';
  if (k.kind === 'cell') return pre + C(k.a) + R(k.a);
  if (k.kind === 'cols') return pre + C(k.a) + ':' + C(k.b);
  if (k.kind === 'rows') return pre + R(k.a) + ':' + R(k.b);
  return pre + C(k.a) + R(k.a) + ':' + C(k.b) + R(k.b);
}
/* fn(ref copy) returns a ref, null for #REF!, or undefined to leave it alone */
function rewrite(f, fn) {
  let hit = false;
  const s = tokens(f.slice(1)).map(k => {
    if (k.t !== 'ref') return k.x;
    const n = fn({ ...k, a: { ...k.a }, b: { ...k.b } }); if (n === undefined) return k.x;
    hit = true; return n === null ? '#REF!' : refText(n);
  }).join('');
  return hit ? '=' + s : f;
}
const shiftF = (f, dr, dc) => (!dr && !dc) ? f : rewrite(f, k => {
  for (const p of k.kind === 'cell' ? [k.a] : [k.a, k.b]) {
    if (k.kind !== 'cols' && !p.ar) p.r += dr; if (k.kind !== 'rows' && !p.ac) p.c += dc;
    if (p.r < 0 || p.c < 0 || p.r >= MAXR || p.c >= COLS) return null;
  }
  return k;
});
function tidy(f) { // upper-case names and references, close open brackets
  let open = 0;
  let s = tokens(f.slice(1)).map(k => { if (k.x === '(') open++; if (k.x === ')') open--; return k.t === 'ref' ? refText(k) : k.t === 'fn' || (k.t === 'id' && /^(true|false)$/i.test(k.x)) ? k.x.toUpperCase() : k.x; }).join('');
  return '=' + s.trimEnd() + ')'.repeat(Math.max(0, open));
}

/* ---------- parser: formula text to closures ---------- */
class Arr { constructor(h, w, get) { this.h = h; this.w = w; this.get = get; } *[Symbol.iterator]() { for (let i = 0; i < this.h; i++) for (let j = 0; j < this.w; j++) yield this.get(i, j); } }
const one = v => { if (v instanceof Arr) { if (v.h !== 1 || v.w !== 1) throw E.VAL; v = v.get(0, 0); } if (v instanceof XErr) throw v; return v; };
const num = v => { v = one(v); if (typeof v === 'number') return v; if (v === null) return 0; if (typeof v === 'boolean') return +v; const p = parseInput(v).v; if (typeof p !== 'number') throw E.VAL; return p; };
const str = v => { v = one(v); return v === null ? '' : show(v); };
const bool = v => { v = one(v); if (typeof v === 'string') { if (/^true$/i.test(v)) return true; if (/^false$/i.test(v)) return false; throw E.VAL; } return !!v; };
const fin = n => { if (typeof n !== 'number' || isNaN(n) || !isFinite(n)) throw E.NUM; return n; };
const rank = v => typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2;
function cmp(a, b) {
  if (a === null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b === null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') { a = a.toLowerCase(); b = b.toLowerCase(); }
  return a < b ? -1 : a > b ? 1 : 0;
}
const OPS = {
  '+': (a, b) => { const x = num(a), y = num(b), s = x + y; return Math.abs(s) < 1e-15 * Math.abs(x) * 4 ? 0 : fin(s); }, '*': (a, b) => fin(num(a) * num(b)),
  '-': (a, b) => { const x = num(a), y = num(b), s = x - y; return Math.abs(s) < 1e-15 * Math.abs(x) * 4 ? 0 : fin(s); },
  '/': (a, b) => { const d = num(b), n = num(a); if (!d) throw E.DIV; return fin(n / d); }, '^': (a, b) => fin(num(a) ** num(b)), '&': (a, b) => str(a) + str(b),
  '=': (a, b) => cmp(one(a), one(b)) === 0, '<>': (a, b) => cmp(one(a), one(b)) !== 0, '<': (a, b) => cmp(one(a), one(b)) < 0, '>': (a, b) => cmp(one(a), one(b)) > 0,
  '<=': (a, b) => cmp(one(a), one(b)) <= 0, '>=': (a, b) => cmp(one(a), one(b)) >= 0,
};
const lift = f => (a, b) => { // element-wise on ranges
  if (a instanceof Arr && a.h === 1 && a.w === 1) a = one(a); if (b instanceof Arr && b.h === 1 && b.w === 1) b = one(b);
  if (!(a instanceof Arr) && !(b instanceof Arr)) return f(a, b);
  const g = (x, i, j) => { if (!(x instanceof Arr)) return x; if (x.h === 1) i = 0; if (x.w === 1) j = 0; return i < x.h && j < x.w ? x.get(i, j) : E.NA; };
  const h = Math.max(a instanceof Arr ? a.h : 1, b instanceof Arr ? b.h : 1), w = Math.max(a instanceof Arr ? a.w : 1, b instanceof Arr ? b.w : 1), out = [];
  for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { let v; try { v = f(g(a, i, j), g(b, i, j)); } catch (e) { if (!(e instanceof XErr)) throw e; v = e; } out.push(v); }
  return new Arr(h, w, (i, j) => out[i * w + j]);
};
for (const o in OPS) OPS[o] = lift(OPS[o]);
const NEG = lift(a => -num(a)), PCT = lift(a => num(a) / 100);
const LEVELS = [['=', '<>', '<', '>', '<=', '>='], ['&'], ['+', '-'], ['*', '/'], ['^']];
const astCache = new Map();
function compile(src) {
  let f = astCache.get(src); if (f) return f;
  const T = tokens(src).filter(k => k.t !== 'ws'); let i = 0;
  const is = x => T[i] && T[i].t === 'op' && T[i].x === x, eat = x => { if (!is(x)) throw E.SYN; i++; };
  const bin = l => { if (l === LEVELS.length) return unary(); let a = bin(l + 1); while (T[i] && T[i].t === 'op' && LEVELS[l].includes(T[i].x)) { const op = OPS[T[i++].x], x = a, y = bin(l + 1); a = c => op(x(c), y(c)); } return a; };
  const unary = () => { if (is('-')) { i++; const a = unary(); return c => NEG(a(c)); } if (is('+')) { i++; return unary(); } let a = atom(); while (is('%')) { i++; const b = a; a = c => PCT(b(c)); } return a; };
  const atom = () => {
    const k = T[i++]; if (!k) throw E.SYN;
    if (k.t === 'num') { const n = +k.x; return () => n; }
    if (k.t === 'str') { const s = k.x.slice(1, -1).replace(/""/g, '"'); return () => s; }
    if (k.t === 'err') { const e = Object.values(E).find(e => e.e === k.x.toUpperCase()); return () => { throw e; }; }
    if (k.t === 'ref') { const g = c => deref(k, c); g.ref = k; return g; }
    if (k.t === 'id') { if (/^true$/i.test(k.x)) return () => true; if (/^false$/i.test(k.x)) return () => false; return () => { throw E.NAME; }; }
    if (k.t === 'fn') {
      const name = k.x.toUpperCase().replace(/^_XLFN\.(_XLWS\.)?/, ''), F = FN[name], args = []; eat('(');
      if (!is(')')) for (;;) { args.push(is(',') || is(';') || is(')') ? () => null : bin(0)); if (is(',') || is(';')) i++; else break; }
      eat(')'); if (!F) return () => { throw new XErr('#NAME?', 'Unknown function ' + name); };
      if (args.length < F.min || args.length > F.max) return () => { throw new XErr('#N/A', name + ' expects ' + F.sig); };
      return F.lazy ? c => F.run(args, c) : c => F.run(args.map(a => a(c)), c);
    }
    if (k.x === '(') { const a = bin(0); eat(')'); return a; }
    throw E.SYN;
  };
  try { f = bin(0); if (i < T.length) throw E.SYN; } catch (e) { if (!(e instanceof XErr)) throw e; f = () => { throw e; }; }
  if (astCache.size > 50000) astCache.clear();
  astCache.set(src, f); return f;
}

/* ---------- evaluation: lazy, cached until the next change ---------- */
let doc = { sheets: [] };
const findSheet = n => doc.sheets.find(s => s.name.toLowerCase() === n.toLowerCase());
const isF = v => typeof v === 'string' && v.length > 1 && v[0] === '=';
const lit = v => typeof v === 'string' && v[0] === "'" ? v.slice(1) : v;
function used(S) { if (!S.used) { let r = 0, c = 0; for (const k of S.cells.keys()) { r = Math.max(r, kr(k)); c = Math.max(c, kc(k)); } S.used = { r, c }; } return S.used; }
function deref(k, ctx) {
  const S = k.sheet == null ? ctx.S : findSheet(k.sheet); if (!S) throw E.REF;
  if (k.kind === 'cell') { return new Rng(S, k.a.r, k.a.c, k.a.r, k.a.c); }
  let r1 = Math.min(k.a.r, k.b.r), r2 = Math.max(k.a.r, k.b.r), c1 = Math.min(k.a.c, k.b.c), c2 = Math.max(k.a.c, k.b.c);
  if (k.kind === 'cols') r2 = Math.max(0, used(S).r); if (k.kind === 'rows') c2 = Math.max(0, used(S).c);
  return new Rng(S, r1, c1, r2, c2);
}
class Rng extends Arr { constructor(S, r1, c1, r2, c2) { super(r2 - r1 + 1, c2 - c1 + 1, (i, j) => getVal(S, r1 + i, c1 + j)); this.r1 = r1; this.c1 = c1; } }
let depth = 0;
function getVal(S, r, c) {
  const k = K(r, c), raw = S.cells.get(k);
  if (raw === undefined) return null; if (!isF(raw)) return lit(raw);
  if (S.cache.has(k)) return S.cache.get(k); if (S.busy.has(k)) return E.CYC;
  if (depth > 100) throw { need: [S, k] };          // long chains continue from the outer loop, so they cannot overflow the stack
  if (depth) return calc(S, k);
  const st = [[S, k]];
  while (st.length) {
    const [s, q] = st[st.length - 1];
    try { if (!s.cache.has(q)) calc(s, q); st.pop(); }
    catch (e) { if (!e.need) throw e; const [ns, nk] = e.need; if (st.some(x => x[0] === ns && x[1] === nk)) ns.cache.set(nk, E.CYC); else st.push(e.need); }
  }
  return S.cache.get(k);
}
function calc(S, k) {
  let v; S.busy.add(k); depth++;
  try { v = one(compile(S.cells.get(k).slice(1))({ S, r: kr(k), c: kc(k) })); if (v === null) v = 0; if (typeof v === 'number' && !isFinite(v)) v = E.NUM; }
  catch (e) { if (!(e instanceof XErr)) throw e; v = e; }
  finally { depth--; S.busy.delete(k); }
  S.cache.set(k, v); return v;
}
const clearCalc = () => { for (const S of doc.sheets) { S.cache = new Map(); S.busy = new Set(); S.used = null; } };

/* ---------- functions ---------- */
const FN = {};
const def = (spec, run, lazy) => { const [name, sig, desc] = spec.split('|'), a = sig ? sig.split(', ') : []; FN[name] = { sig: name + '(' + sig + ')', desc, run, lazy, min: a.filter(x => x[0] !== '[').length, max: /…/.test(sig) ? 999 : a.length }; };
const each = function* (args) { for (const a of args) { if (a instanceof Arr) { for (const v of a) if (v !== null) { if (v instanceof XErr) throw v; yield [v, true]; } } else yield [one(a), false]; } };
const nums = args => { const o = []; for (const [v, inR] of each(args)) { if (inR) { if (typeof v === 'number') o.push(v); } else o.push(num(v)); } return o; };
const sum = a => { let s = 0, c = 0; for (const x of a) { const y = x - c, t = s + y; c = t - s - y; s = t; } return s; };
const asArr = v => v instanceof Arr ? v : new Arr(1, 1, () => v);
const vari = (a, p) => { const n = a.length - (p ? 0 : 1); if (n < 1) throw E.DIV; const m = sum(a) / a.length; return sum(a.map(x => (x - m) ** 2)) / n; };
const wild = s => { let o = ''; for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '~' && /[*?~]/.test(s[i + 1] || '')) o += '\\' + s[++i]; else if (c === '*') o += '[^]*'; else if (c === '?') o += '[^]'; else o += c.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'); } return o; };
function crit(c) {
  c = one(c); if (c === null) c = 0; if (typeof c !== 'string') return v => v !== null && !(v instanceof XErr) && rank(v) === rank(c) && cmp(v, c) === 0;
  const [, op, rest] = /^(<=|>=|<>|=|<|>)?([^]*)$/.exec(c), p = parseInput(rest).v;
  if (op && /[<>]/.test(op) && op !== '<>') { const t = p === undefined ? '' : p; return v => { if (v === null || v instanceof XErr || rank(v) !== rank(t)) return false; const d = cmp(v, t); return op === '<' ? d < 0 : op === '>' ? d > 0 : op === '<=' ? d <= 0 : d >= 0; }; }
  let eq;
  if (rest === '') eq = op ? v => v === null : v => v === null || v === '';
  else if (typeof p !== 'string') eq = v => v !== null && !(v instanceof XErr) && (rank(v) === rank(p) ? cmp(v, p) === 0 : typeof v === 'string' && v.toLowerCase() === rest.toLowerCase());
  else { const rx = new RegExp('^' + wild(rest) + '$', 'i'); eq = v => typeof v === 'string' && rx.test(v); }
  return op === '<>' ? v => !eq(v) : eq;
}
function matchIdx(pairs) { const P = []; for (let i = 0; i < pairs.length; i += 2) P.push([asArr(pairs[i]), crit(pairs[i + 1])]); if (pairs.length % 2) throw E.VAL; const { h, w } = P[0][0]; if (P.some(p => p[0].h !== h || p[0].w !== w)) throw E.VAL;
  const o = []; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) if (P.every(([a, f]) => f(a.get(i, j)))) o.push([i, j]); return o; }
const pick = (rng, idx) => { rng = asArr(rng); return idx.filter(([i, j]) => i < rng.h && j < rng.w).map(([i, j]) => { const v = rng.get(i, j); if (v instanceof XErr) throw v; return v; }).filter(v => typeof v === 'number'); };
const avg = a => { if (!a.length) throw E.DIV; return sum(a) / a.length; };
const round = (n, d, f) => { d = Math.trunc(d); const m = Number(Math.abs(n) + 'e' + d); const x = isNaN(m) ? Math.abs(n) * 10 ** d : m; return Math.sign(n) * (Number(f(+x.toPrecision(15)) + 'e' + -d) || 0) || 0; };
const pctl = (a, p) => { if (!a.length || p < 0 || p > 1) throw E.NUM; a.sort((x, y) => x - y); const i = (a.length - 1) * p, f = Math.floor(i); return a[f] + (i - f) * ((a[f + 1] ?? a[f]) - a[f]); };
const D = v => toDate(Math.floor(num(v)));
const addMonths = (v, n, end) => { const d = D(v), y = d.getUTCFullYear(), m = d.getUTCMonth() + n; const last = toDate(serial(y, m + 1, 0)).getUTCDate(); return serial(y, m, end ? last : Math.min(d.getUTCDate(), last)); };
const lookup = (v, n, get, mode) => { // 0 exact, 1 next smaller, -1 next larger
  v = one(v); if (mode === 0) { const rx = typeof v === 'string' && /[*?]/.test(v) ? new RegExp('^' + wild(v) + '$', 'i') : null; for (let i = 0; i < n; i++) { const x = get(i); if (x === null || x instanceof XErr) continue; if (rx ? typeof x === 'string' && rx.test(x) : rank(x) === rank(v ?? 0) && cmp(x, v) === 0) return i; } throw E.NA; }
  let best = -1; for (let i = 0; i < n; i++) { const x = get(i); if (x === null || x instanceof XErr || rank(x) !== rank(v ?? 0)) continue; const d = cmp(x, v) * mode; if (d <= 0 && (best < 0 || cmp(x, get(best)) * mode >= 0)) best = i; } if (best < 0) throw E.NA; return best;
};
const holidays = h => new Set(h === undefined || h === null ? [] : nums([h]).map(Math.floor));
const isWork = (n, H) => { const d = toDate(n).getUTCDay(); return d && d !== 6 && !H.has(n); };
const agg = { 1: a => avg(nums(a)), 2: a => nums(a).length, 3: a => [...each(a)].length, 4: a => nums(a).reduce((x, y) => Math.max(x, y), -Infinity), 5: a => nums(a).reduce((x, y) => Math.min(x, y), Infinity), 6: a => nums(a).reduce((x, y) => x * y, 1), 9: a => sum(nums(a)) };
const pmt = (r, n, pv, fv = 0, t = 0) => r === 0 ? -(pv + fv) / n : -(r * (fv + pv * (1 + r) ** n)) / ((1 + r * t) * ((1 + r) ** n - 1));
const fvf = (r, n, p, pv = 0, t = 0) => r === 0 ? -(pv + p * n) : -(pv * (1 + r) ** n + p * (1 + r * t) * ((1 + r) ** n - 1) / r);
const solve = (f, x) => { for (let i = 0; i < 100; i++) { const y = f(x), d = (f(x + 1e-6) - y) / 1e-6, n = x - y / d; if (!isFinite(n)) break; if (Math.abs(n - x) < 1e-10) return n; x = n; } throw E.NUM; };
const opt = (v, d) => v === undefined || v === null ? d : num(v);

def('SUM|number1, [number2…]|Adds numbers', a => sum(nums(a)));
def('AVERAGE|number1, [number2…]|Mean of the numbers', a => avg(nums(a)));
def('MIN|number1, [number2…]|Smallest number', a => { const n = nums(a); return n.length ? n.reduce((x, y) => Math.min(x, y)) : 0; });
def('MAX|number1, [number2…]|Largest number', a => { const n = nums(a); return n.length ? n.reduce((x, y) => Math.max(x, y)) : 0; });
def('COUNT|value1, [value2…]|How many cells hold numbers', a => { let n = 0; for (const x of a) for (const v of asArr(x)) if (typeof v === 'number') n++; return n; });
def('COUNTA|value1, [value2…]|How many cells are not empty', a => { let n = 0; for (const x of a) for (const v of asArr(x)) if (v !== null) n++; return n; });
def('COUNTBLANK|range|How many cells are empty', ([a]) => { let n = 0; for (const v of asArr(a)) if (v === null || v === '') n++; return n; });
def('PRODUCT|number1, [number2…]|Multiplies numbers', a => nums(a).reduce((x, y) => x * y, 1));
def('MEDIAN|number1, [number2…]|Middle value', a => pctl(nums(a), .5));
def('MODE|number1, [number2…]|Most frequent number', a => { const m = new Map(); let b = null, bn = 1; for (const x of nums(a)) { const n = (m.get(x) || 0) + 1; m.set(x, n); if (n > bn) { bn = n; b = x; } } if (b === null) throw E.NA; return b; });
def('STDEV|number1, [number2…]|Standard deviation of a sample', a => Math.sqrt(vari(nums(a))));
def('STDEVP|number1, [number2…]|Standard deviation of a population', a => Math.sqrt(vari(nums(a), 1)));
def('VAR|number1, [number2…]|Variance of a sample', a => vari(nums(a)));
def('VARP|number1, [number2…]|Variance of a population', a => vari(nums(a), 1));
def('LARGE|range, k|k-th largest value', ([a, k]) => { const n = nums([a]).sort((x, y) => y - x)[num(k) - 1]; if (n === undefined) throw E.NUM; return n; });
def('SMALL|range, k|k-th smallest value', ([a, k]) => { const n = nums([a]).sort((x, y) => x - y)[num(k) - 1]; if (n === undefined) throw E.NUM; return n; });
def('RANK|number, range, [ascending]|Position of a number in a list', ([v, a, o]) => { const n = num(v), L = nums([a]); if (!L.includes(n)) throw E.NA; return 1 + L.filter(x => opt(o, 0) ? x < n : x > n).length; });
def('PERCENTILE|range, k|Value at a percentile from 0 to 1', ([a, k]) => pctl(nums([a]), num(k)));
def('QUARTILE|range, quart|Value at a quartile from 0 to 4', ([a, k]) => pctl(nums([a]), num(k) / 4));
def('SUMIF|range, criterion, [sum_range]|Adds cells that match a condition', ([a, c, s]) => sum(pick(s ?? a, matchIdx([a, c]))));
def('SUMIFS|sum_range, range1, criterion1, [more…]|Adds cells that match every condition', ([s, ...p]) => sum(pick(s, matchIdx(p))));
def('COUNTIF|range, criterion|Counts cells that match a condition', a => matchIdx(a).length);
def('COUNTIFS|range1, criterion1, [more…]|Counts rows that match every condition', a => matchIdx(a).length);
def('AVERAGEIF|range, criterion, [average_range]|Mean of cells that match', ([a, c, s]) => avg(pick(s ?? a, matchIdx([a, c]))));
def('AVERAGEIFS|average_range, range1, criterion1, [more…]|Mean of cells that match every condition', ([s, ...p]) => avg(pick(s, matchIdx(p))));
def('MINIFS|min_range, range1, criterion1, [more…]|Smallest matching value', ([s, ...p]) => { const n = pick(s, matchIdx(p)); return n.length ? n.reduce((x, y) => Math.min(x, y)) : 0; });
def('MAXIFS|max_range, range1, criterion1, [more…]|Largest matching value', ([s, ...p]) => { const n = pick(s, matchIdx(p)); return n.length ? n.reduce((x, y) => Math.max(x, y)) : 0; });
def('SUMPRODUCT|array1, [array2…]|Multiplies arrays and adds the results', a => { const A = a.map(asArr), { h, w } = A[0]; if (A.some(x => x.h !== h || x.w !== w)) throw E.VAL; const o = []; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { let p = 1; for (const x of A) { const v = x.get(i, j); if (v instanceof XErr) throw v; p *= typeof v === 'number' ? v : 0; } o.push(p); } return sum(o); });
def('SUBTOTAL|function_code, range1, [range2…]|Aggregate by code: 1 average, 2 count, 4 max, 5 min, 9 sum', ([f, ...a]) => { const g = agg[num(f) % 100]; if (!g) throw E.VAL; return g(a); });
def('IF|condition, value_if_true, [value_if_false]|Chooses by a condition', (a, c) => bool(a[0](c)) ? a[1](c) : a[2] ? a[2](c) : false, 1);
def('IFS|condition1, value1, [more…]|First value whose condition is true', (a, c) => { for (let i = 0; i + 1 < a.length; i += 2) if (bool(a[i](c))) return a[i + 1](c); throw E.NA; }, 1);
def('IFERROR|value, value_if_error|Replaces an error', (a, c) => { try { return one(a[0](c)); } catch (e) { if (!(e instanceof XErr)) throw e; return a[1](c); } }, 1);
def('IFNA|value, value_if_na|Replaces #N/A', (a, c) => { try { return one(a[0](c)); } catch (e) { if (!(e instanceof XErr) || e.e !== '#N/A') throw e; return a[1](c); } }, 1);
def('SWITCH|value, case1, result1, [more…]|Chooses the matching case', (a, c) => { const v = one(a[0](c)); let i = 1; for (; i + 1 < a.length; i += 2) if (cmp(one(a[i](c)), v) === 0) return a[i + 1](c); if (i < a.length) return a[i](c); throw E.NA; }, 1);
def('CHOOSE|index, value1, [value2…]|Chooses by position', (a, c) => { const i = Math.trunc(num(a[0](c))); if (i < 1 || i >= a.length) throw E.VAL; return a[i](c); }, 1);
def('AND|condition1, [condition2…]|True if all are true', a => { let ok = true; for (const [v, r] of each(a)) if (!(r && typeof v === 'string') && !bool(v)) ok = false; return ok; });
def('OR|condition1, [condition2…]|True if any is true', a => { let ok = false; for (const [v, r] of each(a)) if (!(r && typeof v === 'string') && bool(v)) ok = true; return ok; });
def('XOR|condition1, [condition2…]|True if an odd number are true', a => { let ok = false; for (const [v] of each(a)) if (bool(v)) ok = !ok; return ok; });
def('NOT|condition|Reverses true and false', ([a]) => !bool(a));
def('TRUE||The value TRUE', () => true); def('FALSE||The value FALSE', () => false);
def('ROUND|number, [digits]|Rounds to a number of digits', ([a, d]) => round(num(a), opt(d, 0), Math.round));
def('ROUNDUP|number, [digits]|Rounds away from zero', ([a, d]) => round(num(a), opt(d, 0), Math.ceil));
def('ROUNDDOWN|number, [digits]|Rounds toward zero', ([a, d]) => round(num(a), opt(d, 0), Math.floor));
def('TRUNC|number, [digits]|Cuts off decimals', ([a, d]) => round(num(a), opt(d, 0), Math.floor));
def('INT|number|Rounds down to an integer', ([a]) => Math.floor(num(a)));
def('CEILING|number, [multiple]|Rounds up to a multiple', ([a, m]) => { const s = Math.abs(opt(m, 1)); return s ? +(Math.ceil(+(num(a) / s).toPrecision(15)) * s).toPrecision(15) : 0; });
def('FLOOR|number, [multiple]|Rounds down to a multiple', ([a, m]) => { const s = Math.abs(opt(m, 1)); if (!s) throw E.DIV; return +(Math.floor(+(num(a) / s).toPrecision(15)) * s).toPrecision(15); });
def('MROUND|number, multiple|Rounds to the nearest multiple', ([a, m]) => { const s = num(m), n = num(a); if (!s) return 0; if (n * s < 0) throw E.NUM; return +(Math.round(n / s) * s).toPrecision(15); });
def('ABS|number|Absolute value', ([a]) => Math.abs(num(a))); def('SIGN|number|-1, 0 or 1', ([a]) => Math.sign(num(a)));
def('SQRT|number|Square root', ([a]) => fin(Math.sqrt(num(a)))); def('POWER|number, exponent|Raises to a power', ([a, b]) => fin(num(a) ** num(b)));
def('MOD|number, divisor|Remainder', ([a, b]) => { const n = num(a), d = num(b); if (!d) throw E.DIV; return n - d * Math.floor(n / d); });
def('QUOTIENT|number, divisor|Whole part of a division', ([a, b]) => { const d = num(b); if (!d) throw E.DIV; return Math.trunc(num(a) / d); });
def('EXP|number|e to a power', ([a]) => fin(Math.exp(num(a)))); def('LN|number|Natural logarithm', ([a]) => fin(Math.log(num(a))));
def('LOG|number, [base]|Logarithm', ([a, b]) => fin(b === undefined ? Math.log10(num(a)) : Math.log(num(a)) / Math.log(num(b)))); def('LOG10|number|Base-10 logarithm', ([a]) => fin(Math.log10(num(a))));
def('PI||3.14159…', () => Math.PI);
for (const f of ['SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN']) def(f + '|number|' + (f[0] === 'A' ? 'Inverse ' + f.slice(1).toLowerCase() + ', in radians' : f[0] + f.slice(1).toLowerCase() + ' of an angle in radians'), ([a]) => fin(Math[f.toLowerCase()](num(a))));
def('ATAN2|x, y|Angle of a point, in radians', ([x, y]) => Math.atan2(num(y), num(x)));
def('DEGREES|radians|Radians to degrees', ([a]) => num(a) * 180 / Math.PI); def('RADIANS|degrees|Degrees to radians', ([a]) => num(a) * Math.PI / 180);
def('RAND||Random number from 0 to 1', () => Math.random()); def('RANDBETWEEN|low, high|Random integer', ([a, b]) => { const l = Math.ceil(num(a)), h = Math.floor(num(b)); if (h < l) throw E.NUM; return l + Math.floor(Math.random() * (h - l + 1)); });
def('FACT|number|Factorial', ([a]) => { const n = Math.floor(num(a)); if (n < 0 || n > 170) throw E.NUM; let x = 1; for (let i = 2; i <= n; i++) x *= i; return x; });
const gcd = (a, b) => b ? gcd(b, a % b) : a;
def('GCD|number1, [number2…]|Greatest common divisor', a => nums(a).map(x => Math.abs(Math.trunc(x))).reduce(gcd, 0)); def('LCM|number1, [number2…]|Least common multiple', a => nums(a).map(x => Math.abs(Math.trunc(x))).reduce((x, y) => x && y ? x * y / gcd(x, y) : 0));
def('CONCAT|text1, [text2…]|Joins text', a => [...each(a)].map(x => str(x[0])).join('')); def('CONCATENATE|text1, [text2…]|Joins text', a => a.map(str).join(''));
def('TEXTJOIN|separator, skip_empty, text1, [text2…]|Joins text with a separator', ([d, s, ...a]) => { const o = []; for (const x of a) for (const v of asArr(x)) { const t = str(v); if (t !== '' || !bool(s)) o.push(t); } return o.join(str(d)); });
def('LEFT|text, [count]|First characters', ([a, n]) => str(a).slice(0, Math.max(0, opt(n, 1)))); def('RIGHT|text, [count]|Last characters', ([a, n]) => { const s = str(a), k = Math.max(0, Math.trunc(opt(n, 1))); return k ? s.slice(-k) : ''; });
def('MID|text, start, count|Characters from the middle', ([a, s, n]) => { const i = num(s) - 1; if (i < 0 || num(n) < 0) throw E.VAL; return str(a).substr(i, num(n)); });
def('LEN|text|Number of characters', ([a]) => str(a).length); def('TRIM|text|Removes extra spaces', ([a]) => str(a).trim().replace(/ +/g, ' '));
def('UPPER|text|Upper case', ([a]) => str(a).toUpperCase()); def('LOWER|text|Lower case', ([a]) => str(a).toLowerCase()); def('PROPER|text|Capitalises each word', ([a]) => str(a).toLowerCase().replace(/(^|[^\p{L}'])(\p{L})/gu, (_, x, y) => x + y.toUpperCase()));
def('SUBSTITUTE|text, find, replacement, [occurrence]|Replaces text', ([a, f, t, n]) => { const s = str(a), x = str(f), y = str(t); if (!x) return s; if (n === undefined) return s.split(x).join(y); let i = -1; for (let q = num(n); q > 0; q--) { i = s.indexOf(x, i + 1); if (i < 0) return s; } return s.slice(0, i) + y + s.slice(i + x.length); });
def('REPLACE|text, start, count, new_text|Replaces by position', ([a, s, n, t]) => { const x = str(a), i = num(s) - 1; if (i < 0) throw E.VAL; return x.slice(0, i) + str(t) + x.slice(i + num(n)); });
def('FIND|find, text, [start]|Position of text, case-sensitive', ([f, a, s]) => { const i = str(a).indexOf(str(f), opt(s, 1) - 1); if (i < 0) throw E.VAL; return i + 1; });
def('SEARCH|find, text, [start]|Position of text, any case, * and ? allowed', ([f, a, s]) => { const k = opt(s, 1) - 1, i = str(a).slice(k).search(new RegExp(wild(str(f)), 'i')); if (i < 0) throw E.VAL; return i + k + 1; });
def('TEXT|value, format|Formats a value, e.g. "0.00" or "yyyy-mm-dd"', ([a, f]) => { a = one(a); if (typeof a === 'boolean') return show(a); if (typeof a === 'string') { const p = parseInput(a).v; if (typeof p === 'number') a = p; } return fmtCode(a ?? 0, str(f)); });
def('VALUE|text|Turns text into a number', ([a]) => num(a)); def('REPT|text, times|Repeats text', ([a, n]) => { const t = str(a), k = Math.trunc(num(n)); if (k < 0 || t.length * k > 32767) throw E.VAL; return t.repeat(k); });
def('EXACT|text1, text2|Same text, including case', ([a, b]) => str(a) === str(b)); def('CHAR|code|Character for a code', ([a]) => { const n = num(a); if (n < 1 || n > 1114111) throw E.VAL; return String.fromCodePoint(n); }); def('CODE|text|Code of the first character', ([a]) => { const s = str(a); if (!s) throw E.VAL; return s.codePointAt(0); });
def('TODAY||Today’s date', () => Math.floor(nowSerial())); def('NOW||Current date and time', () => nowSerial());
def('DATE|year, month, day|Builds a date', ([y, m, d]) => serial(Math.trunc(num(y)), Math.trunc(num(m)) - 1, Math.trunc(num(d)))); def('TIME|hour, minute, second|Builds a time', ([h, m, s]) => (num(h) * 3600 + num(m) * 60 + num(s)) / 86400 % 1);
def('YEAR|date|Year', ([a]) => D(a).getUTCFullYear()); def('MONTH|date|Month, 1 to 12', ([a]) => D(a).getUTCMonth() + 1); def('DAY|date|Day of the month', ([a]) => D(a).getUTCDate());
def('HOUR|time|Hour', ([a]) => toDate(num(a)).getUTCHours()); def('MINUTE|time|Minute', ([a]) => toDate(num(a)).getUTCMinutes()); def('SECOND|time|Second', ([a]) => toDate(num(a)).getUTCSeconds());
def('WEEKDAY|date, [type]|Day of the week (type 2: Monday is 1)', ([a, t]) => { const d = D(a).getUTCDay(), k = opt(t, 1); return k === 1 ? d + 1 : k === 2 ? (d + 6) % 7 + 1 : (d + 6) % 7; });
def('WEEKNUM|date, [type]|Week of the year', ([a, t]) => { const n = Math.floor(num(a)), y = serial(D(a).getUTCFullYear(), 0, 1), off = (toDate(y).getUTCDay() + (opt(t, 1) === 2 ? 6 : 0)) % 7; return Math.floor((n - y + off) / 7) + 1; });
def('ISOWEEKNUM|date|ISO week of the year', ([a]) => { const n = Math.floor(num(a)), th = n + 3 - (D(a).getUTCDay() + 6) % 7; return Math.floor((th - serial(toDate(th).getUTCFullYear(), 0, 1)) / 7) + 1; });
def('EDATE|date, months|Moves a date by months', ([a, n]) => addMonths(a, Math.trunc(num(n)))); def('EOMONTH|date, months|Last day of a month', ([a, n]) => addMonths(a, Math.trunc(num(n)), 1));
def('DAYS|end, start|Days between two dates', ([a, b]) => Math.floor(num(a)) - Math.floor(num(b)));
def('DATEDIF|start, end, unit|Difference in "D", "M" or "Y"', ([a, b, u]) => { const x = D(a), y = D(b), t = str(u).toUpperCase(); if (y < x) throw E.NUM; if (t === 'D') return Math.floor(num(b)) - Math.floor(num(a)); let m = (y.getUTCFullYear() - x.getUTCFullYear()) * 12 + y.getUTCMonth() - x.getUTCMonth(); if (y.getUTCDate() < x.getUTCDate()) m--; if (t === 'M') return m; if (t === 'Y') return Math.floor(m / 12); if (t === 'YM') return m % 12; throw E.NUM; });
def('NETWORKDAYS|start, end, [holidays]|Working days between dates', ([a, b, h]) => { let x = Math.floor(num(a)), y = Math.floor(num(b)); const s = x > y ? -1 : 1, H = holidays(h); if (s < 0) [x, y] = [y, x]; if (y - x > 4e5) throw E.NUM; let n = 0; for (; x <= y; x++) if (isWork(x, H)) n++; return n * s; });
def('WORKDAY|start, days, [holidays]|Date after a number of working days', ([a, n, h]) => { let x = Math.floor(num(a)), k = Math.trunc(num(n)); const s = Math.sign(k), H = holidays(h); if (Math.abs(k) > 3e5) throw E.NUM; for (k = Math.abs(k); k > 0;) { x += s; if (isWork(x, H)) k--; } return x; });
def('DATEVALUE|text|Turns text into a date', ([a]) => { const p = parseInput(str(a)); if (typeof p.v !== 'number' || !isDateFmt(p.nf)) throw E.VAL; return Math.floor(p.v); });
def('VLOOKUP|value, table, column, [approximate]|Looks down the first column (use FALSE for an exact match)', ([v, t, c, a]) => { t = asArr(t); const j = Math.trunc(num(c)) - 1; if (j < 0) throw E.VAL; if (j >= t.w) throw E.REF; return t.get(lookup(v, t.h, i => t.get(i, 0), a === undefined || (a !== null && bool(a)) ? 1 : 0), j); });
def('HLOOKUP|value, table, row, [approximate]|Looks along the first row', ([v, t, r, a]) => { t = asArr(t); const j = Math.trunc(num(r)) - 1; if (j < 0) throw E.VAL; if (j >= t.h) throw E.REF; return t.get(j, lookup(v, t.w, i => t.get(0, i), a === undefined || (a !== null && bool(a)) ? 1 : 0)); });
def('XLOOKUP|value, lookup_range, return_range, [if_missing], [match_mode]|Finds a value and returns the matching one', (a, c) => { const L = asArr(a[1](c)), R = asArr(a[2](c)), col = L.w === 1, n = col ? L.h : L.w; if (n !== (col ? R.h : R.w)) throw E.VAL; const m = a[4] ? num(a[4](c)) : 0; let i; try { i = lookup(a[0](c), n, i => col ? L.get(i, 0) : L.get(0, i), m === 2 ? 0 : -m); } catch (e) { if (e !== E.NA || !a[3]) throw e; const d = a[3](c); if (d === null) throw e; return d; } return col ? R.get(i, 0) : R.get(0, i); }, 1);
def('MATCH|value, range, [type]|Position of a value (type 0: exact)', ([v, a, t]) => { a = asArr(a); const col = a.w === 1; if (!col && a.h !== 1) throw E.NA; return lookup(v, col ? a.h : a.w, i => col ? a.get(i, 0) : a.get(0, i), Math.sign(opt(t, 1))) + 1; });
def('INDEX|range, row, [column]|Value at a position', ([a, r, c]) => { a = asArr(a); let i = num(r), j = opt(c, a.h === 1 ? 0 : 1); if (c === undefined && a.h === 1 && a.w > 1) { j = i; i = 1; } if (!i && a.h === 1) i = 1; if (!j && a.w === 1) j = 1; if (i > a.h || j > a.w || i < 0 || j < 0) throw E.REF; if (!i) return new Arr(a.h, 1, x => a.get(x, j - 1)); if (!j) return new Arr(1, a.w, (_, y) => a.get(i - 1, y)); return a.get(i - 1, j - 1); });
def('ROW|[reference]|Row number', ([a], c) => a instanceof Rng ? a.r1 + 1 : c.r + 1); def('COLUMN|[reference]|Column number', ([a], c) => a instanceof Rng ? a.c1 + 1 : c.c + 1);
def('ROWS|range|Number of rows', ([a]) => asArr(a).h); def('COLUMNS|range|Number of columns', ([a]) => asArr(a).w);
const test = f => (a, c) => { let v; try { v = one(a[0](c)); } catch (e) { if (!(e instanceof XErr)) throw e; v = e; } return f(v); };
def('ISBLANK|value|Is the cell empty?', test(v => v === null), 1); def('ISNUMBER|value|Is it a number?', test(v => typeof v === 'number'), 1); def('ISTEXT|value|Is it text?', test(v => typeof v === 'string'), 1); def('ISLOGICAL|value|Is it TRUE or FALSE?', test(v => typeof v === 'boolean'), 1);
def('ISERROR|value|Is it an error?', test(v => v instanceof XErr), 1); def('ISNA|value|Is it #N/A?', test(v => v instanceof XErr && v.e === '#N/A'), 1);
def('ISEVEN|number|Is it even?', ([a]) => Math.trunc(num(a)) % 2 === 0); def('ISODD|number|Is it odd?', ([a]) => Math.trunc(num(a)) % 2 !== 0); def('NA||The error #N/A', () => { throw E.NA; });
def('PMT|rate, periods, present_value, [future_value], [type]|Loan payment per period', ([r, n, p, f, t]) => fin(pmt(num(r), num(n), num(p), opt(f, 0), opt(t, 0))));
def('IPMT|rate, period, periods, present_value|Interest part of a payment', ([r, k, n, p]) => { r = num(r); return fin(fvf(r, num(k) - 1, pmt(r, num(n), num(p)), num(p)) * r); });
def('PPMT|rate, period, periods, present_value|Principal part of a payment', ([r, k, n, p]) => { r = num(r); const m = pmt(r, num(n), num(p)); return fin(m - fvf(r, num(k) - 1, m, num(p)) * r); });
def('FV|rate, periods, payment, [present_value], [type]|Future value', ([r, n, p, v, t]) => fin(fvf(num(r), num(n), num(p), opt(v, 0), opt(t, 0))));
def('PV|rate, periods, payment, [future_value], [type]|Present value', ([r, n, p, f, t]) => { r = num(r); n = num(n); p = num(p); f = opt(f, 0); return fin(r === 0 ? -(f + p * n) : -(f + p * (1 + r * opt(t, 0)) * ((1 + r) ** n - 1) / r) / (1 + r) ** n); });
def('NPER|rate, payment, present_value, [future_value]|Number of periods', ([r, p, v, f]) => { r = num(r); p = num(p); v = num(v); f = opt(f, 0); return fin(r === 0 ? -(v + f) / p : Math.log((p - f * r) / (p + v * r)) / Math.log(1 + r)); });
def('RATE|periods, payment, present_value, [future_value]|Interest rate per period', ([n, p, v, f]) => { n = num(n); p = num(p); v = num(v); f = opt(f, 0); return solve(r => v * (1 + r) ** n + (Math.abs(r) < 1e-12 ? p * n : p * ((1 + r) ** n - 1) / r) + f, .05); });
def('NPV|rate, value1, [value2…]|Net present value', ([r, ...a]) => { r = num(r); return fin(sum(nums(a).map((x, i) => x / (1 + r) ** (i + 1)))); });
def('IRR|range, [guess]|Internal rate of return', ([a, g]) => { const n = nums([a]); if (!n.some(x => x > 0) || !n.some(x => x < 0)) throw E.NUM; return solve(r => n.reduce((s, x, i) => s + x / (1 + r) ** i, 0), opt(g, .1)); });
