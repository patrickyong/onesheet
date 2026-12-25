# Store listing

Text and answers to paste into the Chrome Web Store and Microsoft Edge Add-ons forms.

## Files to upload

| Field | File |
|---|---|
| Package | `dist/onesheet-1.0.0-store.zip` (make it with `python3 build.py --store`) |
| Store icon, Chrome (128×128) | `extension/icons/128.png` |
| Store logo, Edge (300×300) | `store/logo-300.png` |
| Screenshots (1280×800) | `store/screenshot-1.png` to `store/screenshot-3.png`, in that order |
| Small promo tile (440×280) | `store/promo-440x280.png` |
| Marquee or large promo tile (1400×560) | `store/marquee-1400x560.png` |

## Listing

**Name:** Onesheet

**Summary** (Chrome takes this from the package):

> A spreadsheet in the side panel, one click or shortcut away on any page. Works offline and keeps your data in this browser.

**Category:** Tools

**Language:** English (United States)

**Description:**

```text
Onesheet puts a full spreadsheet in your browser's side panel. Press Alt+Shift+S (Option+Shift+S on a Mac) on any page, jot down numbers, and press it again to close it.

It opens the same workbook every time and saves as you type.

WHAT YOU CAN DO
• Use 142 functions, including SUMIFS, XLOOKUP and PMT, with suggestions as you type
• Plan projects with a Gantt chart: drag bars to change dates, link tasks and mark milestones
• Sort, filter, freeze rows, find and replace, and undo
• Format currencies, percentages, dates, colors and borders
• Import and export Excel (.xlsx) and CSV files
• Copy and paste with Excel and Google Sheets
• Open the workbook in a full tab when you need more room; the panel and the tab stay in sync

PRIVATE BY DESIGN
• No account and no server
• Works offline
• Cannot read the pages you visit
• No ads or tracking

GOOD TO KNOW
• Your workbook is kept in this browser only and does not sync to other computers. Removing the extension deletes it, so use File > Download a copy for backups. The copy is one HTML file that opens in any browser, without the extension.
• Not included: bar, line and pie charts, merged cells, pivot tables and working together with others.

Onesheet is open source under the MIT license: https://github.com/patrickyong/onesheet
```

**Website:** https://patrickyong.github.io/onesheet/

**Support:** https://github.com/patrickyong/onesheet/issues

## Privacy

**Privacy policy:** https://patrickyong.github.io/onesheet/privacy.html

**Single purpose:**

> Onesheet is a spreadsheet that opens in the browser's side panel or a tab, where the user can enter, calculate, save, import and export their own data.

**Why each permission is needed:**

| Permission | Reason |
|---|---|
| `sidePanel` | Shows the spreadsheet beside the current page when the user clicks the toolbar button or presses the shortcut. |
| `storage` | Saves the user's workbook on their own device so it is there the next time they open the panel. |
| `unlimitedStorage` | Lets users keep workbooks larger than the default storage limit, such as imported Excel or CSV files. |

**Host permissions:** none

**Remote code:** No. All code is in the package.

**Data use:** the extension sends no data off the device, and does not sell or share any. The workbook the user types is stored only on their device, as the privacy policy says. Read the form's own definitions before you certify the answers.

## Notes for the reviewer

```text
No account is needed. Click the Onesheet toolbar button, or press Alt+Shift+S, to open the side panel. Type 2 in A1 and =A1*2 in A2. Close and reopen the panel to see that it was saved. The logo at the top left opens the File menu, which has "Open in a full tab", import, export and "Download a copy".

source.js holds the single-file version of the app as a text string. It is only used as the template for "Download a copy" and is never run by the extension. The code is not minified, and is public at https://github.com/patrickyong/onesheet
```
