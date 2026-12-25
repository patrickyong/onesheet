// Puts the workbook kept in this browser into the page, then starts the app.
(async () => {
  let { book } = await chrome.storage.local.get('book');
  if (!book) { book = JSON.stringify({ format: 'onesheet/workbook', id: crypto.randomUUID(), title: 'My sheet', sheets: [{ name: 'Sheet 1' }] }); await chrome.storage.local.set({ book, at: Date.now() }); }
  document.getElementById('onesheet-doc').textContent = book;
  document.body.append(Object.assign(document.createElement('script'), { src: 'app.js' }));
})();
