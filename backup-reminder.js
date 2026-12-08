/* Yedek hatırlatması: bir süredir yedek alınmadıysa alt kısımda küçük bir uyarı gösterir.
   Sayfa, bu dosyadan önce window.puantajBackupConfig = { mode, hasData(), backup() } tanımlar. */
(function () {
  "use strict";
  var cfg = window.puantajBackupConfig;
  if (!cfg || !cfg.mode) return;

  var DAY = 24 * 60 * 60 * 1000;
  var REMIND_AFTER_DAYS = 14;      // son yedekten bu kadar gün sonra hatırlat
  var FIRST_REMIND_DAYS = 7;       // hiç yedek yoksa ilk kullanımdan bu kadar gün sonra
  var lastKey = "puantaj_last_backup_" + cfg.mode;
  var firstKey = "puantaj_first_seen_" + cfg.mode;
  var snoozeKey = "puantaj_backup_snooze_" + cfg.mode;

  function num(key) { return Number(localStorage.getItem(key)) || 0; }

  function markDone() {
    localStorage.setItem(lastKey, String(Date.now()));
    localStorage.removeItem(snoozeKey);
    hide();
  }

  function hide() {
    var el = document.getElementById("backupReminder");
    if (el) el.remove();
  }

  function snooze(days) {
    localStorage.setItem(snoozeKey, String(Date.now() + days * DAY));
    hide();
  }

  function show(message) {
    if (document.getElementById("backupReminder")) return;
    var box = document.createElement("div");
    box.id = "backupReminder";
    box.setAttribute("role", "status");
    box.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:900;max-width:520px;margin:auto;" +
      "display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;background:#1f2a44;color:#fff;" +
      "box-shadow:0 8px 24px rgba(0,0,0,.25);font:13px/1.35 Arial,sans-serif";
    var text = document.createElement("span");
    text.style.flex = "1";
    text.textContent = message;
    var later = document.createElement("button");
    later.type = "button";
    later.textContent = "Sonra";
    later.style.cssText = "border:0;background:transparent;color:#cbd5e1;font-weight:700;padding:6px";
    later.onclick = function () { snooze(3); };
    var go = document.createElement("button");
    go.type = "button";
    go.textContent = "Yedek Al";
    go.style.cssText = "border:0;border-radius:9px;background:#22c55e;color:#fff;font-weight:700;padding:8px 12px";
    go.onclick = function () { snooze(1); try { cfg.backup(); } catch (e) {} };
    box.append(text, later, go);
    document.body.appendChild(box);
  }

  function check() {
    var now = Date.now();
    if (!num(firstKey)) localStorage.setItem(firstKey, String(now));
    try { if (!cfg.hasData()) return; } catch (e) { return; }
    if (num(snoozeKey) > now) return;
    var last = num(lastKey);
    if (last) {
      var days = Math.floor((now - last) / DAY);
      if (days >= REMIND_AFTER_DAYS) show("Son yedeğinizin üzerinden " + days + " gün geçti. Kayıtlarınızı kaybetmemek için yedek alın.");
    } else if (now - num(firstKey) >= FIRST_REMIND_DAYS * DAY) {
      show("Henüz yedek almadınız. Telefon değişirse veya uygulama silinirse kayıtlarınız kaybolabilir.");
    }
  }

  window.PuantajBackup = { markDone: markDone, check: check };

  // Android'de dosya gerçekten kaydedildiğinde çağrılır.
  var previous = window.onNativeFileSaved;
  window.onNativeFileSaved = function (name) {
    if (/yedek/i.test(String(name || ""))) markDone();
    if (typeof previous === "function") previous(name);
  };

  setTimeout(check, 1500);
})();
