#!/usr/bin/env python3
"""Joins src/ into onesheet.html. The result is self-contained and needs no build to use."""
import pathlib, runpy, io, contextlib
R = pathlib.Path(__file__).parent; s = lambda n: (R / 'src' / n).read_text()
o = io.StringIO()
with contextlib.redirect_stdout(o): runpy.run_path(str(R / 'src/doc.py'))
head = "'use strict';\n(() => {\n/* The page as it arrived, taken before anything changes it. Copies of the file are made from this. */\nconst DOCTEXT = document.getElementById('onesheet-doc').textContent;\nconst SOURCE = '<!doctype html>\\n' + document.documentElement.outerHTML + '\\n';\n\n"
js = head + '\n'.join(s(f) for f in ('engine.js', 'model.js', 'xlsx.js', 'app.js', 'gantt.js', 'file.js')) + '\n})();'
assert '</script' not in js and '<!--' not in js
html = s('page.html')
for k, v in (('/*CSS*/', s('style.css').strip()), ('/*DOC*/', '\n' + o.getvalue().strip() + '\n'), ('/*JS*/', js)):
    a, b = html.split(k, 1); html = a + v + b
(R / 'onesheet.html').write_text(html); print(len(html), 'bytes')
