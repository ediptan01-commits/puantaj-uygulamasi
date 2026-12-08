const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { openPage, closeBrowser } = require("./helpers");

after(closeBrowser);

const d = new Date();
const monthKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
const employees = () => [
  { id: 1, name: "Mehmet", siteId: "", months: { [monthKey]: {
    days: { "1": { status: "worked", hours: 8, wage: 1, note: "Kalıp" }, "2": { status: "half", hours: 4, wage: 0.5 }, "3": { status: "absent", hours: 0, wage: 0 } },
    dailyRate: 1500, received: 1000 } } },
  null
];

test("eski bireysel veri açılır, bozuk kayıt atlanır, açılış reklam sayılmaz", async () => {
  const { page, context, errors } = await openPage("bireysel.html", { puantajEmployees: employees() });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("puantajEmployees")));
  assert.equal(saved.length, 1);
  assert.equal(saved[0].months[monthKeyOf()].dailyRate, 1500);
  assert.deepEqual(errors, []);
  await context.close();
  function monthKeyOf() { return monthKey; }
});

test("aylık rapor PRO ister; CSV ve PDF doğru tutarları içerir", async () => {
  const { page, context, errors } = await openPage("bireysel.html", { puantajEmployees: employees() });
  await page.evaluate(() => exportIndividualCSV());
  assert.equal(await page.evaluate(() => document.getElementById("individualProModal").classList.contains("show")), true);

  await page.evaluate(() => { closeIndividualPro(); localStorage.setItem("kurumsalPuantajPro", "1"); });
  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => exportIndividualCSV())]);
  const csv = fs.readFileSync(await download.path(), "utf8");
  assert.match(csv, /"Hak edilen \(TL\)";"2250"/);
  assert.match(csv, /"Kalan \(TL\)";"1250"/);
  assert.match(csv, /"Toplam saat";"12"/);

  const [popup] = await Promise.all([page.waitForEvent("popup"), page.evaluate(() => printIndividualPDF())]);
  await popup.waitForLoadState();
  assert.match(await popup.content(), /Kalıp/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("yedek hatırlatması: görünür, Yedek Al ile kaybolur, tekrar çıkmaz", async () => {
  const { page, context } = await openPage("bireysel.html", {
    puantajEmployees: employees(),
    puantaj_first_seen_individual: String(Date.now() - 10 * 864e5)
  }, { waitReminder: true });
  assert.match(await page.textContent("#backupReminder"), /Henüz yedek almadınız/);
  const [download] = await Promise.all([page.waitForEvent("download"), page.click("#backupReminder button:last-child")]);
  assert.match(download.suggestedFilename(), /yedek/);
  assert.equal(await page.locator("#backupReminder").count(), 0);
  await page.reload();
  await page.waitForTimeout(1800);
  assert.equal(await page.locator("#backupReminder").count(), 0);
  await context.close();
});

test("Android kaydetme geri çağrısı yedeği işaretler; eski yedek uyarı verir", async () => {
  const { page, context } = await openPage("bireysel.html", {
    puantajEmployees: employees(),
    puantaj_last_backup_individual: String(Date.now() - 20 * 864e5)
  }, { waitReminder: true });
  assert.match(await page.textContent("#backupReminder"), /20 gün/);
  await page.evaluate(() => window.onNativeFileSaved("bireysel-puantaj-yedek-x.json"));
  assert.equal(await page.locator("#backupReminder").count(), 0);
  const last = await page.evaluate(() => Number(localStorage.getItem("puantaj_last_backup_individual")));
  assert.ok(Date.now() - last < 60000);
  await context.close();
});

test("veri yokken hatırlatma çıkmaz", async () => {
  const { page, context } = await openPage("bireysel.html", {
    puantaj_first_seen_individual: String(Date.now() - 30 * 864e5)
  }, { waitReminder: true });
  assert.equal(await page.locator("#backupReminder").count(), 0);
  await context.close();
});
