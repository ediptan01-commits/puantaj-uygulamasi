/* Puantaj - bireysel ve kurumsal bölümlerin ortak yardımcıları.
   Resmi tatiller, ücret çarpanı, gerçek Excel (.xlsx) üretimi, dosya kaydetme, paylaşma ve hatırlatma köprüsü. */
(function () {
  "use strict";

  /* ---------------- Tarih ---------------- */

  function dateKey(d) {
    return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  }

  function parseKey(key) {
    const p = String(key).split("-").map(Number);
    return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
  }

  /* ---------------- Resmi tatiller (Türkiye) ----------------
     Sabit tarihli tatiller her yıl aynıdır. Dini bayramlar her yıl değişir; aşağıdaki tarihler
     Diyanet takvimine göredir (arife yarım günleri dahil değildir). Listede olmayan bir yıl ya da
     özel bir tatil için kullanıcı ayarlardan "ek tatil günü" girebilir. */

  const FIXED_HOLIDAYS = {
    "01-01": "Yılbaşı",
    "04-23": "Ulusal Egemenlik ve Çocuk Bayramı",
    "05-01": "Emek ve Dayanışma Günü",
    "05-19": "Atatürk'ü Anma, Gençlik ve Spor Bayramı",
    "07-15": "Demokrasi ve Milli Birlik Günü",
    "08-30": "Zafer Bayramı",
    "10-29": "Cumhuriyet Bayramı"
  };

  const RELIGIOUS_HOLIDAYS = {
    "2025-03-30": "Ramazan Bayramı", "2025-03-31": "Ramazan Bayramı", "2025-04-01": "Ramazan Bayramı",
    "2025-06-06": "Kurban Bayramı", "2025-06-07": "Kurban Bayramı", "2025-06-08": "Kurban Bayramı", "2025-06-09": "Kurban Bayramı",
    "2026-03-20": "Ramazan Bayramı", "2026-03-21": "Ramazan Bayramı", "2026-03-22": "Ramazan Bayramı",
    "2026-05-27": "Kurban Bayramı", "2026-05-28": "Kurban Bayramı", "2026-05-29": "Kurban Bayramı", "2026-05-30": "Kurban Bayramı",
    "2027-03-09": "Ramazan Bayramı", "2027-03-10": "Ramazan Bayramı", "2027-03-11": "Ramazan Bayramı",
    "2027-05-16": "Kurban Bayramı", "2027-05-17": "Kurban Bayramı", "2027-05-18": "Kurban Bayramı", "2027-05-19": "Kurban Bayramı"
  };

  /** "2026-01-02, 2026-02-14" gibi metni geçerli tarih listesine çevirir. */
  function parseExtraHolidays(text) {
    return String(text || "")
      .split(/[\s,;]+/)
      .map(s => s.trim())
      .filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseKey(s)));
  }

  /** Tatilse adını, değilse "" döndürür. extra: ek tatil günleri dizisi. */
  function holidayName(key, extra) {
    if (Array.isArray(extra) && extra.includes(key)) return "Ek tatil günü";
    return RELIGIOUS_HOLIDAYS[key] || FIXED_HOLIDAYS[String(key).slice(5)] || "";
  }

  function isSunday(key) {
    return parseKey(key).getDay() === 0;
  }

  /** Ücret kuralları: { sundayMultiplier, holidayMultiplier, extraHolidays[] }. Varsayılan çarpan 1'dir. */
  function normalizePayRules(rules) {
    const r = rules && typeof rules === "object" ? rules : {};
    const m = v => { const n = Number(v); return n >= 1 && n <= 10 ? n : 1; };
    return {
      sundayMultiplier: m(r.sundayMultiplier),
      holidayMultiplier: m(r.holidayMultiplier),
      extraHolidays: Array.isArray(r.extraHolidays) ? r.extraHolidays.filter(s => /^\d{4}-\d{2}-\d{2}$/.test(s)) : []
    };
  }

  /** O gün çalışmanın ücret çarpanı. Hem Pazar hem tatilse büyük olan uygulanır. */
  function dayMultiplier(key, rules) {
    const r = normalizePayRules(rules);
    let mult = 1;
    if (isSunday(key)) mult = Math.max(mult, r.sundayMultiplier);
    if (holidayName(key, r.extraHolidays)) mult = Math.max(mult, r.holidayMultiplier);
    return mult;
  }

  /* ---------------- Excel (.xlsx) ----------------
     Kütüphanesiz, sıkıştırmasız (STORE) ZIP içinde Office Open XML üretir. */

  const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();

  function crc32(bytes) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function zipStore(files) {
    const enc = new TextEncoder();
    const parts = [], central = [];
    let offset = 0;
    files.forEach(f => {
      const name = enc.encode(f.name);
      const data = typeof f.data === "string" ? enc.encode(f.data) : f.data;
      const crc = crc32(data);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(6, 0x0800, true);
      local.setUint16(8, 0, true); local.setUint16(10, 0, true); local.setUint16(12, 0x21, true);
      local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true);
      local.setUint16(26, name.length, true); local.setUint16(28, 0, true);
      parts.push(new Uint8Array(local.buffer), name, data);
      const cd = new DataView(new ArrayBuffer(46));
      cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true);
      cd.setUint16(10, 0, true); cd.setUint16(12, 0, true); cd.setUint16(14, 0x21, true);
      cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
      cd.setUint16(28, name.length, true); cd.setUint32(42, offset, true);
      central.push(new Uint8Array(cd.buffer), name);
      offset += 30 + name.length + data.length;
    });
    const cdSize = central.reduce((s, p) => s + p.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
    end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
    const all = [...parts, ...central, new Uint8Array(end.buffer)];
    const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
    let pos = 0;
    all.forEach(p => { out.set(p, pos); pos += p.length; });
    return out;
  }

  const xmlEsc = v => String(v).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;" }[c]))
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

  function colName(i) {
    let s = "";
    for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s;
    return s;
  }

  /* Hücre: düz değer ya da { v, s } (s: "bold" | "money" | "boldMoney" | "title" | "num" | "boldNum").
     sheet: { name, rows: [[hücre]], cols: [genişlik] } */
  const STYLE_IDS = { normal: 0, bold: 1, money: 2, boldMoney: 3, title: 4, num: 5, boldNum: 6 };

  function sheetXml(sheet) {
    const rows = sheet.rows.map((row, r) => {
      const cells = (row || []).map((cell, c) => {
        if (cell === null || cell === undefined || cell === "") return "";
        const obj = typeof cell === "object" ? cell : { v: cell };
        const ref = colName(c) + (r + 1);
        const s = STYLE_IDS[obj.s] || 0;
        const style = s ? ` s="${s}"` : "";
        if (typeof obj.v === "number" && isFinite(obj.v)) return `<c r="${ref}"${style}><v>${obj.v}</v></c>`;
        return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${xmlEsc(obj.v)}</t></is></c>`;
      }).join("");
      return `<row r="${r + 1}">${cells}</row>`;
    }).join("");
    const cols = (sheet.cols || []).length
      ? `<cols>${sheet.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rows}</sheetData></worksheet>`;
  }

  /** sheets: [{ name, rows, cols }] → .xlsx dosyasının baytları (Uint8Array). */
  function buildXlsx(sheets) {
    const safeName = (n, i) => (String(n || "Sayfa " + (i + 1)).replace(/[\\\/\?\*\[\]:]/g, " ").slice(0, 31)) || "Sayfa" + (i + 1);
    const files = [
      { name: "[Content_Types].xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>` },
      { name: "_rels/.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: "xl/workbook.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${xmlEsc(safeName(s.name, i))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>` },
      { name: "xl/_rels/workbook.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { name: "xl/styles.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00 &quot;TL&quot;"/><numFmt numFmtId="165" formatCode="#,##0.##"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE8EEF8"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="7"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` }
    ];
    sheets.forEach((s, i) => files.push({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s) }));
    return zipStore(files);
  }

  /* ---------------- Dosya kaydetme / paylaşma ---------------- */

  function bytesToBase64(bytes) {
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

  /** Android'de kaydetme ekranını açar; tarayıcıda indirir. true: tarayıcıda indirildi. */
  function saveBytes(fileName, mime, bytes) {
    if (window.PuantajNative && typeof window.PuantajNative.saveBase64 === "function") {
      window.PuantajNative.saveBase64(fileName, mime, bytesToBase64(bytes));
      return false;
    }
    const blob = new Blob([bytes], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  function saveXlsx(fileName, sheets) {
    return saveBytes(fileName, XLSX_MIME, buildXlsx(sheets));
  }

  /** WhatsApp vb. ile metin paylaşma. Sonuç: "native" | "share" | "clipboard" | "failed" (Promise). */
  async function shareText(text, title) {
    if (window.PuantajNative && typeof window.PuantajNative.shareText === "function") {
      window.PuantajNative.shareText(title || "Puantaj", text);
      return "native";
    }
    if (navigator.share) {
      try { await navigator.share({ title: title || "Puantaj", text }); return "share"; } catch (e) { if (e && e.name === "AbortError") return "cancelled"; }
    }
    try { await navigator.clipboard.writeText(text); return "clipboard"; } catch (e) { return "failed"; }
  }

  /* ---------------- Günlük hatırlatma ---------------- */

  const REMINDER_KEY = "puantaj_daily_reminder";

  function getReminder() {
    try {
      const r = JSON.parse(localStorage.getItem(REMINDER_KEY) || "{}");
      return { enabled: !!r.enabled, time: /^\d{2}:\d{2}$/.test(r.time) ? r.time : "18:00" };
    } catch (e) { return { enabled: false, time: "18:00" }; }
  }

  /** Ayarı kaydeder ve Android'de alarmı kurar/kaldırır. true: telefon bildirimi destekliyor. */
  function setReminder(enabled, time) {
    const r = { enabled: !!enabled, time: /^\d{2}:\d{2}$/.test(time) ? time : "18:00" };
    localStorage.setItem(REMINDER_KEY, JSON.stringify(r));
    const native = window.PuantajNative && typeof window.PuantajNative.setDailyReminder === "function";
    if (native) {
      const [h, m] = r.time.split(":").map(Number);
      window.PuantajNative.setDailyReminder(r.enabled, h, m);
    }
    return native;
  }

  /** Bugünün puantajı girildiğini Android'e bildirir; o gün hatırlatma gösterilmez.
   *  editedKey verilirse yalnızca bugünün kaydı değiştiyse sayılır. */
  function markEntryToday(editedKey) {
    if (editedKey && editedKey !== dateKey(new Date())) return;
    if (window.PuantajNative && typeof window.PuantajNative.markEntryDone === "function") {
      try { window.PuantajNative.markEntryDone(dateKey(new Date())); } catch (e) { /* yok say */ }
    }
  }

  /** Deneme bildirimi: izin ve kanal ayarını hemen kontrol etmeyi sağlar. */
  function testReminder() {
    if (window.PuantajNative && typeof window.PuantajNative.testReminder === "function") {
      window.PuantajNative.testReminder();
      return true;
    }
    return false;
  }

  /** Hatırlatmanın telefondaki durumunu okunur metin olarak döner (Android dışında boş). */
  function reminderStatusText() {
    if (!window.PuantajNative || typeof window.PuantajNative.reminderStatus !== "function") return "";
    let s;
    try { s = JSON.parse(window.PuantajNative.reminderStatus() || "{}"); } catch (e) { return ""; }
    const two = n => String(n).padStart(2, "0");
    const at = ms => { const d = new Date(ms); return `${two(d.getDate())}.${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`; };
    const lines = [];
    if (!s.enabled) lines.push("Hatırlatma telefonda kapalı.");
    else lines.push("Sıradaki hatırlatma: " + (s.nextAt ? at(s.nextAt) + (s.nextExact ? " (tam saat)" : " (telefon geciktirebilir)") : "kurulmadı"));
    lines.push("Tam saat izni: " + (s.exactAllowed ? "var" : "YOK") + " · Bildirim izni: " + (s.notificationsAllowed ? "var" : "YOK"));
    lines.push("Son çalışma: " + (s.lastFired ? at(s.lastFired) + " – " + (s.lastResult || "") : "henüz çalışmadı"));
    if (s.lastEntry && s.lastEntry === s.today) lines.push("Bugünün puantajı girildi; bugün hatırlatma gösterilmez.");
    return lines.join("\n");
  }

  /** Reklamların telefondaki durumu (Android dışında boş). AdMob hata kodu sorunun kaynağını gösterir. */
  function adStatusText() {
    if (!window.PuantajAds || typeof window.PuantajAds.adStatus !== "function") return "";
    let s;
    try { s = JSON.parse(window.PuantajAds.adStatus() || "{}"); } catch (e) { return ""; }
    if (!s.entitlementKnown) return "Reklam durumu: Google Play aboneliği kontrol ediliyor…";
    if (s.pro) return "Reklam durumu: PRO aktif, reklam gösterilmez.";
    const hint = t => {
      const m = /^hata (\d+)/.exec(t || "");
      if (!m) return t || "-";
      const code = m[1];
      const why = { "0": "AdMob iç hatası", "1": "geçersiz istek / reklam birimi", "2": "internet bağlantısı", "3": "reklam bulunamadı (AdMob hesabı veya uygulama onayı)" }[code];
      return "hata " + code + (why ? " – " + why : "");
    };
    const lines = ["Reklam izni: " + (s.canRequestAds ? "var" : "YOK (gizlilik onayı verilmedi)") + " · Başlatıldı: " + (s.initialized ? "evet" : "hayır")];
    lines.push("Alt banner: " + hint(s.banner));
    lines.push("Geçiş reklamı: " + hint(s.full));
    lines.push("Sıradaki geçiş reklamı: " + (s.cooldownSec > 0 ? Math.ceil(s.cooldownSec / 60) + " dk sonra, " : "") + "5 kayıttan sonra (şu an " + Math.min(s.actions || 0, 5) + "/5)");
    return lines.join("\n");
  }

  window.PuantajCommon = {
    dateKey, parseKey,
    holidayName, isSunday, parseExtraHolidays, normalizePayRules, dayMultiplier,
    buildXlsx, saveXlsx, saveBytes, bytesToBase64, XLSX_MIME,
    shareText,
    getReminder, setReminder, markEntryToday, testReminder, reminderStatusText, adStatusText
  };
})();
