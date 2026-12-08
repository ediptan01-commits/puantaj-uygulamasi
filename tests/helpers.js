// Ortak test yardımcıları: her test temiz bir tarayıcı bağlamında, verilen localStorage verisiyle başlar.
const { chromium } = require("playwright");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const url = file => "file://" + path.join(ROOT, file);

const dateKey = d =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d; };

let browser;
async function getBrowser() {
  if (!browser) browser = await chromium.launch();
  return browser;
}
async function closeBrowser() {
  if (browser) await browser.close();
  browser = null;
}

/** storage: { anahtar: değer (nesne ise JSON yapılır) }. Rehber pencereleri kapalı başlar. */
async function openPage(file, storage = {}, options = {}) {
  const b = await getBrowser();
  const context = await b.newContext({ acceptDownloads: true, viewport: { width: 420, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(url("index.html"));
  await page.evaluate(entries => {
    localStorage.clear();
    ["home", "individual", "corporate"].forEach(m => localStorage.setItem("puantaj_onboarding_v1_" + m, "1"));
    for (const [k, v] of entries) localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v));
  }, Object.entries(storage));
  await page.goto(url(file));
  if (options.waitReminder) await page.waitForTimeout(1800);
  return { page, context, errors };
}

module.exports = { ROOT, url, dateKey, daysAgo, openPage, closeBrowser };
