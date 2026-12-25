#!/usr/bin/env python3
"""Joins src/ into onesheet.html, which is self-contained, and into extension/, where scripts must be separate files."""
import pathlib, runpy, io, contextlib, json, sys, zipfile
R = pathlib.Path(__file__).parent; s = lambda n: (R / 'src' / n).read_text()
o = io.StringIO()
with contextlib.redirect_stdout(o): runpy.run_path(str(R / 'src/doc.py'))
head = "'use strict';\n(() => {\n/* The page as it arrived, taken before anything changes it. Copies of the file are made from this. */\nconst DOCTEXT = document.getElementById('onesheet-doc').textContent;\nconst SOURCE = window.ONESHEET_SOURCE || '<!doctype html>\\n' + document.documentElement.outerHTML + '\\n';\n\n"
js = head + '\n'.join(s(f) for f in ('engine.js', 'model.js', 'xlsx.js', 'app.js', 'gantt.js', 'file.js')) + '\n})();'
assert '</script' not in js and '<!--' not in js
html = s('page.html'); page = html.replace('/*CSS*/', s('style.css').strip()).replace('/*DOC*/', '')
for k, v in (('/*CSS*/', s('style.css').strip()), ('/*DOC*/', '\n' + o.getvalue().strip() + '\n'), ('/*JS*/', js)):
    a, b = html.split(k, 1); html = a + v + b
(R / 'onesheet.html').write_text(html); print(len(html), 'bytes')
# The extension: the same page and app, plus the single-file version as a template for downloaded copies
E = R / 'extension'; a, b = page.split('<script id="onesheet-app">\n/*JS*/\n</script>')
(E / 'sheet.html').write_text(a + '<script src="source.js"></script>\n<script src="boot.js"></script>' + b)
(E / 'app.js').write_text(js + '\n'); (E / 'source.js').write_text('window.ONESHEET_SOURCE = ' + json.dumps(html) + ';\n')
# python3 build.py --store: a zip for the Chrome and Edge stores, which give the extension its ID, so the "key" for loading it by hand is left out
if '--store' in sys.argv:
    m = json.loads((E / 'manifest.json').read_text()); m.pop('key'); out = R / 'dist' / f"onesheet-{m['version']}-store.zip"; out.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
        for f in sorted(E.rglob('*')):
            if f.is_file(): z.writestr(f.relative_to(E).as_posix(), json.dumps(m, indent=2) if f.name == 'manifest.json' else f.read_bytes())
    print(out)
