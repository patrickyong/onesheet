/* ---------- .xlsx in and out, without a library ---------- */
const COLORS = { // name: [light text, light fill, dark text, dark fill]
  gray: ['#6b6f76', '#eceef0', '#a4a8ae', '#33363a'], red: ['#c2372f', '#fbe3e0', '#f0877d', '#532a28'], orange: ['#b85a0c', '#fde8d3', '#e89b58', '#523319'], yellow: ['#8f6a00', '#fbf0c4', '#dcb94c', '#4a3d14'],
  green: ['#22774a', '#dcf1e2', '#72c493', '#1f412e'], blue: ['#1f69b3', '#dceafa', '#7db3ea', '#1c3a58'], purple: ['#7a4bb0', '#ebe2f7', '#b897e0', '#3c2e52'], pink: ['#b53a78', '#fae1ed', '#e58bb7', '#502a3e'],
};
const colorHex = (c, fill, dark) => COLORS[c] ? COLORS[c][(dark ? 2 : 0) + (fill ? 1 : 0)] : /^#[0-9a-f]{6}$/i.test(c || '') ? c : null;
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c; } return t; })();
const crc32 = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
async function pipe(b, S) { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(S)).arrayBuffer()); }
async function zip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), raw = enc.encode(text), data = await pipe(raw, new CompressionStream('deflate-raw')), h = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46)), crc = crc32(raw);
    h.setUint32(0, 0x04034b50, true); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true);
    [[h, 4], [c, 6]].forEach(([v, o]) => { v.setUint16(o, 20, true); v.setUint16(o + 2, 0x800, true); v.setUint16(o + 4, 8, true); v.setUint16(o + 8, 0x5a21, true); v.setUint32(o + 10, crc, true); v.setUint32(o + 14, data.length, true); v.setUint32(o + 18, raw.length, true); v.setUint16(o + 22, n.length, true); });
    c.setUint32(42, off, true); parts.push(h, n, data); cen.push(c, n); off += 30 + n.length + data.length;
  }
  const size = cen.reduce((a, x) => a + x.byteLength, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, e], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf); let e = buf.byteLength - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw Error('This is not a valid .xlsx file.');
  const out = {}, dec = new TextDecoder(); let p = v.getUint32(e + 16, true);
  for (let i = v.getUint16(e + 10, true); i > 0; i--) { const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), lo = v.getUint32(p + 42, true), name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const st = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), d = u8.subarray(st, st + cs); out[name.replace(/^\//, '')] = async () => dec.decode(m ? await pipe(d, new DecompressionStream('deflate-raw')) : d);
    p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true); }
  return out;
}
const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '');
const mixWhite = (h, k) => '#' + [1, 3, 5].map(i => Math.round(255 - (255 - parseInt(h.slice(i, i + 2), 16)) * k).toString(16).padStart(2, '0')).join('');
/* The Gantt chart as an Excel sheet: cells linked to the task table, with bars drawn by conditional formatting, so it follows date changes in Excel */
function ganttXml(S, src, H, NS, sid, dxf) {
  const G = S.gantt, R = gRead(S), T0 = [...R.values()]; if (!T0.length) return null;
  const last = Math.min(S.rows - 1, Math.max(...R.keys()) + 20), ref = (c, r) => `${src}!${addr(r, c)}`, lo = Math.min(...T0.map(t => t.s)), hi = Math.max(...T0.map(t => t.e)), day0 = lo - (toDate(lo).getUTCDay() + 6) % 7;
  const u = hi - day0 > 186 ? 7 : 1, grp = u === 1 ? 7 : 4, n = Math.min(728, Math.ceil(((hi - day0) / u + (u === 1 ? 28 : 8)) / grp) * grp), C0 = 6, F0 = 4, end = F0 + last - G.r - 1, green = '#157a5b';
  const st = { title: { b: true, fs: 20 }, note: { c: 'gray' }, head: { b: true, bg: 'green', bb: 1 }, headr: { b: true, bg: 'green', bb: 1, al: 'center' }, wk: { b: true, bg: 'green', al: 'left', nf: 'd mmm yyyy', fs: 11 }, d: { bg: 'green', bb: 1, al: 'center', nf: 'd', fs: 9 }, date: { nf: 'd mmm yyyy', al: 'left' }, pct: { nf: '0%', al: 'center' }, ms: { al: 'center', c: green, fs: 12 } }, colored = new Map();
  const cell = (r, c, f, v, s) => `<c r="${addr(r, c)}"${s ? ` s="${sid(s)}"` : ''}${typeof v === 'string' ? (f ? ' t="str"' : ' t="inlineStr"') : typeof v === 'boolean' ? ' t="b"' : ''}>${f ? `<f>${X(f)}</f>` : ''}${typeof v === 'string' && !f ? `<is><t>${X(v)}</t></is>` : `<v>${X(typeof v === 'boolean' ? +v : v)}</v>`}</c>`;
  const row = (r, cs, h) => `<row r="${r + 1}"${h ? ` ht="${h}" customHeight="1"` : ''}>${cs.join('')}</row>`, cols = [...Array(n).keys()], starts = `${src}!$${colName(G.start)}$${G.r + 2}:$${colName(G.start)}$${last + 1}`, merges = [];
  const wk = cols.map(i => { if (i % grp) return `<c r="${addr(2, C0 + i)}" s="${sid(st.wk)}"/>`; merges.push(boxA1({ r1: 2, r2: 2, c1: C0 + i, c2: C0 + i + grp - 1 })); return cell(2, C0 + i, addr(3, C0 + i), day0 + i * u, st.wk); });
  const head = ['Task', 'Start', 'End', 'Done', 'Depends on', 'Milestone'].map((h, c) => cell(3, c, '', h, c === 3 ? st.headr : st.head)), rows = [row(0, [cell(0, 0, '', S.name + ': Gantt chart', st.title)], 30), row(1, [cell(1, 0, '', 'Drawn from the ' + S.name + ' sheet. Change dates there and the bars follow.', st.note)]), row(2, [...head.map((_, c) => `<c r="${addr(2, c)}" s="${sid(st.head)}"/>`), ...wk]), row(3, [...head, ...cols.map(i => cell(3, C0 + i, i ? `${addr(3, C0 + i - 1)}+${u}` : `INT(MIN(${starts}))-WEEKDAY(MIN(${starts}),2)+1`, day0 + i * u, st.d))])];
  for (let r = G.r + 1; r <= last; r++) {
    const t = R.get(r), y = F0 + r - G.r - 1, N = y + 1, txt = c => c < 0 ? null : getVal(S, r, c), link = c => c < 0 ? null : [`IF(${ref(c, r)}="","",${ref(c, r)})`, (v => v === null || v instanceof XErr ? '' : v)(txt(c))], E1 = G.end >= 0 && `ISNUMBER(${ref(G.end, r)})`, D1 = G.days >= 0 && `N(${ref(G.days, r)})`;
    const days = D1 ? `IF(${D1}>0,B${N}+ROUNDUP(${D1},0)-1,B${N})` : `B${N}`, endF = `IF(B${N}="","",${E1 ? `IF(${E1},MAX(B${N},INT(${ref(G.end, r)})),${days})` : days})`, none = [E1 && `NOT(${E1})`, D1 && `${D1}<=0`].filter(Boolean), msF = `AND(B${N}<>"",${none.length ? `OR(AND(${none.join(',')})${D1 ? `,AND(ISNUMBER(${ref(G.days, r)}),${ref(G.days, r)}=0)` : ''})` : 'TRUE'})`, P = G.prog >= 0 && `N(${ref(G.prog, r)})`;
    const a = link(G.task), dep = link(G.dep), s = t && G.task >= 0 && styleOf(S, r, G.task), k = s && s.bg && (COLORS[s.bg] ? colorHex(s.bg, 0) : colorHex(s.bg, 1)); if (k) { if (!colored.has(k)) colored.set(k, { rows: [], ms: { ...st.ms, c: k } }); colored.get(k).rows.push(N); }
    rows.push(row(y, [...(a ? [cell(y, 0, ...a)] : []), cell(y, 1, `IF(ISNUMBER(${ref(G.start, r)}),INT(${ref(G.start, r)}),"")`, t ? t.s : '', st.date), cell(y, 2, endF, t ? t.e : '', st.date), cell(y, 3, P ? `IF(B${N}="","",MAX(0,MIN(1,IF(${P}>1,${P}/100,${P}))))` : `IF(B${N}="","",0)`, t ? t.p : '', st.pct), ...(dep ? [cell(y, 4, ...dep)] : []), cell(y, 5, msF, !!(t && t.ms)),
      ...cols.map(i => { const c = colName(C0 + i), d = day0 + i * u; return cell(y, C0 + i, `IF(AND($F${N},${c}$4<=$B${N},${c}$4+${u}>$B${N}),"\u25c6","")`, t && t.ms && d <= t.s && d + u > t.s ? '\u25c6' : '', k ? colored.get(k).ms : st.ms); })]));
  }
  const a = colName(C0), z = colName(C0 + n - 1), N = F0 + 1, box = `${a}${N}:${z}${end + 1}`, inBar = `$B${N}<>"",NOT($F${N}),${a}$4+${u - 1}>=$B${N},${a}$4<=$C${N}`; let pr = 1;
  const solid = h => dxf(`<dxf><fill><patternFill patternType="solid"><fgColor rgb="FF${h.slice(1).toUpperCase()}"/><bgColor rgb="FF${h.slice(1).toUpperCase()}"/></patternFill></fill></dxf>`), rule = (f, id, stop) => `<cfRule type="expression" dxfId="${id}" priority="${pr++}"${stop ? ' stopIfTrue="1"' : ''}><formula>${X(f)}</formula></cfRule>`, cf = (q, r) => `<conditionalFormatting sqref="${q}">${r.join('')}</conditionalFormatting>`;
  const now = rule(`AND(${a}$4<=TODAY(),${a}$4+${u}>TODAY())`, dxf('<dxf><border><left style="thin"><color rgb="FFC2372F"/></left></border></dxf>')), bars = (h, r) => [[h, `,${a}$4<$B${r}+($C${r}-$B${r}+1)*$D${r}`], [mixWhite(h, .4), '']].map(([c, more]) => rule(`AND(${inBar.replace(/(\$[BCF])\d+/g, '$1' + r)}${more})`, solid(c), true));
  const rules = cf(`${a}4:${z}${end + 1}`, [now]) + [...colored].flatMap(([h, o]) => o.rows.map(r => cf(`${a}${r}:${z}${r}`, bars(h, r)))).join('') + cf(box, [...bars(green, N), ...(u === 1 ? [rule(`WEEKDAY(${a}$4,2)>5`, solid('#f0f3f2'))] : [])]);
  const w = [150, 92, 92, 52, 170, 80].map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${((x - 5) / 7).toFixed(2)}" customWidth="1"${i === 5 || (i === 4 && G.dep < 0) ? ' hidden="1"' : ''}/>`).join('');
  return `${H}<worksheet ${NS}><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane xSplit="1" ySplit="4" topLeftCell="B5" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="18.75"/><cols>${w}<col min="${C0 + 1}" max="${C0 + n}" width="2.9" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData><mergeCells count="${merges.length}">${merges.map(m => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>${rules}<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>`;
}
const GKEYS = ['r', 'task', 'start', 'end', 'days', 'prog', 'dep', 'id'];
const NEWFN = /^(XLOOKUP|IFS|SWITCH|CONCAT|TEXTJOIN|MINIFS|MAXIFS|IFNA|DAYS|XOR|ISOWEEKNUM)$/;
async function toXlsx() {
  const H = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', RN = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006';
  const pool = first => { const a = [first]; return [a, x => { let i = a.indexOf(x); if (i < 0) i = a.push(x) - 1; return i; }]; };
  const [fonts, fo] = pool('<font><sz val="11"/><name val="Calibri"/></font>'), [fills, fi] = pool('<fill><patternFill patternType="none"/></fill>'), [bords, bo] = pool('<border><left/><right/><top/><bottom/><diagonal/></border>'), [xfs, xf] = pool('<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="center"/></xf>'), nfs = [];
  fi('<fill><patternFill patternType="gray125"/></fill>'); const memo = new Map();
  const sid = s => { if (!s) return 0; if (memo.has(s)) return memo.get(s); const rgb = h => 'FF' + h.slice(1).toUpperCase(), c = colorHex(s.c, 0), b = colorHex(s.bg, 1);
    const F = fo('<font>' + (s.b ? '<b/>' : '') + (s.i ? '<i/>' : '') + (s.s ? '<strike/>' : '') + (s.u ? '<u/>' : '') + `<sz val="${s.fs ? Math.round(s.fs * 11 / 13) : 11}"/>` + (c ? `<color rgb="${rgb(c)}"/>` : '') + '<name val="Calibri"/></font>');
    const I = b ? fi(`<fill><patternFill patternType="solid"><fgColor rgb="${rgb(b)}"/><bgColor indexed="64"/></patternFill></fill>`) : 0, e = (n, k) => s[k] ? `<${n} style="thin"><color rgb="FF8A8F96"/></${n}>` : `<${n}/>`, B = bo('<border>' + e('left', 'bl') + e('right', 'br') + e('top', 'bt') + e('bottom', 'bb') + '<diagonal/></border>');
    let N = 0; if (s.nf) { N = nfs.indexOf(s.nf); if (N < 0) N = nfs.push(s.nf) - 1; N += 164; }
    const id = xf(`<xf numFmtId="${N}" fontId="${F}" fillId="${I}" borderId="${B}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"${s.al ? ` horizontal="${s.al}"` : ''}${s.w ? ' wrapText="1"' : ''}/></xf>`); memo.set(s, id); return id; };
  const names = new Map(), seen = new Set(); for (const S of doc.sheets) { let n = S.name.slice(0, 31), i = 2; while (seen.has(n.toLowerCase())) { const t = ' ' + i++; n = S.name.slice(0, 31 - t.length) + t; } seen.add(n.toLowerCase()); names.set(S, n); }
  const xF = f => { f = rewrite(f, k => { const S = k.sheet != null && findSheet(k.sheet); if (!S || names.get(S) === S.name) return undefined; k.sheet = names.get(S); return k; }); return tokens(f.slice(1)).map(k => k.t === 'fn' && NEWFN.test(k.x) ? '_xlfn.' + k.x : k.x === ';' ? ',' : k.x).join(''); };
  const sheets = doc.sheets.map((S, n) => {
    const rows = new Map(); for (const k of new Set([...S.cells.keys(), ...S.styles.keys()])) { const r = kr(k); if (!rows.has(r)) rows.set(r, []); rows.get(r).push(kc(k)); } const hid = geo(S).hidden; for (const r of [...S.rowH.keys(), ...hid]) if (!rows.has(r)) rows.set(r, []);
    let x = `${H}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0"${n === doc.active ? ' tabSelected="1"' : ''}>`;
    if (S.fr || S.fc) x += `<pane${S.fc ? ` xSplit="${S.fc}"` : ''}${S.fr ? ` ySplit="${S.fr}"` : ''} topLeftCell="${addr(S.fr, S.fc)}" activePane="${S.fr && S.fc ? 'bottomRight' : S.fr ? 'bottomLeft' : 'topRight'}" state="frozen"/>`;
    x += '</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18.75"/>'; if (S.colW.size) x += '<cols>' + [...S.colW].sort((a, b) => a[0] - b[0]).map(([c, w]) => `<col min="${c + 1}" max="${c + 1}" width="${((w - 5) / 7).toFixed(2)}" customWidth="1"/>`).join('') + '</cols>';
    x += '<sheetData>'; for (const r of [...rows.keys()].sort((a, b) => a - b)) { x += `<row r="${r + 1}"${S.rowH.has(r) ? ` ht="${S.rowH.get(r) * .75}" customHeight="1"` : ''}${hid.has(r) ? ' hidden="1"' : ''}>`;
      for (const c of rows.get(r).sort((a, b) => a - b)) { const raw = S.cells.get(K(r, c)), s = sid(styleOf(S, r, c)), a = `<c r="${addr(r, c)}"${s ? ` s="${s}"` : ''}`; if (raw === undefined) { x += a + '/>'; continue; }
        const v = getVal(S, r, c), f = isF(raw) ? `<f>${X(xF(raw))}</f>` : '';
        x += v instanceof XErr ? `${a} t="e">${f}<v>${/ERROR|CYCLE/.test(v.e) ? '#VALUE!' : v.e}</v></c>` : typeof v === 'number' ? `${a}>${f}<v>${v}</v></c>` : typeof v === 'boolean' ? `${a} t="b">${f}<v>${+v}</v></c>` : f ? `${a} t="str">${f}<v>${X(v)}</v></c>` : `${a} t="inlineStr"><is><t xml:space="preserve">${X(v)}</t></is></c>`; } x += '</row>'; }
    x += '</sheetData>'; if (S.filter) x += `<autoFilter ref="${boxA1(S.filter)}"/>`; return x + '</worksheet>'; });
  // each Gantt chart becomes its own sheet after its table; a hidden name lets Onesheet turn it back into a chart on import
  const parts = [], defs = [], [dxfs, dxf] = pool(''); dxfs.length = 0; let tab = 0;
  doc.sheets.forEach((S, i) => { if (i === doc.active) tab = parts.length; const nm = names.get(S), G = S.gantt; parts.push([nm, sheets[i]]); if (!G) return; let gn = ''; const x = G.show && ganttXml(S, qSheet(nm), H, NS, sid, dxf);
    if (x) { let k = 1; do { const t = ' Gantt' + (k > 1 ? ' ' + k : ''); gn = nm.slice(0, 31 - t.length) + t; k++; } while (seen.has(gn.toLowerCase())); seen.add(gn.toLowerCase()); parts.push([gn, x]); }
    defs.push(`<definedName name="_onesheet_gantt_${defs.length + 1}" hidden="1">${X('"' + [[...GKEYS.map(k => G[k]), G.zoom, +G.show, +G.push, G.w].join(','), nm, gn].join('/').replace(/"/g, '""') + '"')}</definedName>`); });
  const wrap = (t, a) => `<${t} count="${a.length}">${a.join('')}</${t}>`;
  return zip([
    ['[Content_Types].xml', `${H}<Types xmlns="${PR}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${parts.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${H}<Relationships xmlns="${PR}/relationships"><Relationship Id="rId1" Type="${RN}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${H}<workbook ${NS} xmlns:r="${RN}"><bookViews><workbookView activeTab="${tab}"/></bookViews><sheets>${parts.map(([n], i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets>${defs.length ? '<definedNames>' + defs.join('') + '</definedNames>' : ''}<calcPr calcId="0" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${H}<Relationships xmlns="${PR}/relationships">${parts.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${RN}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${parts.length + 1}" Type="${RN}/styles" Target="styles.xml"/></Relationships>`],
    ...parts.map(([, x], i) => [`xl/worksheets/sheet${i + 1}.xml`, x]),
    ['xl/styles.xml', `${H}<styleSheet ${NS}>${nfs.length ? wrap('numFmts', nfs.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${X(f)}"/>`)) : ''}${wrap('fonts', fonts)}${wrap('fills', fills)}${wrap('borders', bords)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${wrap('cellXfs', xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>${dxfs.length ? wrap('dxfs', dxfs) : ''}</styleSheet>`],
  ]);
}
const BUILTIN = { 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'yyyy-mm-dd', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'yyyy-mm-dd h:mm', 37: '#,##0', 38: '#,##0', 39: '#,##0.00', 40: '#,##0.00', 45: 'mm:ss', 46: '[h]:mm:ss', 49: '@' };
async function fromXlsx(buf) {
  const Z = await unzip(buf), xml = async p => Z[p] ? new DOMParser().parseFromString(await Z[p](), 'application/xml') : null, all = (n, t) => n ? [...n.getElementsByTagNameNS('*', t)] : [], kid = (n, t) => n && [...n.children].find(x => x.localName === t), txt = n => all(n, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('');
  const wb = await xml('xl/workbook.xml'); if (!wb) throw Error('This .xlsx file has no workbook in it.');
  const rel = {}; for (const r of all(await xml('xl/_rels/workbook.xml.rels'), 'Relationship')) rel[r.getAttribute('Id')] = r.getAttribute('Target').replace(/^\/xl\/|^\//, '');
  const ss = all(await xml('xl/sharedStrings.xml'), 'si').map(txt), st = await xml('xl/styles.xml'), off = all(wb, 'workbookPr').some(n => /^(1|true)$/.test(n.getAttribute('date1904') || '')) ? 1462 : 0;
  const on = n => !!n && !/^(0|false|none)$/.test(n.getAttribute('val') || '1'), hex = n => { const v = n && n.getAttribute('rgb'); return v && v.length === 8 ? '#' + v.slice(2).toLowerCase() : undefined; };
  const cf = {}; for (const n of all(st, 'numFmt')) cf[n.getAttribute('numFmtId')] = n.getAttribute('formatCode');
  const kids = t => { const p = all(st, t)[0]; return p ? [...p.children] : []; }, fonts = kids('fonts').map(f => { const z = +(kid(f, 'sz')?.getAttribute('val') || 11); return { b: on(kid(f, 'b')), i: on(kid(f, 'i')), u: on(kid(f, 'u')), s: on(kid(f, 'strike')), c: hex(kid(f, 'color')), fs: z >= 14 ? Math.min(40, Math.round(z * 13 / 11)) : undefined }; });
  const fills = kids('fills').map(f => { const p = kid(f, 'patternFill'); return p && p.getAttribute('patternType') === 'solid' ? hex(kid(p, 'fgColor')) : undefined; }), bords = kids('borders').map(b => { const e = t => { const n = kid(b, t); return !!(n && n.getAttribute('style') && n.getAttribute('style') !== 'none'); }; return { bl: e('left'), br: e('right'), bt: e('top'), bb: e('bottom') }; });
  const xfs = kids('cellXfs').map(x => { const g = a => +(x.getAttribute(a) || 0), al = kid(x, 'alignment'), h = al && al.getAttribute('horizontal'), id = g('numFmtId'), nf = cf[id] || BUILTIN[id], f = { ...fonts[g('fontId')] }; if (f.c === '#000000') delete f.c; return { ...f, bg: fills[g('fillId')], ...bords[g('borderId')], nf: nf && !/^general$/i.test(nf) ? nf : undefined, al: /^(left|center|right)$/.test(h || '') ? h : undefined, w: !!(al && /^(1|true)$/.test(al.getAttribute('wrapText') || '')) }; });
  const out = [], charts = []; let merged = 0; for (const d of all(wb, 'definedName')) if (/^_onesheet_gantt_/.test(d.getAttribute('name') || '')) { const [c, s, g] = d.textContent.replace(/^"|"$/g, '').replace(/""/g, '"').split('/'); charts.push({ c: (c || '').split(','), s, g }); }
  for (const s of all(wb, 'sheet')) {
    if (charts.some(c => c.g && c.g === s.getAttribute('name'))) continue;
    const x = await xml('xl/' + rel[s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || s.getAttribute('r:id')]); if (!x || x.documentElement.localName !== 'worksheet') continue;
    const S = newSheet(s.getAttribute('name')), sh = {}, tmp = []; merged += all(x, 'mergeCell').length;
    for (const c of all(x, 'col')) { const w = Math.round(+c.getAttribute('width') * 7 + 5), a = +c.getAttribute('min') - 1, b = Math.min(+c.getAttribute('max'), a + 200); if (w > 5) for (let i = a; i < b; i++) S.colW.set(i, Math.max(20, w)); }
    for (const r of all(x, 'row')) if (/^(1|true)$/.test(r.getAttribute('customHeight') || '') && +r.getAttribute('ht') > 0) S.rowH.set(+r.getAttribute('r') - 1, Math.max(12, Math.round(r.getAttribute('ht') / .75)));
    for (const c of all(x, 'c')) { const p = parseA1(c.getAttribute('r') || ''); if (!p) continue; const { r1: r, c1: q } = p, t = c.getAttribute('t'), v = kid(c, 'v'), f = kid(c, 'f'), sty = xfs[+(c.getAttribute('s') || 0)]; let o;
      if (t === 's') o = ss[+v?.textContent]; else if (t === 'inlineStr') o = txt(c); else if (v) o = t === 'str' || t === 'e' || t === 'd' ? v.textContent : t === 'b' ? v.textContent === '1' : +v.textContent + (off && isDateFmt(sty?.nf) ? off : 0);
      if (typeof o === 'string' && /^['=]/.test(o)) o = "'" + o;
      if (f && f.getAttribute('t') !== 'dataTable') { let y = f.textContent; const si = f.getAttribute('si'); if (f.getAttribute('t') === 'shared') { if (y) sh[si] = { y, r, q }; else if (sh[si]) y = shiftF('=' + sh[si].y, r - sh[si].r, q - sh[si].q).slice(1); } if (y) o = '=' + y.replace(/_xlfn\.(_xlws\.)?/g, ''); }
      if (o !== undefined && o !== '' && !(typeof o === 'number' && isNaN(o))) S.cells.set(K(r, q), o); if (sty) tmp.push([r, q, sty]); S.rows = Math.max(S.rows, r + 1); S.cols = Math.max(S.cols, q + 1); }
    const keep = tx; tx = []; for (const [r, c, o] of tmp) setStyle(S, r, c, o, 1); tx = keep;
    const pane = all(x, 'pane')[0]; if (pane && /^frozen/.test(pane.getAttribute('state') || '')) { S.fr = pane.getAttribute('ySplit') | 0; S.fc = pane.getAttribute('xSplit') | 0; }
    const af = all(x, 'autoFilter')[0], fb = af && parseA1(af.getAttribute('ref') || ''); if (fb) S.filter = { ...fb, hide: {} }; out.push(S);
  }
  for (const { c, s } of charts) { const S = out.find(o => o.name === s), v = c.slice(0, 8).map(Number); if (!S || v.length < 8 || v.some(n => !Number.isInteger(n) || n < -1 || n >= MAXR) || v[0] < 0 || v[2] < 0) continue; S.gantt = { ...Object.fromEntries(GKEYS.map((k, i) => [k, v[i]])), zoom: PPD[c[8]] ? c[8] : 'week', show: c[9] !== '0', push: c[10] !== '0', w: +c[11] || .5 }; }
  if (!out.length) throw Error('No sheets were found in this file.'); return { sheets: out, merged };
}
