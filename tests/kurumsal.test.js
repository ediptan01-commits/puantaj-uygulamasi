const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const { openPage, closeBrowser, dateKey, daysAgo, readXlsx } = require("./helpers");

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
  assert.equal(saved.schemaVersion, 3);
  assert.deepEqual(saved.closedMonths, []);
  assert.equal(saved.payRules.sundayMultiplier, 1);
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

test("Excel dışa aktarma PRO ister; PRO iken gerçek .xlsx ve TOPLAM satırı üretir", async () => {
  const { page, context } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => { openReports(); showReport("monthly"); exportReportCSV(); });
  assert.equal(await page.evaluate(() => document.getElementById("proModal").classList.contains("show")), true);

  await page.evaluate(() => { closePro(); localStorage.setItem("kurumsalPuantajPro", "1"); });
  const [download] = await Promise.all([page.waitForEvent("download"), page.evaluate(() => exportReportCSV())]);
  assert.match(download.suggestedFilename(), /\.xlsx$/);
  const x = readXlsx(fs.readFileSync(await download.path()));
  assert.ok(x.files["[Content_Types].xml"] && x.files["xl/workbook.xml"] && x.files["xl/styles.xml"]);
  const rows = x.rows(1);
  const header = rows.find(r => r.includes("Hak ediş"));
  assert.ok(header && header.includes("Ödenen") && header.includes("Pazar/tatil farkı"));
  assert.ok(rows.some(r => r[0] === "TOPLAM"));
  assert.ok(rows.flat().includes("Ali"));
  await context.close();
});

test("Pazar / resmi tatil çarpanı yevmiyeye yansır", async () => {
  const d = oldData();
  d.schemaVersion = 3;
  d.payRules = { sundayMultiplier: 1, holidayMultiplier: 2, extraHolidays: [yesterday] };
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: d });
  const s = await page.evaluate(k => workerPeriodSummary(data.workers[0], k, k), yesterday);
  assert.equal(s.wageEarned, 2000);
  assert.equal(s.premiumEarned, 1000);
  assert.equal(await page.evaluate(k => PuantajCommon.holidayName(k, data.payRules.extraHolidays), yesterday), "Ek tatil günü");
  assert.equal(await page.evaluate(() => PuantajCommon.holidayName("2026-10-29")), "Cumhuriyet Bayramı");
  assert.equal(await page.evaluate(() => PuantajCommon.dayMultiplier("2026-12-06", { sundayMultiplier: 1.5 })), 1.5);
  assert.deepEqual(errors, []);
  await context.close();
});

test("kapatılan ayda puantaj ve ödeme değiştirilemez; yeniden açılınca değişir", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => { openReports(); showReport("monthly"); toggleMonthClosed(monthKeyOf(dateKeyOf(new Date()))); });
  await page.click("#appNoticeOk");
  assert.equal(await page.evaluate(() => data.closedMonths.length), 1);

  await page.evaluate(() => { closeReports(); openTeam("t1"); setWorkerStatus("w3", "worked"); });
  assert.equal(await page.evaluate(t => data.workers[2].attendance[t], today), undefined, "kapalı ayda işaret değişmemeli");
  assert.match(await page.textContent("#appNoticeTitle"), /Ay Kapalı/);
  await page.click("#appNoticeOk");
  await page.evaluate(() => deletePayment("p2"));
  assert.equal(await page.evaluate(() => data.payments.length), 2);
  await page.click("#appNoticeOk");

  await page.evaluate(() => toggleMonthClosed(monthKeyOf(dateKeyOf(new Date()))));
  await page.click("#appNoticeOk");
  await page.evaluate(() => setWorkerStatus("w3", "worked"));
  assert.equal(await page.evaluate(t => data.workers[2].attendance[t], today), "worked");
  assert.deepEqual(errors, []);
  await context.close();
});

test("hesap dökümü uygulamada paylaşma köprüsüne gider", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => { window.PuantajNative = { shareText: (title, text) => { window.__shared = { title, text }; } }; });
  await page.evaluate(() => shareWorkerStatement("w1", "all"));
  const shared = await page.evaluate(() => window.__shared);
  assert.equal(shared.title, "Ali - Hesap Dökümü");
  assert.match(shared.text, /\*Ali - Hesap Dökümü\*/);
  assert.match(shared.text, /Hak ediş/);
  assert.match(shared.text, /Kalan/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("hatırlatma: açılış ve ayar kaydı 'bugün girildi' sayılmaz, bugünün işareti sayılır", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  await page.evaluate(() => { window.__marked = []; window.PuantajNative = { markEntryDone: k => window.__marked.push(k) }; });
  await page.evaluate(() => saveData());
  assert.deepEqual(await page.evaluate(() => window.__marked), []);
  await page.evaluate(() => openTeam("t1"));
  await page.evaluate(() => setWorkerStatus("w3", "worked"));
  assert.deepEqual(await page.evaluate(() => window.__marked), [today]);
  assert.deepEqual(errors, []);
  await context.close();
});

test("hatırlatma durumu ayarlarda okunur biçimde görünür", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  const text = await page.evaluate(() => {
    window.PuantajNative = { reminderStatus: () => JSON.stringify({ enabled: true, nextAt: new Date(2026, 11, 10, 18, 5).getTime(), nextExact: true,
      exactAllowed: true, notificationsAllowed: false, lastFired: 0, lastResult: "", lastEntry: "", today: "2026-12-09" }) };
    openSettings();
    return document.getElementById("settingsReminderStatus").textContent;
  });
  assert.match(text, /Sıradaki hatırlatma: 10\.12 18:05 \(tam saat\)/);
  assert.match(text, /Bildirim izni: YOK/);
  assert.match(text, /henüz çalışmadı/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("reklam durumu ayarlarda AdMob hata koduyla görünür", async () => {
  const { page, context, errors } = await openPage("kurumsal.html", { kurumsalPuantaj: oldData() });
  const text = await page.evaluate(() => {
    window.PuantajAds = { completedPuantajAction() {}, adStatus: () => JSON.stringify({ entitlementKnown: true, pro: false, canRequestAds: true,
      initialized: true, banner: "yüklendi", full: "hata 3 (No fill.)", actions: 2, cooldownSec: 0 }) };
    openSettings();
    return document.getElementById("settingsAdStatus").textContent;
  });
  assert.match(text, /Alt banner: yüklendi/);
  assert.match(text, /Geçiş reklamı: hata 3 – reklam bulunamadı/);
  assert.match(text, /şu an 2\/5/);
  const proText = await page.evaluate(() => {
    window.PuantajAds.adStatus = () => JSON.stringify({ entitlementKnown: true, pro: true });
    openSettings();
    return document.getElementById("settingsAdStatus").textContent;
  });
  assert.match(proText, /PRO aktif/);
  assert.deepEqual(errors, []);
  await context.close();
});

test("sayfa açılışı geçiş reklamı sayacına bir kez sayılır", async () => {
  const init = () => { window.__adCalls = 0; window.PuantajAds = { completedPuantajAction() { window.__adCalls++; } }; };
  for (const file of ["kurumsal.html", "bireysel.html"]) {
    const { page, context, errors } = await openPage(file, { kurumsalPuantaj: oldData() }, { init });
    assert.equal(await page.evaluate(() => window.__adCalls), 1, file);
    assert.deepEqual(errors, []);
    await context.close();
  }
});

test("antetli PDF: logo, firma ve imza alanları", async () => {
  const logo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
  const { page, context } = await openPage("kurumsal.html", {
    kurumsalPuantaj: oldData(), kurumsalPuantajPro: "1",
    kurumsalPuantajSettings: { companyName: "Eski Firma", logo, preparedBy: "Muhasebe", approvedBy: "Şantiye Şefi" }
  });
  const html = await page.evaluate(() => { openReports(); showReport("monthly"); return buildReportHtml(buildReportRows(), false); });
  assert.ok(html.includes(logo));
  assert.match(html, /Eski Firma/);
  assert.match(html, /Hazırlayan/);
  assert.match(html, /Şantiye Şefi/);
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
