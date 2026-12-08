const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { openPage, closeBrowser, dateKey, daysAgo } = require("./helpers");

after(closeBrowser);

const today = dateKey(new Date());
const yesterday = dateKey(daysAgo(1));
const now = new Date();
const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 10);
const lastMonth = dateKey(lastMonthDate);

// 1.0.18 ve öncesi biçiminde veri: schemaVersion yok, overtime yok, bazı çalışanlarda attendance yok.
function oldData() {
  return {
    company: "Eski Firma",
    sites: [{ id: "s1", name: "Şantiye A" }],
    teams: [{ id: "t1", name: "Ekip 1", siteId: "s1" }],
    workers: [
      { id: "w1", name: "Ali", teamId: "t1", dailyWage: 1000, status: "worked", attendance: { [yesterday]: "worked", [lastMonth]: "worked" } },
      { id: "w2", name: "Veli", teamId: "t1", dailyWage: 1200, status: "worked", attendance: { [yesterday]: "half", [today]: "absent" } },
      { id: "w3", name: "Ayşe", teamId: "t1", dailyWage: 900, status: "worked" }
    ],
    payments: [
      { id: "p1", workerId: "w1", amount: 500, type: "advance", date: lastMonthDate.toISOString() },
      { id: "p2", workerId: "w1", amount: 300, type: "wage", date: new Date().toISOString() }
    ]
  };
}

test("eski veri kayıpsız açılır ve yeni sürüme geçirilir", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("kurumsalPuantaj")));
  assert.equal(saved.schemaVersion, 2);
  assert.equal(saved.company, "Eski Firma");
  assert.equal(saved.workers.length, 3);
  assert.equal(saved.payments.length, 2);
  assert.deepEqual(saved.workers[0].attendance, oldData().workers[0].attendance);
  assert.deepEqual(saved.workers[2].attendance, {});
  assert.deepEqual(saved.workers[2].overtime, {});
  assert.deepEqual(errors, []);
  await context.close();
});

test("işaretlenmemiş gün Çalıştı sayılmaz", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  assert.equal(await page.textContent("#todayCount"), "0");
  await page.evaluate(() => openTeam("t1"));
  assert.equal(await page.textContent("#workedCount"), "0");
  assert.equal(await page.textContent("#absentCount"), "1");
  assert.equal(await page.locator(".unmarkedTag").count(), 2);
  assert.equal(await page.isVisible("#unmarkedBar"), true);
  assert.deepEqual(errors, []);
  await context.close();
});

test("Hepsini Çalıştı Yap yalnızca işaretlenmemişleri işaretler; tekrar dokunmak işareti kaldırır", async () => {
  const { page, context } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => openTeam("t1"));
  await page.click("#unmarkedBar button");
  const statuses = await page.evaluate(t => data.workers.map(w => w.attendance[t]), today);
  assert.deepEqual(statuses, ["worked", "absent", "worked"]);
  assert.equal(await page.textContent("#workedCount"), "2");
  await page.evaluate(() => setWorkerStatus("w1", "worked"));
  assert.equal(await page.evaluate(t => data.workers[0].attendance[t], today), undefined);
  await page.evaluate(() => setWorkerStatus("w1", "half"));
  assert.equal(await page.textContent("#workedCount"), "2", "yarım gün Çalıştı sayısına dahil");
  await context.close();
});

test("Önceki Günü Kopyala mevcut işaretlerin üzerine yazmaz", async () => {
  const { page, context } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => openTeam("t1"));
  await page.click(".dayTools button");
  const statuses = await page.evaluate(t => data.workers.map(w => w.attendance[t]), today);
  assert.deepEqual(statuses, ["worked", "absent", undefined]);
  await context.close();
});

test("çalışan düzenleme, fazla mesai, prim ve kesinti hak edişe doğru yansır", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => openTeam("t1"));
  await page.evaluate(() => setWorkerStatus("w1", "worked"));

  const ot = page.locator(".overtimeInput input").first();
  await ot.fill("2.5");
  await ot.dispatchEvent("change");

  await page.locator(".workerEdit").first().click();
  assert.equal(await page.textContent("#modalTitle"), "Çalışanı Düzenle");
  assert.equal(await page.inputValue("#modalName"), "Ali");
  await page.fill("#workerWage", "1100");
  await page.fill("#workerOvertimeRate", "200");
  await page.click("#modal .save");
  assert.equal(await page.evaluate(() => data.workers.length), 3, "düzenleme yeni çalışan eklememeli");

  for (const [type, amount, date] of [["bonus", "250", yesterday], ["deduction", "100", today]]) {
    await page.evaluate(() => openModal("payment"));
    await page.selectOption("#paymentWorker", "w1");
    await page.selectOption("#paymentType", type);
    await page.fill("#paymentAmount", amount);
    await page.fill("#paymentDate", date);
    await page.click("#modal .save");
  }

  const s = await page.evaluate(() => workerPeriodSummary(data.workers[0], "", ""));
  // 3 gün × 1100 + 2,5 sa × 200 + 250 − 100
  assert.equal(s.earned, 3950);
  assert.equal(s.paid, 800);
  assert.equal(s.remaining, 3150);

  await page.reload();
  const persisted = await page.evaluate(t => ({ ot: data.workers[0].overtime[t], rate: data.workers[0].overtimeRate, n: data.payments.length }), today);
  assert.deepEqual(persisted, { ot: 2.5, rate: 200, n: 4 });
  assert.deepEqual(errors, []);
  await context.close();
});

test("ücretsiz sürüm sınırı korunur, düzenleme sınıra takılmaz", async () => {
  const d = oldData();
  d.workers.push({ id: "w4", name: "Can", teamId: "t1", dailyWage: 1, attendance: {} });
  const { page, context } = await openPage("kurumsal.html", { kurumsalPuantaj: d });
  await page.evaluate(() => openModal("worker"));
  assert.equal(await page.evaluate(() => document.getElementById("proModal").classList.contains("show")), true);
  await page.evaluate(() => { closePro(); openModal("worker", "w1"); });
  assert.equal(await page.evaluate(() => document.getElementById("modal").classList.contains("show")), true);
  await context.close();
});

test("raporlar: bu ay, geçen ay ve tarih aralığı", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => { openReports(); showReport("monthly"); });
  let r = await page.evaluate(() => ({ days: reportCache.totals.days, paid: reportCache.totals.paid }));
  const thisMonthDays = (yesterday.slice(0, 7) === today.slice(0, 7)) ? 1.5 : 0;
  assert.equal(r.days, thisMonthDays);
  assert.equal(r.paid, 300);

  await page.evaluate(() => shiftReport(-1));
  r = await page.evaluate(() => ({ start: reportCache.startKey, paid: reportCache.totals.paid }));
  assert.equal(r.start, lastMonth.slice(0, 8) + "01");
  assert.equal(r.paid, 500);

  await page.evaluate(() => showReport("custom"));
  r = await page.evaluate(() => ({ s: reportCache.startKey, e: reportCache.endKey }));
  assert.equal(r.s, today.slice(0, 8) + "01");
  assert.equal(r.e, today);
  assert.deepEqual(errors, []);
  await context.close();
});

test("CSV dışa aktarma PRO ister; PRO iken toplam satırlı dosya üretir", async () => {
  const { page, context } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => { openReports(); showReport("monthly"); exportReportCSV(); });
  assert.equal(await page.evaluate(() => document.getElementById("proModal").classList.contains("show")), true);

  await page.evaluate(() => { closePro(); localStorage.setItem("kurumsalPuantajPro", "1"); });
  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => exportReportCSV())]);
  const csv = fs.readFileSync(await download.path(), "utf8");
  assert.match(csv, /"Hak ediş";"Ödenen";"Fark"/);
  assert.match(csv, /^"TOPLAM"/m);
  await context.close();
});

test("ödeme silme onay ister ve kaydı siler", async () => {
  const { page, context } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => deletePayment("p2"));
  assert.equal(await page.evaluate(() => data.payments.length), 2, "onaydan önce silinmemeli");
  await page.click("#appNoticeOk");
  assert.deepEqual(await page.evaluate(() => data.payments.map(p => p.id)), ["p1"]);
  await context.close();
});

test("yedek geri yükleme mevcut kayıtları korur", async () => {
  const { page, context } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => restoreMergedData({
    sites: [], teams: [], payments: [],
    workers: [{ id: "w1", name: "Değişmemeli", teamId: "t1", attendance: {} }, { id: "w9", name: "Yeni", teamId: "t1" }]
  }));
  const names = await page.evaluate(() => data.workers.map(w => w.name));
  assert.deepEqual(names, ["Ali", "Veli", "Ayşe", "Yeni"]);
  assert.deepEqual(await page.evaluate(() => data.workers[3].attendance), {});
  await context.close();
});
