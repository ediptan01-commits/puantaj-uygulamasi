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
  if (options.init) await context.addInitScript(options.init);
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

/** Sıkıştırmasız (STORE) xlsx dosyasını açar: { files, rows(sayfaNo) } — rows hücre değerleri dizisi döner. */
function readXlsx(buf) {
  const files = {};
  let i = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const size = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26), extraLen = buf.readUInt16LE(i + 28);
    const name = buf.slice(i + 30, i + 30 + nameLen).toString("utf8");
    const start = i + 30 + nameLen + extraLen;
    if (method !== 0) throw new Error("beklenmeyen sıkıştırma: " + name);
    files[name] = buf.slice(start, start + size).toString("utf8");
    i = start + size;
  }
  const unesc = s => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  function rows(n = 1) {
    const xml = files[`xl/worksheets/sheet${n}.xml`] || "";
    return [...xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)].map(m =>
      [...m[1].matchAll(/<c r="([A-Z]+)\d+"[^>]*?(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
        const body = c[2] || "";
        const t = body.match(/<t[^>]*>([\s\S]*?)<\/t>/);
        if (t) return unesc(t[1]);
        const v = body.match(/<v>([\s\S]*?)<\/v>/);
        return v ? Number(v[1]) : "";
      }));
  }
  return { files, rows };
}

module.exports.readXlsx = readXlsx;
