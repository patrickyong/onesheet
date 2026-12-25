# Onesheet

A complete spreadsheet in a single HTML file. The app and your data travel together: no server, no install, no account, and it works offline.

Download [`onesheet.html`](onesheet.html) and open it in Chrome or Edge. Click **Save to this file** and pick that same file once; after that every change is written back into it as you type. Firefox and Safari cannot write to files, so there Ctrl+S downloads an updated copy.

## Features

- Over 100 functions, including `SUMIFS`, `XLOOKUP`, `SUMPRODUCT`, date and loan functions, with suggestions as you type
- Multiple sheets, undo, drag to fill, sort, filter, frozen rows and columns, find and replace
- Number formats, colors, borders, text sizes and wrapping
- Gantt chart beside any table of tasks: drag bars to change the dates in the cells, with dependencies, milestones and progress
- Import and export `.xlsx` and `.csv`; copy and paste with Excel and Google Sheets
- Unsaved changes are kept in the browser, and if the file changed elsewhere you choose which version to keep
- Light and dark themes, and a layout that works on phones

Not included yet: bar, line and pie charts, merged cells, conditional formatting, pivot tables, and functions that fill several cells (`FILTER`, `UNIQUE`).

## Gantt chart

Click a cell in a table with a task name, a start date, and an end date or number of days, then click **Gantt**. On a sheet without one, the same button offers a ready-made project plan.

- Drag a bar to move a task, or its edge to change its length. Drag on an empty row that has a task name to give it dates.
- A task with no end date is a milestone. End dates count as working on that day.
- **Depends on** holds task names or IDs, separated by commas. Tasks that would start too early move along when you drag; a red arrow marks one that still does.
- Dates worked out by a formula are never overwritten. Fill a task's cell with a color to color its bar.
- Exporting to `.xlsx` adds a sheet for each chart, such as “Project Gantt”. It is linked to the task table, so bars, progress and milestones follow when dates change in Excel. Dependency arrows are not drawn there. Importing the file back restores the chart.
- Printing from Onesheet prints the table only; to print a chart, print it from the exported file.

## For scripts and AI agents

The workbook is plain JSON in the `<script id="onesheet-doc">` block, one spreadsheet row per line. Edit that block and an open copy that is connected to the file reloads it. The comment at the top of the file documents the format. In the browser console, see `window.onesheet`.

## Development

Edit the files in `src/`, then rebuild with Python 3 (no packages needed):

```bash
python3 build.py
```

| File | What it holds |
|---|---|
| `src/engine.js` | Values, number formats, formula parser and functions |
| `src/model.js` | Workbook, undo, inserting and deleting, fill, sort |
| `src/xlsx.js` | `.xlsx` reading and writing |
| `src/app.js` | Grid drawing, editing, menus, clipboard |
| `src/gantt.js` | Gantt chart |
| `src/file.js` | Saving, conflicts, drafts, import and export |
| `src/doc.py` | The sample workbook |

The tests need Node.js and Playwright with Chromium:

```bash
npm install --no-save playwright && npx playwright install chromium
```

```bash
node tests/sheet.test.js && node tests/file.test.js && node tests/gantt.test.js
```

## Credits

Inspired by [offidia](https://github.com/cr545l/offidia), a note-taking app in one HTML file. Onesheet shares the idea, not the code.

## License

[MIT](LICENSE)
