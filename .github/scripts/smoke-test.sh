#!/usr/bin/env bash
# Emülatörde açılış testi: APK kurulur, uygulama açılır, 25 sn sonra süreç hâlâ çalışıyor mu
# ve çökme kaydı var mı bakılır. Çökme olursa hata satırları GitHub'da "annotation" olarak gösterilir.
set -uo pipefail
APK="$1"
PKG="com.ediptan.kurumsalpuantaj"

adb wait-for-device
adb install -r "$APK" || { echo "::error::APK kurulamadı"; exit 1; }
adb logcat -c || true
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 25
# Arka plana alıp geri getir, sonra tamamen kapatıp soğuk açılışı tekrarla (reklam/WorkManager başlatma yeniden çalışır)
adb shell input keyevent KEYCODE_HOME; sleep 3
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 5
adb shell am force-stop "$PKG"; sleep 2
adb shell monkey -p "$PKG" -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 20

CRASH="$(adb logcat -d -b crash 2>/dev/null)"
PID="$(adb shell pidof "$PKG" | tr -d '\r')"
CONSOLE_ERRORS="$(adb logcat -d 2>/dev/null | grep -E 'chromium.*(Uncaught|SyntaxError|ReferenceError|TypeError)' | head -20)"

if [[ -n "$CONSOLE_ERRORS" ]]; then
  echo "::warning::WebView JavaScript hataları:%0A$(printf '%s' "$CONSOLE_ERRORS" | sed ':a;N;$!ba;s/%/%25/g;s/\n/%0A/g')"
fi

if [[ -z "$PID" ]] || grep -q "$PKG" <<<"$CRASH"; then
  echo "$CRASH"
  TRACE="$(printf '%s' "$CRASH" | grep -A60 'FATAL EXCEPTION' | head -60)"
  [[ -z "$TRACE" ]] && TRACE="Süreç çalışmıyor (pid yok). Çökme kaydı: $(printf '%s' "$CRASH" | tail -40)"
  echo "::error title=Uygulama emülatörde çöktü::$(printf '%s' "$TRACE" | sed ':a;N;$!ba;s/%/%25/g;s/\r//g;s/\n/%0A/g')"
  exit 1
fi

echo "Uygulama açıldı ve çalışıyor (pid $PID)."
