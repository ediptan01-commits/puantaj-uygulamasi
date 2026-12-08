// Tüm sayfalar hatasız açılır ve satır içi onclick işleyicilerinin hepsi tanımlıdır.
const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const { openPage, closeBrowser } = require("./helpers");

after(closeBrowser);

for (const file of ["index.html", "bireysel.html", "kurumsal.html", "privacy.html"]) {
  test(`${file} hatasız açılır, onclick işleyicileri tanımlı`, async () => {
    const { page, context, errors } = await openPage(file);
    const missing = await page.evaluate(() => {
      const names = new Set();
      document.querySelectorAll("[onclick]").forEach(el => {
        const m = el.getAttribute("onclick").match(/^\s*([A-Za-z_$][\w$]*)\s*\(/);
        if (m && !["window", "history", "location", "if", "return", "event", "this", "document"].includes(m[1])) names.add(m[1]);
      });
      return [...names].filter(n => typeof window[n] !== "function");
    });
    assert.deepEqual(missing, []);
    assert.deepEqual(errors, []);
    await context.close();
  });
}
