# Onesheet

**A spreadsheet that lives in a single HTML file, with a Gantt chart built in.**

Open the file in a browser and start typing. The app and your data travel together, so you can email it, keep it on a USB stick or put it in git. There is no server, install or account, and it works offline.

**[Try it in your browser](https://patrickyong.github.io/onesheet/)** · [Get your own copy](#get-started)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/gantt-dark.png">
  <img src="docs/gantt-light.png" alt="A project plan in Onesheet: a table of tasks on the left, and on the right a Gantt chart with one bar per row, dependency arrows and milestones">
</picture>

## Get started

The quickest way in Chrome or Edge is to open the [live demo](https://patrickyong.github.io/onesheet/) and click **Save a copy**. The demo runs entirely in your browser: nothing you type is sent anywhere.

Or download the file from here:

1. Open [`onesheet.html`](onesheet.html) on GitHub and click the **Download raw file** button (the arrow above the code).
2. Open the downloaded file in **Chrome** or **Edge**. It starts with a sample workbook.
3. Click **Save to this file** and pick that same file. From then on, changes are saved into it as you type.

For an empty workbook, choose **File › New blank workbook**.

**Firefox and Safari** cannot write to files on your computer. Everything else works there, and Ctrl+S (⌘S on a Mac) downloads an updated copy.

## Browser extension

Keep a sheet one shortcut away. The extension opens Onesheet in a side panel next to any page, in Chrome or Edge.

1. Download this repository (**Code › Download ZIP**) and unzip it somewhere you will keep it.
2. Go to `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `extension` folder.

Press **Alt+Shift+S** (Option+Shift+S on a Mac) or click the Onesheet button to open the panel, and again to close it. You can change the shortcut at `chrome://extensions/shortcuts`.

- The panel always opens the same workbook, and saves as you type. The File menu can also open it in a full tab; the two stay in sync.
- The workbook is kept in this browser only, separate from any Onesheet files you have. **Removing the extension deletes it**, so use **File › Download a copy** for backups.
- The extension cannot read the pages you visit, and sends nothing anywhere. See the [privacy policy](https://patrickyong.github.io/onesheet/privacy.html).

## What it does

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/formulas-dark.png">
  <img src="docs/formulas-light.png" alt="A budget in Onesheet with a formula being typed: the cells it uses are outlined and matching functions are suggested">
</picture>

- **Formulas:** 142 functions, including `SUMIFS`, `XLOOKUP`, `INDEX`, `NETWORKDAYS` and `PMT`. Suggestions appear as you type, and you can click cells to add them to a formula.
- **Editing:** multiple sheets, undo, drag to fill, sort, filter, frozen rows and columns, find and replace.
- **Formatting:** currencies, percentages, dates, colors, borders, text sizes and wrapping.
- **Excel and CSV:** import and export both, and copy and paste with Excel and Google Sheets.
- **Careful with your data:** unsaved changes are kept in your browser. If the file was changed somewhere else, you choose which version to keep.
- **Light and dark themes**, and a layout that fits phones.

## Gantt charts

Click a cell in a table that has task names, start dates, and either end dates or a number of days. Then click **Gantt** in the toolbar. On a sheet without such a table, the same button offers a ready-made project plan.

| To do this | Do this |
|---|---|
| Move a task | Drag its bar |
| Make it longer or shorter | Drag either end of the bar |
| Give dates to a task that has none | Drag across its empty row in the chart |
| Link tasks | Type task names in the "Depends on" column, separated by commas |
| Make a milestone | Leave the end date empty |
| Color a bar | Fill the task's cell with a color |

The bars are drawn from ordinary cells, so formulas, sorting and filtering work on them too. When a drag would make a dependent task start too early, that task moves as well. A date that comes from a formula is never overwritten.

**In Excel:** exporting to `.xlsx` adds a sheet for each chart, such as "Project Gantt". Its bars follow the dates when you change them in Excel, but dependency arrows are not included. Importing the file back into Onesheet restores the full chart.

## What it doesn't do yet

- Bar, line and pie charts
- Merged cells (split into single cells on import), conditional formatting and pivot tables
- Functions that fill several cells, such as `FILTER` and `UNIQUE`
- Two people editing at the same time
- Printing a Gantt chart directly; export to `.xlsx` and print it from there

## For scripts and AI agents

The workbook is JSON inside the HTML file, with one spreadsheet row per line:

```html
<script type="application/onesheet+json" id="onesheet-doc">
{"format":"onesheet/workbook", … "cells":{
"A1":"Item","B1":"Price",
"A2":"Lamp","B2":40,
"A3":"With tax","B3":"=B2*1.2"
} … }
</script>
```

Change that block with any tool. If the file is open and connected, the page loads the change within a couple of seconds. The comment at the top of `onesheet.html` describes every field.

In the browser console, `window.onesheet` does the same from JavaScript:

```js
onesheet.set('B2', '45')   // as if typed into the cell
onesheet.get('B3')         // 54
onesheet.doc()             // the whole workbook as JSON
```

## Development

Edit the files in `src/`, then rebuild `onesheet.html` and the extension. This needs only Python 3:

```bash
python3 build.py
```

To make the zip for the Chrome and Edge stores, run `python3 build.py --store`. The listing text and images are in `store/`.

| File | What it holds |
|---|---|
| `src/engine.js` | Formula parser, functions, dates and number formats |
| `src/model.js` | The workbook: undo, inserting and deleting, fill, sort |
| `src/app.js` | Drawing the grid, editing, menus, clipboard |
| `src/gantt.js` | Gantt charts |
| `src/xlsx.js` | Reading and writing `.xlsx` |
| `src/file.js` | Saving, version conflicts, import and export |
| `src/page.html`, `src/style.css` | Page and styles |
| `src/doc.py` | The sample workbook |
| `extension/` | The browser extension; `sheet.html`, `app.js` and `source.js` are built from `src/` |

The tests run in a real browser and need Node.js:

```bash
npm install --no-save playwright && npx playwright install chromium
```

```bash
node tests/sheet.test.js && node tests/file.test.js && node tests/gantt.test.js && node tests/web.test.js && node tests/extension.test.js
```

## Credits and license

Inspired by [offidia](https://github.com/cr545l/offidia), a note-taking app in a single HTML file. Onesheet shares the idea, not the code.

[MIT](LICENSE) © 2026 Patrick Yong
