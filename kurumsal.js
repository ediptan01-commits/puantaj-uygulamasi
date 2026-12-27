/* VERİ */

let data = {

    company:"",

    sites:[],

    teams:[],

    workers:[],

    payments:[]

};

let modalType="";


const PRO_PRODUCT_ID = "puantaj_pro";
const FREE_RECORD_LIMIT = 3;

function checkCorporateFreeLimit(type){
    if(isProUnlocked() || !["site", "team", "worker"].includes(type)) return true;
    const key = {site:"sites",team:"teams",worker:"workers"}[type];
    if((data[key] || []).length < FREE_RECORD_LIMIT) return true;
    openPro();
    return false;
}

let reportCache = { type: "monthly", startKey: "", endKey: "", rows: [] };

function isProUnlocked(){
    return localStorage.getItem("kurumsalPuantajPro") === "1";
}

function openPro(){ requestProPrices();
    const modal = document.getElementById("proModal");
    if(!modal) return;
    updateProStatus();
    if(window.PlayBilling) window.PlayBilling.isPro();
    modal.classList.add("show");
}

function closePro(){
    const modal = document.getElementById("proModal");
    if(modal) modal.classList.remove("show");
}

function updateProStatus(){
    const el=document.getElementById("proStatus");
    const buy=document.querySelector(".proBuyBtn");
    if(!el) return;
    if(isProUnlocked()){
        el.textContent="✓ Pro aktif — tüm Pro özellikleri açık.";
        if(buy) buy.style.display="none";
    }else{
        el.textContent="Pro henüz aktif değil.";
        if(buy) buy.style.display="block";
    }
}

window.onProBillingError = function(code){ showAppNotice("Google Play satın alma işlemi tamamlanamadı. Ürünün Play Console ayarlarını ve test kullanıcısını kontrol edin. (" + code + ")", {title:"Pro Satın Alma", type:"error"}); };
function onProEntitlementChanged(active){
    localStorage.setItem("kurumsalPuantajPro", active ? "1" : "0");
    updateProStatus();
    if(active) closePro();
}

function buyPro(){
    if(isProUnlocked()){ updateProStatus(); return; }
    if(window.PlayBilling && typeof window.PlayBilling.buyPro === "function"){
        window.PlayBilling.buyPro(document.getElementById("proPlan").value);
    }else{
        showAppNotice("Satın alma ekranı yalnızca Google Play sürümünde kullanılabilir.", {title: "Pro Satın Alma", type: "error"});
    }
}

function restoreProPurchase(){
    if(window.PlayBilling && typeof window.PlayBilling.restorePurchases === "function"){
        window.PlayBilling.restorePurchases();
    }else{
        showAppNotice("Satın alma geri yükleme yalnızca Google Play sürümünde kullanılabilir.", {title: "Satın Alma", type: "error"});
    }
}

function requirePro(action){
    if(isProUnlocked()) return true;
    openPro();
    return false;
}

/* TARİH / HESAP YARDIMCILARI */

function dateKeyOf(date){
    return date.getFullYear() + "-" +
        String(date.getMonth() + 1).padStart(2,"0") + "-" +
        String(date.getDate()).padStart(2,"0");
}

function dateFromKey(key){
    const [y, m, d] = String(key).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1);
}

function paymentDateKey(payment){
    if(!payment || !payment.date) return "";
    const d = new Date(payment.date);
    return isNaN(d) ? "" : dateKeyOf(d);
}

const PAYMENT_TYPE_LABELS = {
    wage: "Maaş / Yevmiye",
    advance: "Avans",
    bonus: "Prim / Ek ödeme",
    deduction: "Kesinti"
};

// Prim ve kesinti hak edişi değiştirir; maaş ve avans ödemedir.
function isPaidPayment(payment){
    return !payment.type || payment.type === "wage" || payment.type === "advance";
}

function workerOvertimeRate(worker){
    const rate = Number(worker.overtimeRate);
    if(rate > 0) return rate;
    return (Number(worker.dailyWage) || 0) / 8 * 1.5;
}

/* Bir çalışanın verilen dönemdeki gün, mesai ve para özeti.
   startKey / endKey boşsa tüm kayıtlar hesaplanır. */
function workerPeriodSummary(worker, startKey, endKey){
    const inRange = key => key && (!startKey || key >= startKey) && (!endKey || key <= endKey);
    const all = !startKey && !endKey;
    const s = { worked:0, half:0, absent:0, leave:0, report:0, days:0, overtimeHours:0, premiumDays:0,
                wageEarned:0, premiumEarned:0, overtimeEarned:0, bonus:0, deduction:0, earned:0, paid:0, remaining:0 };
    const wage = Number(worker.dailyWage) || 0;
    const rules = data.payRules;
    Object.entries(worker.attendance || {}).forEach(([date, status]) => {
        if(!inRange(date)) return;
        const unit = status === "worked" ? 1 : status === "half" ? 0.5 : 0;
        if(unit){
            const mult = PuantajCommon.dayMultiplier(date, rules);
            s.wageEarned += unit * wage * mult;
            if(mult > 1){ s.premiumDays += unit; s.premiumEarned += unit * wage * (mult - 1); }
        }
        if(status === "worked"){ s.worked++; s.days += 1; }
        else if(status === "half"){ s.half++; s.days += 0.5; }
        else if(status === "absent") s.absent++;
        else if(status === "leave") s.leave++;
        else if(status === "report") s.report++;
    });

    Object.entries(worker.overtime || {}).forEach(([date, hours]) => {
        if(inRange(date)) s.overtimeHours += Number(hours) || 0;
    });

    (data.payments || []).forEach(payment => {
        if(payment.workerId !== worker.id) return;
        const key = paymentDateKey(payment);
        if(!all && !inRange(key)) return;
        const amount = Number(payment.amount) || 0;
        if(payment.type === "bonus") s.bonus += amount;
        else if(payment.type === "deduction") s.deduction += amount;
        else s.paid += amount;
    });

    s.overtimeEarned = s.overtimeHours * workerOvertimeRate(worker);
    s.earned = s.wageEarned + s.overtimeEarned + s.bonus - s.deduction;
    s.remaining = s.earned - s.paid;
    return s;
}

function formatNumberTR(value){
    return (Math.round((Number(value) || 0) * 100) / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}


/* RAPORLAR */

let reportState = { type: "monthly", anchor: new Date(), start: "", end: "" };

function getReportRange(){
    const a = new Date(reportState.anchor);
    let start = new Date(a), end = new Date(a);
    if(reportState.type === "weekly"){
        const day = a.getDay();
        start.setDate(a.getDate() + (day === 0 ? -6 : 1 - day));
        end = new Date(start); end.setDate(start.getDate() + 6);
    } else if(reportState.type === "monthly"){
        start = new Date(a.getFullYear(), a.getMonth(), 1);
        end = new Date(a.getFullYear(), a.getMonth() + 1, 0);
    } else if(reportState.type === "custom"){
        const today = dateKeyOf(new Date());
        let s = reportState.start || today, e = reportState.end || today;
        if(s > e) [s, e] = [e, s];
        return { startKey: s, endKey: e };
    }
    return { startKey: dateKeyOf(start), endKey: dateKeyOf(end) };
}

function getReportLabel(range){
    const fmt = key => dateFromKey(key).toLocaleDateString("tr-TR", { day:"numeric", month:"long", year:"numeric" });
    if(reportState.type === "monthly")
        return new Intl.DateTimeFormat("tr-TR", { month:"long", year:"numeric" }).format(dateFromKey(range.startKey));
    if(reportState.type === "daily") return fmt(range.startKey);
    return fmt(range.startKey) + " – " + fmt(range.endKey);
}

function buildReportRows(){
    const { startKey, endKey } = getReportRange();
    const rows = data.workers.map(worker => {
        const team = data.teams.find(t => t.id === worker.teamId);
        const site = team ? data.sites.find(s => s.id === team.siteId) : null;
        return {
            id: worker.id,
            name: worker.name || "-",
            role: worker.role || "",
            team: team ? team.name : "Ekip yok",
            site: site ? site.name : "Şantiye yok",
            dailyWage: Number(worker.dailyWage) || 0,
            ...workerPeriodSummary(worker, startKey, endKey)
        };
    });
    const totals = rows.reduce((t, r) => {
        ["worked","half","absent","leave","report","days","overtimeHours","premiumDays","wageEarned","premiumEarned","overtimeEarned","bonus","deduction","earned","paid","remaining"]
            .forEach(k => t[k] = (t[k] || 0) + r[k]);
        return t;
    }, {});
    reportCache = { type: reportState.type, startKey, endKey, rows, totals, label: getReportLabel({ startKey, endKey }) };
    return reportCache;
}

function showReport(type){
    reportState.type = type;
    reportState.anchor = new Date();
    if(type === "custom" && !reportState.start){
        const today = new Date();
        reportState.start = dateKeyOf(new Date(today.getFullYear(), today.getMonth(), 1));
        reportState.end = dateKeyOf(today);
    }
    renderReport();
}

function shiftReport(amount){
    const a = new Date(reportState.anchor);
    if(reportState.type === "daily") a.setDate(a.getDate() + amount);
    else if(reportState.type === "weekly") a.setDate(a.getDate() + amount * 7);
    else if(reportState.type === "monthly") a.setMonth(a.getMonth() + amount, 1);
    reportState.anchor = a;
    renderReport();
}

function setReportMonth(value){
    if(!/^\d{4}-\d{2}$/.test(value)) return;
    reportState.anchor = dateFromKey(value + "-01");
    renderReport();
}

function setReportDate(value){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
    reportState.anchor = dateFromKey(value);
    renderReport();
}

function setCustomRange(){
    const s = document.getElementById("reportStart");
    const e = document.getElementById("reportEnd");
    if(s && s.value) reportState.start = s.value;
    if(e && e.value) reportState.end = e.value;
    renderReport();
}

function renderReport(){
    const content = document.getElementById("reportContent");
    if(!content) return;
    document.querySelectorAll(".reportTabs button").forEach(btn =>
        btn.classList.toggle("active", btn.dataset.report === reportState.type));

    const r = buildReportRows();
    const t = r.totals;
    let picker;
    if(reportState.type === "custom"){
        picker = `<div class="reportPeriod reportCustom">
            <label>Başlangıç <input id="reportStart" type="date" value="${r.startKey}" onchange="setCustomRange()"></label>
            <label>Bitiş <input id="reportEnd" type="date" value="${r.endKey}" onchange="setCustomRange()"></label>
        </div>`;
    } else {
        const input = reportState.type === "monthly"
            ? `<input type="month" aria-label="Ay seç" value="${r.startKey.slice(0,7)}" onchange="setReportMonth(this.value)">`
            : `<input type="date" aria-label="Tarih seç" value="${dateKeyOf(new Date(reportState.anchor))}" onchange="setReportDate(this.value)">`;
        picker = `<div class="reportPeriod">
            <button type="button" onclick="shiftReport(-1)" aria-label="Önceki dönem">‹</button>
            <div><strong>${escapeHtml(r.label)}</strong>${input}</div>
            <button type="button" onclick="shiftReport(1)" aria-label="Sonraki dönem">›</button>
        </div>`;
    }

    let html = picker;
    if(reportState.type === "monthly"){
        const mk = r.startKey.slice(0, 7);
        const closed = (data.closedMonths || []).includes(mk);
        html += `<div class="monthCloseBar ${closed ? "closed" : ""}">
            <span>${closed ? "🔒 Bu ay kapatıldı; kayıtlar değiştirilemez." : "Ödemeler tamamlandıysa ayı kapatarak kayıtları sabitleyebilirsiniz."}</span>
            <button type="button" onclick="toggleMonthClosed('${mk}')">${closed ? "🔓 Ayı Yeniden Aç" : "🔒 Ayı Kapat"}</button>
        </div>`;
    }
    html += `
        <div class="reportTotals">
            <div><span>Çalışılan gün</span><strong>${formatNumberTR(t.days)}</strong></div>
            <div><span>Fazla mesai</span><strong>${formatNumberTR(t.overtimeHours)} sa</strong></div>
            <div><span>Hak ediş</span><strong>${moneyTL(t.earned)}</strong></div>
            <div><span>Ödenen</span><strong>${moneyTL(t.paid)}</strong></div>
            <div class="remainingTotal"><span>Dönem farkı</span><strong>${moneyTL(t.remaining)}</strong></div>
        </div>`;

    if(!r.rows.length){
        html += `<div class="empty"><div class="emptyIcon">📋</div>Henüz çalışan bulunmuyor.</div>`;
        content.innerHTML = html;
        return;
    }

    html += `<h3>Çalışan Raporu</h3><div class="reportTableWrap"><table class="reportTable">
        <thead><tr><th>Çalışan</th><th>Ekip</th><th>Gün</th><th>Mesai</th><th>Hak ediş</th><th>Ödenen</th><th>Fark</th><th></th></tr></thead><tbody>`;
    r.rows.forEach(x => {
        html += `<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.team)}</td><td>${formatNumberTR(x.days)}</td>
            <td>${formatNumberTR(x.overtimeHours)}</td><td>${moneyTL(x.earned)}</td><td>${moneyTL(x.paid)}</td><td>${moneyTL(x.remaining)}</td>
            <td><button type="button" class="shareBtn" onclick="shareWorkerStatement('${x.id}','report')" aria-label="${escapeHtml(x.name)} hesap dökümünü paylaş">📤</button></td></tr>`;
    });
    html += `</tbody></table></div>`;

    const group = key => {
        const map = new Map();
        r.rows.forEach(x => {
            const g = map.get(x[key]) || { days:0, earned:0, paid:0 };
            g.days += x.days; g.earned += x.earned; g.paid += x.paid;
            map.set(x[key], g);
        });
        return [...map.entries()];
    };
    [["team","Ekip Raporu","Ekip"],["site","Şantiye Raporu","Şantiye"]].forEach(([key, title, col]) => {
        html += `<h3>${title}</h3><div class="reportTableWrap"><table class="reportTable">
            <thead><tr><th>${col}</th><th>Gün</th><th>Hak ediş</th><th>Ödenen</th></tr></thead><tbody>`;
        group(key).forEach(([name, g]) => {
            html += `<tr><td>${escapeHtml(name)}</td><td>${formatNumberTR(g.days)}</td><td>${moneyTL(g.earned)}</td><td>${moneyTL(g.paid)}</td></tr>`;
        });
        html += `</tbody></table></div>`;
    });

    const pr = data.payRules || {};
    const premiumNote = (pr.sundayMultiplier > 1 || pr.holidayMultiplier > 1)
        ? ` Pazar günleri ${formatNumberTR(pr.sundayMultiplier)} kat, resmi tatiller ${formatNumberTR(pr.holidayMultiplier)} kat yevmiye ile hesaplanır.` : "";
    html += `<p class="reportHint">Hak ediş = gün × yevmiye + mesai saati × mesai ücreti + prim − kesinti.${premiumNote} Ödenen, bu dönem tarihli maaş ve avans ödemeleridir. 📤 ile çalışana hesap dökümü gönderebilirsiniz.</p>
        <div class="reportExportActions">
            <button type="button" onclick="exportReportCSV()">📊 Excel (.xlsx) Dışa Aktar</button>
            <button type="button" onclick="printReportPDF()">📄 PDF / Yazdır</button>
        </div>`;
    content.innerHTML = html;
}

function exportReportCSV(){
    if(!requirePro()) return;
    const r = buildReportRows();
    const prefs = getCompanyPrefs();
    const company = data.company || prefs.companyName || "Kurumsal Puantaj";
    const B = v => ({ v, s: "bold" }), M = v => ({ v: Math.round((Number(v) || 0) * 100) / 100, s: "money" }), N = v => ({ v: Number(v) || 0, s: "num" });
    const BM = v => ({ v: Math.round((Number(v) || 0) * 100) / 100, s: "boldMoney" }), BN = v => ({ v: Number(v) || 0, s: "boldNum" });
    const header = ["Çalışan","Görev","Ekip","Şantiye","Çalıştı","Yarım gün","Gelmedi","İzinli","Raporlu","Toplam gün","Pazar/tatil gün","Fazla mesai (saat)","Yevmiye","Yevmiye tutarı","Pazar/tatil farkı","Mesai tutarı","Prim","Kesinti","Hak ediş","Ödenen","Fark"].map(B);
    const rows = [
        [{ v: company, s: "title" }],
        [`Puantaj Raporu · ${r.label} (${r.startKey} – ${r.endKey})`],
        [prefs.address || "", "", "", prefs.phone || ""],
        [],
        header,
        ...r.rows.map(x => [x.name, x.role, x.team, x.site, N(x.worked), N(x.half), N(x.absent), N(x.leave), N(x.report), N(x.days), N(x.premiumDays), N(x.overtimeHours),
            M(x.dailyWage), M(x.wageEarned), M(x.premiumEarned), M(x.overtimeEarned), M(x.bonus), M(x.deduction), M(x.earned), M(x.paid), M(x.remaining)]),
        [B("TOPLAM"), B(""), B(""), B(""), BN(r.totals.worked), BN(r.totals.half), BN(r.totals.absent), BN(r.totals.leave), BN(r.totals.report), BN(r.totals.days), BN(r.totals.premiumDays), BN(r.totals.overtimeHours),
            B(""), BM(r.totals.wageEarned), BM(r.totals.premiumEarned), BM(r.totals.overtimeEarned), BM(r.totals.bonus), BM(r.totals.deduction), BM(r.totals.earned), BM(r.totals.paid), BM(r.totals.remaining)]
    ];
    if(prefs.preparedBy || prefs.approvedBy){
        rows.push([], [], ["Hazırlayan", "", "", "", "", "", "", "", "", "Onaylayan"], [prefs.preparedBy || "", "", "", "", "", "", "", "", "", prefs.approvedBy || ""]);
    }

    const team = new Map();
    r.rows.forEach(x => { const g = team.get(x.team) || { site: x.site, days: 0, earned: 0, paid: 0 }; g.days += x.days; g.earned += x.earned; g.paid += x.paid; team.set(x.team, g); });
    const teamRows = [[{ v: "Ekip Özeti", s: "title" }], [], ["Ekip","Şantiye","Gün","Hak ediş","Ödenen","Fark"].map(B),
        ...[...team.entries()].map(([name, g]) => [name, g.site, N(g.days), M(g.earned), M(g.paid), M(g.earned - g.paid)])];

    const fileName = `puantaj-${r.startKey}_${r.endKey}.xlsx`;
    const downloaded = PuantajCommon.saveXlsx(fileName, [
        { name: "Puantaj", rows, cols: [22,16,16,18,9,9,9,8,8,10,12,12,13,15,14,13,11,11,15,15,15] },
        { name: "Ekipler", rows: teamRows, cols: [22,20,10,15,15,15] }
    ]);
    if(downloaded) showAppNotice("Excel dosyası indirildi.", { title: "Rapor Hazır" });
}

function buildReportHtml(r, withButton){
    const prefs = getCompanyPrefs();
    const company = data.company || prefs.companyName || "Kurumsal Puantaj";
    const rows = r.rows.map(x => `<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.team)}</td><td>${escapeHtml(x.site)}</td>
        <td>${formatNumberTR(x.days)}</td><td>${x.absent}</td><td>${x.leave + x.report}</td><td>${formatNumberTR(x.overtimeHours)}</td>
        <td>${moneyTL(x.earned)}</td><td>${moneyTL(x.paid)}</td><td>${moneyTL(x.remaining)}</td></tr>`).join("");
    const t = r.totals;
    const logo = typeof prefs.logo === "string" && /^data:image\/(png|jpeg|webp);base64,/.test(prefs.logo)
        ? `<img class="logo" src="${prefs.logo}" alt="">` : "";
    const contact = [prefs.address, prefs.phone].filter(Boolean).map(escapeHtml).join(" · ");
    const signature = `<div class="sign">
            <div><span>Hazırlayan</span><b>${escapeHtml(prefs.preparedBy || "")}</b><i>İmza</i></div>
            <div><span>Onaylayan</span><b>${escapeHtml(prefs.approvedBy || "")}</b><i>İmza</i></div>
        </div>`;
    const today = new Date().toLocaleDateString("tr-TR");
    return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>Puantaj Raporu</title>
        <style>@page{size:A4 landscape;margin:14mm}body{font-family:Arial,sans-serif;padding:0 4px;color:#18202a;font-size:11px}
        .head{display:flex;align-items:center;gap:14px;padding-bottom:10px;border-bottom:3px solid #1769ed}
        .logo{max-height:58px;max-width:150px;object-fit:contain}.head h1{margin:0;font-size:20px}.head p{margin:3px 0 0;color:#555}
        .meta{display:flex;justify-content:space-between;margin:10px 0 4px;color:#333}
        table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #cfd6e0;padding:5px;text-align:left}th{background:#e8eef8}
        tbody tr:nth-child(even){background:#f8fafc}tfoot td{font-weight:bold;background:#e8eef8}
        .sign{display:flex;justify-content:space-between;gap:40px;margin-top:34px}.sign div{flex:1;max-width:260px;text-align:center}
        .sign span{display:block;font-weight:bold}.sign b{display:block;min-height:16px;margin:4px 0 30px;font-weight:normal}.sign i{display:block;border-top:1px solid #333;padding-top:4px;font-style:normal;color:#555}
        .foot{margin-top:18px;color:#888;font-size:9px}@media print{button{display:none}}</style></head><body>
        <div class="head">${logo}<div><h1>${escapeHtml(company)}</h1>${contact ? `<p>${contact}</p>` : ""}</div></div>
        <div class="meta"><b>Puantaj Raporu · ${escapeHtml(r.label)}</b><span>${r.startKey} – ${r.endKey} · Düzenlenme: ${today}</span></div>
        ${withButton ? '<button onclick="window.print()">PDF olarak kaydet / Yazdır</button>' : ""}
        <table><thead><tr><th>Çalışan</th><th>Ekip</th><th>Şantiye</th><th>Gün</th><th>Gelmedi</th><th>İzinli / Raporlu</th><th>Mesai (sa)</th><th>Hak ediş</th><th>Ödenen</th><th>Fark</th></tr></thead>
        <tbody>${rows}</tbody>
        <tfoot><tr><td colspan="3">TOPLAM</td><td>${formatNumberTR(t.days)}</td><td>${t.absent}</td><td>${t.leave + t.report}</td><td>${formatNumberTR(t.overtimeHours)}</td><td>${moneyTL(t.earned)}</td><td>${moneyTL(t.paid)}</td><td>${moneyTL(t.remaining)}</td></tr></tfoot>
        </table>${signature}<div class="foot">Puantaj uygulaması ile hazırlanmıştır.</div></body></html>`;
}

function printReportPDF(){
    if(!requirePro()) return;
    const r = buildReportRows();
    if(window.PuantajNative){ window.PuantajNative.printHtml(buildReportHtml(r, false)); return; }
    const w = window.open("", "_blank", "width=1100,height=800");
    if(!w){ showAppNotice("PDF / yazdırma penceresi tarayıcı tarafından engellendi. Açılır pencerelere izin verin.", {title: "PDF / Yazdırma", type: "error"}); return; }
    w.document.write(buildReportHtml(r, true));
    w.document.close(); w.focus(); setTimeout(() => w.print(), 250);
}

function escapeHtml(value){return String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch]));}


/* YÜKLE */

    function openReports(){
    document.getElementById("mainScreen").style.display = "none";
    document.getElementById("reportsScreen").style.display = "block";
}

function closeReports(){
    document.getElementById("reportsScreen").style.display = "none";
    document.getElementById("mainScreen").style.display = "block";
}


function loadData(){

    const saved =
        localStorage.getItem(
            "kurumsalPuantaj"
        );

    if(saved){

        try{

            data=JSON.parse(saved);

        }catch(e){

            data={
                company:"",
                sites:[],
                teams:[],
                workers:[],
                payments:[]
            };

        }

    }

    migrateData();

}


/* VERİ SÜRÜMÜ / GÜNCELLEME
   Eski sürümlerin kayıtları silinmez; yalnızca eksik alanlar tamamlanır. */

const DATA_SCHEMA_VERSION = 3;

function migrateData(){

    if(!data || typeof data !== "object" || Array.isArray(data))
        data = {};

    if(typeof data.company !== "string") data.company = "";

    ["sites","teams","workers","payments"].forEach(key => {
        if(!Array.isArray(data[key])) data[key] = [];
    });

    data.payRules = PuantajCommon.normalizePayRules(data.payRules);
    if(!Array.isArray(data.closedMonths)) data.closedMonths = [];
    data.closedMonths = data.closedMonths.filter(m => /^\d{4}-\d{2}$/.test(m));

    data.workers.forEach(worker => {
        if(!worker || typeof worker !== "object") return;
        if(!worker.attendance || typeof worker.attendance !== "object" || Array.isArray(worker.attendance))
            worker.attendance = {};
        if(!worker.overtime || typeof worker.overtime !== "object" || Array.isArray(worker.overtime))
            worker.overtime = {};
    });

    const oldVersion = Number(data.schemaVersion) || 1;

    if(oldVersion < DATA_SCHEMA_VERSION){
        data.schemaVersion = DATA_SCHEMA_VERSION;
        localStorage.setItem("kurumsalPuantaj", JSON.stringify(data));
    }

}


/* KAYDET */

function saveData(){

    localStorage.setItem(

        "kurumsalPuantaj",

        JSON.stringify(data)

    );
    if (window.PuantajAds) window.PuantajAds.completedPuantajAction();
}


/* ŞİRKET */

function saveCompany(){

    data.company =
        document
        .getElementById("companyInput")
        .value
        .trim();

    saveData();

    render();

}


/* MODAL */

let editingWorkerId = null;

function openModal(type, editId){
    editingWorkerId = type === "worker" && editId ? editId : null;
    if(!editingWorkerId && !checkCorporateFreeLimit(type)) return;
    modalType=type;

    document
    .getElementById("modal")
    .classList.add("show");

    const title =
        document
        .getElementById("modalTitle");

    const input =
        document
        .getElementById("modalName");

    const teamBox =
        document
        .getElementById("teamSelectBox");

    // Her modal açılışında önceki modalın alanlarını sıfırla.
    teamBox.style.display = "none";
    document.getElementById("teamSiteBox").style.display = "none";
    document.getElementById("paymentFields").style.display = "none";

    input.value="";
    document.getElementById("nameField").style.display = type === "payment" ? "none" : "block";
    if(type === "payment"){ document.getElementById("paymentAmount").value=""; document.getElementById("paymentNote").value=""; document.getElementById("paymentDate").value=dateKeyOf(new Date()); document.getElementById("paymentType").value="wage"; }


    if(type==="site"){

        title.textContent=
            "Yeni Şantiye";

        input.placeholder=
            "Örn: Nilüfer Konut Projesi";

    }


    if(type==="team"){

        title.textContent=
            "Yeni Ekip";

        input.placeholder=
            "Örn: Kalıpçı Ekibi";
        document.getElementById("teamSiteBox").style.display = "block";

const siteSelect = document.getElementById("teamSite");

siteSelect.innerHTML = '<option value="">Şantiye seçin</option>';

data.sites.forEach(site => {
    siteSelect.innerHTML +=
        `<option value="${site.id}">${escapeHtml(site.name)}</option>`;
});

    }


    if(type==="worker"){

    
    title.textContent =
        "Yeni Çalışan";

    input.placeholder =
        "Ad Soyad";

    teamBox.style.display =
        "block";

    document.getElementById(
        "workerRole"
    ).value = "";

    document.getElementById(
        "workerPhone"
    ).value = "";

    document.getElementById(
        "workerWage"
    ).value = "";
    document.getElementById("workerOvertimeRate").value = "";
    renderTeamSelect();
    if(currentTeamId && data.teams.some(t => t.id === currentTeamId))
        document.getElementById("workerTeam").value = currentTeamId;

    const editing = editingWorkerId && data.workers.find(w => w.id === editingWorkerId);
    if(editing){
        title.textContent = "Çalışanı Düzenle";
        input.value = editing.name || "";
        document.getElementById("workerRole").value = editing.role || "";
        document.getElementById("workerPhone").value = editing.phone || "";
        document.getElementById("workerWage").value = editing.dailyWage || "";
        document.getElementById("workerOvertimeRate").value = Number(editing.overtimeRate) > 0 ? editing.overtimeRate : "";
        if(editing.teamId) document.getElementById("workerTeam").value = editing.teamId;
    }

    }

    if(type==="payment"){

    title.textContent =
    "Yeni Ödeme";

    input.placeholder =
    "Ödeme tutarı";

    teamBox.style.display =
    "none";

        document.getElementById(
    "paymentFields"
).style.display = "block";

        renderPaymentWorkers();

    }


    input.focus();

}

    /* ÖDEME ÇALIŞANLARI */

function renderPaymentWorkers(){

    const select =
        document.getElementById("paymentWorker");

    if(!select) return;

    select.innerHTML = "";

    data.workers.forEach(worker => {

        const option =
            document.createElement("option");

        option.value = worker.id;

        option.textContent =
            worker.name;

        select.appendChild(option);

    });

}


/* EKİP SEÇ */

function renderTeamSelect(){

    const select =
        document
        .getElementById("workerTeam");

    if(data.teams.length===0){

        select.innerHTML=
            `<option>
                Önce ekip ekleyin
            </option>`;

        return;

    }


    select.innerHTML=
        data.teams.map(team=>`

            <option value="${team.id}">
                ${escapeHtml(team.name)}
            </option>

        `).join("");

}


/* KAYDET */

function saveModal(){
    if(!(modalType === "worker" && editingWorkerId) && !checkCorporateFreeLimit(modalType)) return;

    const name =
        document
        .getElementById("modalName")
        .value
        .trim();

    if(modalType==="payment"){

    const workerId =
        document.getElementById("paymentWorker").value;

    const type =
        document.getElementById("paymentType").value;

    const amount =
        Number(
            document.getElementById("paymentAmount").value
        );

    const note =
        document.getElementById("paymentNote").value.trim();
    const dateValue =
        document.getElementById("paymentDate").value;

    if(!workerId){
        showAppNotice("Lütfen önce ödeme yapılacak çalışanı seçin.", {title: "Ödeme Bilgisi Eksik", type: "error"});
        return;
    }

    const paymentKey = /^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? dateValue : dateKeyOf(new Date());
    if(!ensureMonthOpen(paymentKey)) return;
    if(!Number.isFinite(amount) || amount <= 0){
        showAppNotice("Lütfen 0'dan büyük geçerli bir ödeme tutarı girin.", {title: "Ödeme Bilgisi Eksik", type: "error"});
        return;
    }

    data.payments.push({

        id:
        "payment_" + Date.now(),

        workerId:
        workerId,

        type:
        type,

        amount:
        amount,

        note:
        note,

        date:
        (/^\d{4}-\d{2}-\d{2}$/.test(dateValue) ? new Date(dateFromKey(dateValue).setHours(12)) : new Date()).toISOString()

    });

    saveData();

    closeModal();

    render();

    return;
    }

    if(!name){
        showAppNotice("Lütfen ad alanını doldurun.", {title: modalType === "site" ? "Şantiye Adı Eksik" : modalType === "team" ? "Ekip Adı Eksik" : "Çalışan Adı Eksik", type: "error"});
        const nameInput = document.getElementById("modalName");
        if (nameInput) { nameInput.focus(); nameInput.classList.add("inputError"); setTimeout(() => nameInput.classList.remove("inputError"), 1400); }
        return;
    }


    if(modalType==="site"){

        data.sites.push({

            id:
            "site_"+Date.now(),

            name:name

        });

    }


    if(modalType==="team"){

       const selectedSiteId = document.getElementById("teamSite").value;

if (!selectedSiteId) {
    showAppNotice("Yeni ekip oluşturmak için önce bir şantiye seçin.", {title: "Şantiye Seçilmedi", type: "error"});
    document.getElementById("teamSite")?.focus();
    return;
}

data.teams.push({
    id: "team_" + Date.now(),
    name: name,
    siteId: selectedSiteId
});


    }


   
if(modalType==="worker"){

    const team =
        document
        .getElementById("workerTeam")
        .value;

    const role =
        document
        .getElementById("workerRole")
        .value
        .trim();

    const phone =
        document
        .getElementById("workerPhone")
        .value
        .trim();

    const wage =
        Number(
            document
            .getElementById("workerWage")
            .value
        ) || 0;


    if(!team || !data.teams.some(t => t.id === team)){
        showAppNotice("Önce bir ekip seçin.", {title: "Ekip Seçilmedi", type: "error"});
        return;
    }

    const overtimeRate =
        Math.max(0, Number(document.getElementById("workerOvertimeRate").value) || 0);

    const existing = editingWorkerId && data.workers.find(w => w.id === editingWorkerId);
    if(existing){
        Object.assign(existing, { name, role, phone, dailyWage: wage, overtimeRate, teamId: team });
        editingWorkerId = null;
        saveData();
        closeModal();
        render();
        if(currentTeamId) renderTeamDetail();
        return;
    }


    data.workers.push({

        id:
        "worker_"+Date.now(),

        name:name,

        role:role,

        phone:phone,

        dailyWage:wage,

        overtimeRate:overtimeRate,

        teamId:team,

        status:"worked",
        attendance:{}
    });
}
    saveData();
    closeModal();
    render();
    if(currentTeamId) renderTeamDetail();
}


/* KAPAT */

function closeModal(){

    document
    .getElementById("modal")
    .classList.remove("show");

}


/* RENDER */

let openStatPanel = null;

function toggleStatPanel(type) {
    openStatPanel = openStatPanel === type ? null : type;
    renderStatDetails();

    document.querySelectorAll(".stats .stat").forEach(button => {
        const isActive = button.classList.contains(
            type === "sites" ? "statSites" :
            type === "teams" ? "statTeams" :
            type === "workers" ? "statWorkers" : "statToday"
        );
        button.setAttribute(
            "aria-expanded",
            String(openStatPanel !== null && isActive && openStatPanel === type)
        );
    });
}

function deleteWorker(workerId) {
    const worker = data.workers.find(w => w.id === workerId);
    if (!worker) return;

    showDeleteConfirm(worker.name, function () {
        data.workers = data.workers.filter(w => w.id !== workerId);
        data.payments = data.payments.filter(p => p.workerId !== workerId);

        saveData();
        render();

        if (currentTeamId) {
            renderTeamDetail();
        }
    });
}

function renderStatDetails() {
    const panel = document.getElementById("statDetails");
    if (!panel) return;

    if (!openStatPanel) {
        panel.hidden = true;
        panel.innerHTML = "";
        return;
    }

    let heading = "";
    let workers = [];

    if (openStatPanel === "sites") {
        heading = "Şantiyeler";
        panel.innerHTML = "";
        const rows = data.sites.map(site => site.name);
        workers = [];

        // Şantiye listesi
        panel.hidden = false;
        const title = document.createElement("h3");
        title.textContent = heading;
        panel.appendChild(title);

        if (rows.length === 0) {
            panel.append("Henüz kayıt bulunmuyor.");
            return;
        }

        const list = document.createElement("ul");
        rows.forEach(name => {
            const item = document.createElement("li");
            item.textContent = name;
            list.appendChild(item);
        });
        panel.appendChild(list);
        return;
    }

    if (openStatPanel === "teams") {
        heading = "Ekipler";
        panel.innerHTML = "";
        const rows = data.teams.map(team => {
            const site = data.sites.find(item => item.id === team.siteId);
            return team.name + " — " + (site ? site.name : "Şantiye belirtilmedi");
        });

        panel.hidden = false;
        const title = document.createElement("h3");
        title.textContent = heading;
        panel.appendChild(title);

        if (rows.length === 0) {
            panel.append("Henüz kayıt bulunmuyor.");
            return;
        }

        const list = document.createElement("ul");
        rows.forEach(name => {
            const item = document.createElement("li");
            item.textContent = name;
            list.appendChild(item);
        });
        panel.appendChild(list);
        return;
    }

    if (openStatPanel === "workers") {
        heading = "Çalışanlar";
        workers = data.workers;
    } else if (openStatPanel === "today") {
        heading = "Bugün Çalışanlar";

        const today = new Date();
        const todayKey = today.getFullYear() + "-" +
            String(today.getMonth() + 1).padStart(2, "0") + "-" +
            String(today.getDate()).padStart(2, "0");

        workers = data.workers.filter(worker =>
            ["worked", "half"].includes(worker.attendance && worker.attendance[todayKey])
        );
    }

    panel.hidden = false;
    panel.innerHTML = "";

    const title = document.createElement("h3");
    title.textContent = heading;
    panel.appendChild(title);

    if (workers.length === 0) {
        const empty = document.createElement("p");
        empty.textContent = "Henüz kayıt bulunmuyor.";
        panel.appendChild(empty);
        return;
    }

    const list = document.createElement("ul");

    workers.forEach(worker => {
        const item = document.createElement("li");
        item.style.marginBottom = "12px";

        const name = document.createElement("span");
        name.textContent = worker.name;

        const team = data.teams.find(t => t.id === worker.teamId);
        if (openStatPanel === "workers") {
            name.textContent += " — " + (team ? team.name : "Ekip yok");
        }

        const button = document.createElement("button");
        button.type= "button"
        button.textContent = "🗑️ Sil";
        button.style.cssText = `
            margin-left: 12px;
            padding: 5px 10px;
            border: 0;
            border-radius: 7px;
            background: #d93025;
            color: white;
        `;
        button.onclick = () => deleteWorker(worker.id);

        item.append(name, button);
        list.appendChild(item);
    });

    panel.appendChild(list);
}

/* ÖDEME GEÇMİŞİ */

let paymentHistoryMode = "paid";

function moneyTL(value) {
    return (Number(value) || 0).toLocaleString("tr-TR", {
        style: "currency", currency: "TRY", maximumFractionDigits: 2
    });
}

function getWorkerPaymentSummary(worker) {
    const s = workerPeriodSummary(worker, "", "");
    return { earnedDays: s.days, overtimeHours: s.overtimeHours, earned: s.earned, paid: s.paid, remaining: s.remaining };
}

function showPaymentHistory(mode) {
    paymentHistoryMode = mode;
    renderPaymentHistory();
}

function renderPaymentHistory() {
    const content = document.getElementById("paymentHistoryContent");
    if (!content) return;

    const paidTab = document.getElementById("paidTab");
    const remainingTab = document.getElementById("remainingTab");
    if (paidTab) {
        paidTab.classList.toggle("active", paymentHistoryMode === "paid");
        paidTab.setAttribute("aria-selected", String(paymentHistoryMode === "paid"));
    }
    if (remainingTab) {
        remainingTab.classList.toggle("active", paymentHistoryMode === "remaining");
        remainingTab.setAttribute("aria-selected", String(paymentHistoryMode === "remaining"));
    }

    if (paymentHistoryMode === "paid") {
        const payments = [...(data.payments || [])].sort((a, b) =>
            new Date(b.date || 0) - new Date(a.date || 0)
        );
        const totalPaid = payments.filter(isPaidPayment).reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        let html = `<div class="paymentSummary"><span>Toplam yapılan ödeme</span><strong>${moneyTL(totalPaid)}</strong></div>`;
        if (!payments.length) {
            html += `<div class="empty"><div class="emptyIcon">💸</div>Henüz ödeme kaydı bulunmuyor.</div>`;
        } else {
            html += `<div class="paymentRows">`;
            payments.forEach(payment => {
                const worker = data.workers.find(w => w.id === payment.workerId);
                const date = payment.date ? new Date(payment.date).toLocaleDateString("tr-TR") : "Tarih yok";
                const type = PAYMENT_TYPE_LABELS[payment.type] || PAYMENT_TYPE_LABELS.wage;
                const sign = payment.type === "deduction" ? "−" : payment.type === "bonus" ? "+" : "";
                html += `<article class="paymentRow">
                    <div class="paymentRowMain">
                        <strong>${escapePaymentText(worker ? worker.name : "Silinmiş çalışan")}</strong>
                        <span>${type} · ${date}</span>
                        ${payment.note ? `<small>${escapePaymentText(payment.note)}</small>` : ""}
                    </div>
                    <b class="${payment.type === "deduction" ? "paymentMinus" : payment.type === "bonus" ? "paymentPlus" : ""}">${sign}${moneyTL(payment.amount)}</b>
                    <button type="button" class="paymentDelete" onclick="deletePayment('${payment.id}')" aria-label="Ödemeyi sil">🗑️</button>
                </article>`;
            });
            html += `</div>`;
        }
        content.innerHTML = html;
        return;
    }

    const summaries = data.workers.map(worker => ({
        worker, ...getWorkerPaymentSummary(worker)
    }));
    const totalEarned = summaries.reduce((sum, item) => sum + item.earned, 0);
    const totalPaid = summaries.reduce((sum, item) => sum + item.paid, 0);
    const totalRemaining = summaries.reduce((sum, item) => sum + item.remaining, 0);

    let html = `<div class="paymentTotals">
        <div><span>Hak edilen</span><strong>${moneyTL(totalEarned)}</strong></div>
        <div><span>Ödenen</span><strong>${moneyTL(totalPaid)}</strong></div>
        <div class="remainingTotal"><span>Kalan</span><strong>${moneyTL(totalRemaining)}</strong></div>
    </div>`;
    if (!summaries.length) {
        html += `<div class="empty"><div class="emptyIcon">👷</div>Önce çalışan ekleyin.</div>`;
    } else {
        html += `<div class="paymentRows">`;
        summaries.forEach(item => {
            html += `<article class="paymentRow remainingRow">
                <div class="paymentRowMain">
                    <strong>${escapePaymentText(item.worker.name)}</strong>
                    <span>${item.earnedDays.toLocaleString("tr-TR")} gün · Yevmiye ${moneyTL(item.worker.dailyWage)}</span>
                    <small>Hak edilen: ${moneyTL(item.earned)} · Ödenen: ${moneyTL(item.paid)}</small>
                </div>
                <b class="${item.remaining > 0 ? "debtAmount" : "settledAmount"}">${moneyTL(item.remaining)}</b>
                <button type="button" class="shareBtn" onclick="shareWorkerStatement('${item.worker.id}','all')" aria-label="${escapePaymentText(item.worker.name)} hesap dökümünü paylaş">📤</button>
            </article>`;
        });
        html += `</div>`;
    }
    content.innerHTML = html;
}

function escapePaymentText(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, char => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[char]));
}

function renderMonthlyOverview(){
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const prefix = `${year}-${String(month + 1).padStart(2, "0")}-`;
    let worked = 0, absent = 0, leave = 0;

    data.workers.forEach(worker => {
        Object.entries(worker.attendance || {}).forEach(([date, status]) => {
            if (!date.startsWith(prefix)) return;
            if (status === "worked" || status === "half") worked++;
            else if (status === "absent") absent++;
            else if (status === "leave" || status === "report") leave++;
        });
    });

    const set = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };
    set("monthlyWorked", worked);
    set("monthlyWorkers", data.workers.length);
    set("monthlyAbsent", absent);
    set("monthlyLeave", leave);
    set("monthlyOverviewCompany", data.company || "Kurumsal Puantaj");
}

function render(){

    renderMonthlyOverview();

    document
    .getElementById("siteCount")
    .textContent=
        data.sites.length;


    document
    .getElementById("teamCount")
    .textContent=
        data.teams.length;


    document
    .getElementById("workerCount")
    .textContent=
        data.workers.length;


    const today = new Date();
    const todayKey = today.getFullYear() + "-" +
        String(today.getMonth() + 1).padStart(2, "0") + "-" +
        String(today.getDate()).padStart(2, "0");
    const todayWorkers = data.workers.filter(worker =>
        ["worked", "half"].includes(worker.attendance && worker.attendance[todayKey])
    );
    document.getElementById("todayCount").textContent = todayWorkers.length;

    renderStatDetails();
    renderSites();

    renderTeams();
    renderPaymentHistory();

}


/* ŞANTİYELER */

let selectedSiteId = null;

 
function renderSites() {
    const box = document.getElementById("sites");

    if (data.sites.length === 0) {
        box.innerHTML = `
            <div class="empty">
                <div class="emptyIcon">🏗️</div>
                Henüz şantiye eklenmedi.
            </div>
        `;
        return;
    }

    box.innerHTML = data.sites.map(site => {
        const teams = data.teams.filter(
            t => t.siteId === site.id
        );

        const isOpen = selectedSiteId === site.id;

        return `
            <div class="site">
                <div class="siteName"
                     onclick="toggleSite('${site.id}')">
                    ${escapeHtml(site.name)}
                </div>

                <div class="siteInfo">
                    <div class="badge">
                        ${teams.length} ekip
                    </div>

                    <button
                        class="deleteBtn"
                        onclick="event.stopPropagation(); deleteSite('${site.id}')">
                        🗑️ Sil
                    </button>
                </div>

                ${isOpen ? `
                    <div class="siteDetails">
                        <h3>Şantiye Detayları</h3>
                        <h4>Ekipler</h4>
                        ${teams.length
                            ? teams.map(team => `
                                <div class="teamRow">
                                    ${escapeHtml(team.name)}
                                </div>
                            `).join("")
                            : "<p>Henüz ekip yok.</p>"
                        }
                    </div>
                ` : ""}
            </div>
        `;
    }).join("");
}

function renderTeams() {
    const box = document.getElementById("teams");
    if (!box) return;

    if (data.teams.length === 0) {
        box.innerHTML = `
            <div class="empty" style="grid-column:1/3;">
                <div class="emptyIcon">👷</div>
                Henüz ekip eklenmedi.
            </div>
        `;
        return;
    }

    box.innerHTML = data.teams.map(team => {
        const workerCount = data.workers.filter(
            worker => worker.teamId === team.id
        ).length;

        const site = data.sites.find(
            item => item.id === team.siteId
        );

        return `
            <div class="team"
                 onclick="openTeam('${team.id}')">
                <div class="teamIcon">👷</div>
                <div class="teamName">${escapeHtml(team.name)}</div>
                <div class="teamCount">${workerCount} çalışan</div>
                <div>${site ? site.name : "Şantiye belirtilmedi"}</div>
                <button onclick="event.stopPropagation(); deleteTeam('${team.id}')">
    🗑️ Sil
</button>
            </div>
        `;
    }).join("");
}

function deleteTeam(teamId) {
    const team = data.teams.find(t => t.id === teamId);
    if (!team) return;

    showDeleteConfirm(team.name, function () {
        data.teams = data.teams.filter(t => t.id !== teamId);

        saveData();
        renderTeams();
        renderTeamSelect();
        renderStats();
    });
}

function deleteSite(siteId) {
    const site = data.sites.find(s => s.id === siteId);
    if (!site) return;

    showDeleteConfirm(site.name, function () {
        data.sites = data.sites.filter(s => s.id !== siteId);
        data.teams = data.teams.filter(t => t.siteId !== siteId);

        if (selectedSiteId === siteId) {
            selectedSiteId = null;
        }

        saveData();
        renderSites();
        renderTeams();
    });
}

function showDeleteConfirm(siteName, onConfirm) {
    const overlay = document.createElement("div");

    overlay.style.cssText = `
        position: fixed;
        inset: 0;
        background: rgba(0, 0, 0, 0.65);
        display: flex;
        align-items: center;
        justify-content: center;
        z-index: 99999;
        padding: 20px;
    `;

    const modal = document.createElement("div");

    modal.style.cssText = `
        background: #fff;
        color: #222;
        padding: 24px;
        border-radius: 16px;
        width: 100%;
        max-width: 360px;
        text-align: center;
        font-family: Arial, sans-serif;
    `;

    const title = document.createElement("h3");
    title.textContent = "Kurumsal Puantaj";
    const message = document.createElement("p");
    message.textContent = `"${siteName}" kaydını silmek istediğine emin misin?`;

    const buttons = document.createElement("div");
    buttons.style.cssText = `
        display: flex;
        gap: 10px;
        margin-top: 20px;
    `;

    const cancel = document.createElement("button");
    cancel.textContent = "Vazgeç";

    const confirm = document.createElement("button");
    confirm.textContent = "Sil";

    cancel.style.cssText = `
        flex: 1;
        padding: 12px;
        border: none;
        border-radius: 8px;
        background: #ddd;
        color: #222;
    `;

    confirm.style.cssText = `
        flex: 1;
        padding: 12px;
        border: none;
        border-radius: 8px;
        background: #d93025;
        color: white;
    `;

    cancel.onclick = () => overlay.remove();

    confirm.onclick = () => {
        overlay.remove();
        onConfirm();
    };

    buttons.append(cancel, confirm);
    modal.append(title, message, buttons);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);
}
   function toggleSite(siteId) {
    selectedSiteId =
        selectedSiteId === siteId ? null : siteId;

    renderSites();
} 
 
    /* ==================================================
   EKİP DETAY SİSTEMİ
================================================== */

let currentTeamId = null;

let teamDate =
    new Date();


/* EKİBİ AÇ */

function openTeam(teamId){

    currentTeamId =
        teamId;

    const team =
        data.teams.find(
            t => t.id === teamId
        );

    if(!team)
        return;


    document
    .querySelector(".main")
    .style.display="none";


    document
    .getElementById("teamDetail")
    .style.display="block";


    document
    .getElementById("detailTeamName")
    .textContent =
        team.name;


    const site =
        data.sites.find(
            s => s.id === team.siteId
        );


    document
    .getElementById("detailSiteName")
    .textContent =
        site
        ? site.name
        : "Şantiye belirtilmedi";


    renderTeamDetail();

}


/* EKİBİ KAPAT */

function closeTeam(){

    document
    .getElementById("teamDetail")
    .style.display="none";


    document
    .querySelector(".main")
    .style.display="block";

    currentTeamId=null;

}


/* TARİH */

function formatTeamDate(){

    const months=[
        "Ocak",
        "Şubat",
        "Mart",
        "Nisan",
        "Mayıs",
        "Haziran",
        "Temmuz",
        "Ağustos",
        "Eylül",
        "Ekim",
        "Kasım",
        "Aralık"
    ];

    return (

        teamDate.getDate()
        +
        " "
        +
        months[
            teamDate.getMonth()
        ]
        +
        " "
        +
        teamDate.getFullYear()

    );

}


function getTeamDateKey(){

    return (

        teamDate.getFullYear()
        +
        "-"
        +
        String(
            teamDate.getMonth()+1
        ).padStart(2,"0")
        +
        "-"
        +
        String(
            teamDate.getDate()
        ).padStart(2,"0")

    );

}


function changeTeamDate(amount){

    teamDate.setDate(
        teamDate.getDate()+amount
    );

    renderTeamDetail();

}


/* DURUM */

function getWorkerStatus(worker){

    if(!worker.attendance)
        worker.attendance={};

    return (

        worker.attendance[
            getTeamDateKey()
        ]
        ||
        ""

    );

}


/* DURUM DEĞİŞTİR */

function setWorkerStatus(
    workerId,
    status
){

    const worker =
        data.workers.find(
            w => w.id === workerId
        );

    if(!worker)
        return;


    if(!worker.attendance)
        worker.attendance={};
    const dateKey = getTeamDateKey();
    if(!ensureMonthOpen(dateKey)) return;

    // Aynı duruma tekrar dokunmak işareti kaldırır (yanlış girişi geri almak için).
    if(worker.attendance[dateKey] === status)
        delete worker.attendance[dateKey];
    else
        worker.attendance[dateKey] = status;


    saveData();
    PuantajCommon.markEntryToday(dateKey);

    renderTeamDetail();

}


/* İŞARETLENMEYENLERİ TOPLU "ÇALIŞTI" YAP */

function markUnmarkedWorked(){
    const dateKey = getTeamDateKey();
    if(!ensureMonthOpen(dateKey)) return;
    const workers = data.workers.filter(w => w.teamId === currentTeamId);
    let changed = 0;

    workers.forEach(worker => {
        if(!worker.attendance) worker.attendance = {};
        if(!worker.attendance[dateKey]){
            worker.attendance[dateKey] = "worked";
            changed++;
        }
    });

    if(changed === 0) return;

    saveData();
    PuantajCommon.markEntryToday(dateKey);
    renderTeamDetail();

}


/* EKİP EKRANI */

function changeCalendarMonth(amount) {
    teamDate = new Date(teamDate.getFullYear(), teamDate.getMonth() + amount, 1);
    renderTeamDetail();
}

function selectCalendarDay(day) {
    teamDate = new Date(teamDate.getFullYear(), teamDate.getMonth(), day);
    renderTeamDetail();
}

function renderMonthlyCalendar(workers) {
    const grid = document.getElementById("monthlyCalendarGrid");
    const title = document.getElementById("calendarMonthTitle");
    if (!grid || !title) return;

    const year = teamDate.getFullYear();
    const month = teamDate.getMonth();
    title.textContent = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric" }).format(teamDate);

    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    const selectedDay = teamDate.getDate();
    let cells = "";
    for (let i = 0; i < firstWeekday; i++) cells += '<div class="calendarEmpty" aria-hidden="true"></div>';

    for (let day = 1; day <= daysInMonth; day++) {
        const key = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const counts = { worked: 0, absent: 0, leave: 0 };
        workers.forEach(worker => {
            const status = worker.attendance && worker.attendance[key];
            if (status === "worked" || status === "half") counts.worked++;
            else if (status === "absent") counts.absent++;
            else if (status === "leave" || status === "report") counts.leave++;
        });
        const hasRecord = counts.worked + counts.absent + counts.leave > 0;
        const isToday = today.getFullYear() === year && today.getMonth() === month && today.getDate() === day;
        const holiday = PuantajCommon.holidayName(key, (data.payRules || {}).extraHolidays);
        const classes = ["calendarDay", day === selectedDay ? "selected" : "", isToday ? "today" : "", holiday ? "holiday" : ""].filter(Boolean).join(" ");
        const dots = hasRecord ? `<span class="calendarDots">${counts.worked ? '<i class="dotWorked"></i>' : ''}${counts.absent ? '<i class="dotAbsent"></i>' : ''}${counts.leave ? '<i class="dotLeave"></i>' : ''}</span>` : '<span class="calendarDots"></span>';
        cells += `<button type="button" class="${classes}" onclick="selectCalendarDay(${day})" aria-label="${day} ${title.textContent}${holiday ? " – " + holiday : ""}"${holiday ? ` title="${holiday}"` : ""}>${day}${dots}</button>`;
    }
    grid.innerHTML = cells;
}

function renderTeamDetail(){

    const team =
        data.teams.find(
            t => t.id === currentTeamId
        );

    if(!team)
        return;


    document
    .getElementById("teamDate")
    .textContent =
        formatTeamDate();


    const workers =
        data.workers.filter(
            w =>
            w.teamId ===
            currentTeamId
        );


    renderMonthlyCalendar(workers);

    const dayKey = getTeamDateKey();
    const info = document.getElementById("teamDayInfo");
    if(info){
        const holiday = PuantajCommon.holidayName(dayKey, (data.payRules || {}).extraHolidays);
        const sunday = PuantajCommon.isSunday(dayKey);
        const mult = PuantajCommon.dayMultiplier(dayKey, data.payRules);
        const parts = [];
        if(isMonthClosed(dayKey)) parts.push(`🔒 ${monthLabel(monthKeyOf(dayKey))} kapatıldı; bu gün değiştirilemez.`);
        if(holiday) parts.push(`🎉 ${holiday}`);
        else if(sunday) parts.push("Pazar günü");
        if(mult > 1) parts.push(`yevmiye ${formatNumberTR(mult)} kat`);
        info.textContent = parts.join(" · ");
        info.hidden = parts.length === 0;
        info.classList.toggle("closed", isMonthClosed(dayKey));
    }
    document.getElementById("teamDetail")?.classList.toggle("monthClosed", isMonthClosed(dayKey));

    let worked=0;
    let absent=0;
    let leave=0;
    let report=0;
    let unmarked=0;


    workers.forEach(worker=>{

        const status =
            getWorkerStatus(worker);


        if(status==="worked" || status==="half")
            worked++;

        if(!status)
            unmarked++;

        if(status==="absent")
            absent++;

        if(status==="leave")
            leave++;

        if(status==="report")
            report++;

    });


    document
    .getElementById("workedCount")
    .textContent=worked;


    document
    .getElementById("absentCount")
    .textContent=absent;


     document
    .getElementById("leaveCount")
    .textContent=leave;


    document
    .getElementById("reportCount")
    .textContent=report;


    const unmarkedBar =
        document.getElementById("unmarkedBar");

    if(unmarkedBar){
        unmarkedBar.hidden = workers.length === 0 || unmarked === 0;
        const label = document.getElementById("unmarkedText");
        if(label) label.textContent = unmarked + " çalışan bu gün için işaretlenmedi.";
    }


    const box =
        document
        .getElementById("teamWorkers");


    if(workers.length===0){

        box.innerHTML=`

            <div class="noWorkers">

                Bu ekipte henüz çalışan yok.

                <br><br>

                <button
                onclick="openModal('worker')"
                style="
                border:0;
                background:#2563eb;
                color:white;
                border-radius:9px;
                padding:10px 14px;
                font-weight:bold;
                ">

                    + İlk Çalışanı Ekle

                </button>

            </div>

        `;

        return;

    }


    box.innerHTML =
        workers.map(worker=>{

            const status =
                getWorkerStatus(worker);


            return `

                <div class="workerRow">

                    <div class="workerName">

                        <span>${escapeHtml(worker.name)}</span>
                        ${status ? "" : '<span class="unmarkedTag">İşaretlenmedi</span>'}
                        <button type="button" class="workerEdit" onclick="openModal('worker','${worker.id}')" aria-label="${escapeHtml(worker.name)} düzenle">✏️</button>
                    </div>


                    <div class="statusButtons">


                        <button
                        class="${
                            status==="worked"
                            ? "active"
                            : ""
                        }"
                        onclick="
                        setWorkerStatus(
                            '${worker.id}',
                            'worked'
                        )">

                            ✓ Çalıştı

                        </button>


                        <button
                        class="${
                            status==="absent"
                            ? "active"
                            : ""
                        }"
                        onclick="
                        setWorkerStatus(
                            '${worker.id}',
                            'absent'
                        )">

                            ✕ Gelmedi

                        </button>


                        <button
                        class="${
                            status==="leave"
                            ? "active"
                            : ""
                        }"
                        onclick="
                        setWorkerStatus(
                            '${worker.id}',
                            'leave'
                        )">

                            İzinli

                        </button>


                        <button
                        class="${
                            status==="report"
                            ? "active"
                            : ""
                        }"
                        onclick="
                        setWorkerStatus(
                            '${worker.id}',
                            'report'
                        )">

                            Raporlu

                        </button>


                        <button
                        class="${
                            status==="half"
                            ? "active"
                            : ""
                        }"
                        onclick="
                        setWorkerStatus(
                            '${worker.id}',
                            'half'
                        )">

                            ½ Gün
                        </button>
                    </div>
                    <label class="overtimeInput">
                        Fazla mesai
                        <input type="number" inputmode="decimal" min="0" max="24" step="0.5"
                            value="${(worker.overtime && worker.overtime[getTeamDateKey()]) || ""}"
                            placeholder="0"
                            onchange="setWorkerOvertime('${worker.id}', this.value)">
                        saat
                    </label>

                </div>

            `;

        }).join("");

}

/* BAŞLAT */

  /* TELEFON GERİ TUŞU */

const kurumsalSayfaAdresi = location.href;

history.pushState(
    { kurumsal: true },
    "",
    kurumsalSayfaAdresi
);

window.addEventListener("popstate", function () {

    const modal = document.getElementById("modal");
    const teamDetail = document.getElementById("teamDetail");

    if (modal.classList.contains("show")) {
        closeModal();
    } else if (teamDetail.style.display === "block") {
        closeTeam();
    }

    history.pushState(
        { kurumsal: true },
        "",
        kurumsalSayfaAdresi
    );

});  

    
// VERİLERİ YEDEKLE
function showAppNotice(message, options = {}) {
  const modal = document.getElementById("appNoticeModal");
  const title = document.getElementById("appNoticeTitle");
  const text = document.getElementById("appNoticeMessage");
  const icon = document.getElementById("appNoticeIcon");
  const ok = document.getElementById("appNoticeOk");
  const cancel = document.getElementById("appNoticeCancel");
  const buttons = document.getElementById("appNoticeButtons");
  if (!modal || !title || !text || !icon || !ok || !cancel || !buttons) return;

  modal.classList.remove("confirm", "error");
  if (options.type === "confirm") modal.classList.add("confirm");
  if (options.type === "error") modal.classList.add("error");

  title.textContent = options.title || "Kurumsal Puantaj";
  text.textContent = message || "";
  icon.textContent = options.type === "error" ? "!" : (options.type === "confirm" ? "?" : "✓");
  ok.textContent = options.okText || "Tamam";
  cancel.textContent = options.cancelText || "İptal";
  cancel.style.display = options.type === "confirm" ? "inline-flex" : "none";
  modal.classList.add("show");

  const close = () => {
    modal.classList.remove("show", "confirm", "error");
    ok.onclick = null;
    cancel.onclick = null;
  };

  ok.onclick = () => {
    close();
    if (typeof options.onOk === "function") options.onOk();
  };
  cancel.onclick = close;
}

function backupData() {
  const prefs = getCompanyPrefs();
  const backup = {
    backupDate: new Date().toISOString(),
    data: data,
    brand: { logo: prefs.logo || "", phone: prefs.phone || "", address: prefs.address || "", preparedBy: prefs.preparedBy || "", approvedBy: prefs.approvedBy || "" }
  };

  if(window.PuantajNative){ window.PuantajNative.saveText("puantaj-yedek-"+new Date().toISOString().slice(0,10)+".json", "application/json", JSON.stringify(backup,null,2)); return; }
  const blob = new Blob(
    [JSON.stringify(backup, null, 2)],
    { type: "application/json" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = "puantaj-yedek-" +
    new Date().toISOString().slice(0, 10) + ".json";

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
  if (window.PuantajBackup) window.PuantajBackup.markDone();
  showAppNotice("Yedek dosyanız başarıyla indirildi.", { title: "Yedekleme Tamamlandı" });
}

// YEDEKTEN GERİ YÜKLE
function restoreData(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();

  reader.onload = function(e) {
    try {
      const backup = JSON.parse(e.target.result);
      const restored = backup.data;


      if (
        !restored ||
        !Array.isArray(restored.sites) ||
        !Array.isArray(restored.teams) ||
        !Array.isArray(restored.workers) ||
        !Array.isArray(restored.payments) ||
        ["sites","teams","workers","payments"].some(key => restored[key].some(item => !item || typeof item.id !== "string" || !/^[a-zA-Z0-9_-]+$/.test(item.id))) ||
        ["sites","teams","workers"].some(key => restored[key].some(item => typeof item.name !== "string")) ||
        restored.workers.some(item => item.attendance != null && (typeof item.attendance !== "object" || Array.isArray(item.attendance)))
      ) {
        showAppNotice("Yedek dosyasının biçimi geçerli değil. Lütfen uygulamadan alınmış bir .json yedek dosyası seçin.", { title: "Yedek Dosyası Geçersiz", type: "error" });
        return;
      }

      showAppNotice(
        "Yedekteki kayıtlar mevcut verilerinizle birleştirilecek.\n\nMevcut kayıtlar silinmeyecek. Aynı ID'ye sahip kayıt varsa mevcut kayıt korunacak.",
        {
          title: "Yedekten Geri Yükle",
          type: "confirm",
          okText: "Devam Et",
          cancelText: "İptal",
          onOk: () => restoreMergedData(restored, backup.brand)
        }
      );
    } catch (error) {
      showAppNotice("Yedek yüklenirken bir hata oluştu.\n\n" + error.message, { title: "Yükleme Hatası", type: "error" });
    } finally {
      event.target.value = "";
    }
  };

  reader.onerror = () => showAppNotice("Yedek dosyası okunamadı. Lütfen tekrar deneyin.", {type:"error"});
  reader.readAsText(file);
}

function restoreMergedData(restored, brand) {
      // Yedek verilerini mevcut kayıtlarla birleştir; mevcut kayıtları silme.
      const merged = { ...data };
      ["sites", "teams", "workers", "payments"].forEach(key => {
        const currentItems = Array.isArray(data[key]) ? data[key] : [];
        const backupItems = Array.isArray(restored[key]) ? restored[key] : [];
        const seen = new Set(currentItems.map(item => item && item.id).filter(id => id != null).map(String));
        const additions = backupItems.filter(item => {
          if (!item || item.id == null) return true;
          const id = String(item.id);
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        });
        merged[key] = [...currentItems, ...additions];
      });
      // Yedekteki şirket adı yalnızca mevcut ad boşsa alınır.
      if (!merged.company) merged.company = restored.company || "";
      merged.closedMonths = [...new Set([...(data.closedMonths || []), ...(Array.isArray(restored.closedMonths) ? restored.closedMonths : [])])];
      if (!data.payRules || (data.payRules.sundayMultiplier === 1 && data.payRules.holidayMultiplier === 1 && !data.payRules.extraHolidays.length))
        merged.payRules = PuantajCommon.normalizePayRules(restored.payRules);
      if (brand && typeof brand === "object") {
        const prefs = getCompanyPrefs();
        ["logo","phone","address","preparedBy","approvedBy"].forEach(k => { if (!prefs[k] && typeof brand[k] === "string") prefs[k] = brand[k]; });
        localStorage.setItem("kurumsalPuantajSettings", JSON.stringify(prefs));
      }

      data = merged;
      migrateData();
      saveData();
      render();

      showAppNotice("Yedek verileri mevcut kayıtlar korunarak başarıyla birleştirildi.", { title: "Geri Yükleme Tamamlandı" });
}


/* FAZLA MESAİ */

function setWorkerOvertime(workerId, value){
    const worker = data.workers.find(w => w.id === workerId);
    if(!worker) return;
    if(!worker.overtime || typeof worker.overtime !== "object") worker.overtime = {};
    const key = getTeamDateKey();
    if(!ensureMonthOpen(key)){ renderTeamDetail(); return; }
    const hours = Math.min(24, Math.max(0, Number(String(value).replace(",", ".")) || 0));
    if(hours > 0) worker.overtime[key] = hours;
    else delete worker.overtime[key];
    saveData();
    PuantajCommon.markEntryToday(key);
}


/* ÖNCEKİ GÜNÜ KOPYALA */

function copyPreviousDay(){
    const current = new Date(teamDate);
    const prev = new Date(current); prev.setDate(current.getDate() - 1);
    const key = dateKeyOf(current), prevKey = dateKeyOf(prev);
    if(!ensureMonthOpen(key)) return;
    let copied = 0;
    data.workers.filter(w => w.teamId === currentTeamId).forEach(worker => {
        if(!worker.attendance) worker.attendance = {};
        const prevStatus = worker.attendance[prevKey];
        if(prevStatus && !worker.attendance[key]){
            worker.attendance[key] = prevStatus;
            copied++;
        }
    });
    if(!copied){
        showAppNotice("Önceki günde kopyalanacak işaret yok ya da bu gün zaten işaretlenmiş.", { title: "Kopyalanacak Kayıt Yok" });
        return;
    }
    saveData();
    PuantajCommon.markEntryToday(key);
    renderTeamDetail();
}


/* ÖDEME SİL */

function deletePayment(paymentId){
    const payment = (data.payments || []).find(p => p.id === paymentId);
    if(!payment) return;
    if(!ensureMonthOpen(paymentDateKey(payment))) return;
    const worker = data.workers.find(w => w.id === payment.workerId);
    showAppNotice(`${worker ? worker.name + " için " : ""}${moneyTL(payment.amount)} tutarındaki kayıt silinsin mi?`, {
        title: "Ödeme Kaydını Sil",
        type: "confirm",
        okText: "Sil",
        onOk: () => {
            data.payments = data.payments.filter(p => p.id !== paymentId);
            saveData();
            render();
        }
    });
}


/* AY KAPATMA */

function monthKeyOf(dateKey){
    return String(dateKey || "").slice(0, 7);
}

function isMonthClosed(dateKey){
    return (data.closedMonths || []).includes(monthKeyOf(dateKey));
}

function monthLabel(monthKey){
    return new Intl.DateTimeFormat("tr-TR", { month:"long", year:"numeric" }).format(dateFromKey(monthKey + "-01"));
}

/* Kapalı aydaki bir kaydı değiştirmeye çalışınca uyarır. true: değişiklik yapılabilir. */
function ensureMonthOpen(dateKey){
    if(!dateKey || !isMonthClosed(dateKey)) return true;
    showAppNotice(`${monthLabel(monthKeyOf(dateKey))} kapatıldı. Bu aydaki puantaj ve ödemeler değiştirilemez. Değişiklik için Raporlar > Aylık ekranından ayı yeniden açın.`, { title: "Ay Kapalı", type: "error" });
    return false;
}

function toggleMonthClosed(monthKey){
    if(!/^\d{4}-\d{2}$/.test(monthKey)) return;
    const closed = (data.closedMonths || []).includes(monthKey);
    const label = monthLabel(monthKey);
    showAppNotice(closed
        ? `${label} yeniden açılsın mı? Açık ayda puantaj ve ödemeler değiştirilebilir.`
        : `${label} kapatılsın mı? Kapalı ayda puantaj, mesai ve ödemeler değiştirilemez; hesaplar sabit kalır. İstediğiniz zaman yeniden açabilirsiniz.`, {
        title: closed ? "Ayı Yeniden Aç" : "Ayı Kapat",
        type: "confirm",
        okText: closed ? "Aç" : "Kapat",
        onOk: () => {
            if(closed) data.closedMonths = data.closedMonths.filter(m => m !== monthKey);
            else data.closedMonths = [...(data.closedMonths || []), monthKey].sort();
            saveData();
            renderReport();
            if(currentTeamId) renderTeamDetail();
        }
    });
}


/* FİRMA BİLGİLERİ (ayarlar) */

function getCompanyPrefs(){
    try {
        const p = JSON.parse(localStorage.getItem("kurumsalPuantajSettings") || "{}");
        return p && typeof p === "object" ? p : {};
    } catch(e) { return {}; }
}


/* HESAP DÖKÜMÜ PAYLAŞ (WhatsApp vb.) */

function buildWorkerStatement(worker, startKey, endKey, label){
    const s = workerPeriodSummary(worker, startKey, endKey);
    const team = data.teams.find(t => t.id === worker.teamId);
    const site = team ? data.sites.find(x => x.id === team.siteId) : null;
    const company = data.company || getCompanyPrefs().companyName || "";
    const n = v => formatNumberTR(v);
    const lines = [
        `*${worker.name || "Çalışan"} - Hesap Dökümü*`,
        company ? company : null,
        `Dönem: ${label || "Tüm kayıtlar"}`,
        site || team ? `Şantiye / Ekip: ${site ? site.name : "-"} / ${team ? team.name : "-"}` : null,
        "",
        `Çalıştığı gün: ${n(s.days)}` + (s.half ? ` (${s.half} yarım gün dahil)` : ""),
        s.absent ? `Gelmediği gün: ${s.absent}` : null,
        (s.leave || s.report) ? `İzinli / Raporlu: ${s.leave} / ${s.report}` : null,
        `Yevmiye: ${moneyTL(worker.dailyWage)}`,
        `Yevmiye tutarı: ${moneyTL(s.wageEarned)}` + (s.premiumEarned ? ` (Pazar/tatil farkı ${moneyTL(s.premiumEarned)} dahil)` : ""),
        s.overtimeHours ? `Fazla mesai: ${n(s.overtimeHours)} saat = ${moneyTL(s.overtimeEarned)}` : null,
        s.bonus ? `Prim: +${moneyTL(s.bonus)}` : null,
        s.deduction ? `Kesinti: −${moneyTL(s.deduction)}` : null,
        `*Hak ediş: ${moneyTL(s.earned)}*`,
        `Ödenen (maaş + avans): ${moneyTL(s.paid)}`,
        `*Kalan: ${moneyTL(s.remaining)}*`,
        "",
        "Puantaj uygulaması ile hazırlanmıştır."
    ];
    return lines.filter(l => l !== null).join("\n");
}

async function shareWorkerStatement(workerId, scope){
    const worker = data.workers.find(w => w.id === workerId);
    if(!worker) return;
    let text;
    if(scope === "report"){
        const r = getReportRange();
        text = buildWorkerStatement(worker, r.startKey, r.endKey, getReportLabel(r));
    } else {
        text = buildWorkerStatement(worker, "", "", "Tüm kayıtlar");
    }
    const result = await PuantajCommon.shareText(text, worker.name + " - Hesap Dökümü");
    if(result === "clipboard") showAppNotice("Hesap dökümü panoya kopyalandı. WhatsApp'ta yapıştırarak gönderebilirsiniz.", { title: "Kopyalandı" });
    else if(result === "failed") showAppNotice("Paylaşma bu cihazda desteklenmiyor.", { title: "Paylaşılamadı", type: "error" });
}


loadData();
render();
// Sayfa açılışı geçiş reklamı sayacına 1 sayılır (1.0.18'deki gibi: sayfalar arasında gidip gelince de reklam çıkabilsin).
if (window.PuantajAds) window.PuantajAds.completedPuantajAction();

