#!/usr/bin/env bash
# Emülatörde açılış testi: APK kurulur, uygulama açılır, arka plana alınıp geri getirilir,
# kapatılıp yeniden açılır. Her adımda süreç çalışıyor mu ve çökme kaydı var mı bakılır.
# Sorun olursa ayrıntılar GitHub'da "annotation" olarak gösterilir.
set -uo pipefail
APK="$1"
PKG="com.ediptan.kurumsalpuantaj"

enc() { sed ':a;N;$!ba;s/%/%25/g;s/\r//g;s/\n/%0A/g'; }
LAST_LAUNCH=""
launch() { LAST_LAUNCH="$(adb shell am start -W -n "$PKG/.MainActivity" 2>&1 | tr -d '\r')"; echo "$LAST_LAUNCH"; }

fail() {
  local step="$1"
  local crash; crash="$(adb logcat -d -b crash 2>/dev/null)"
  local trace; trace="$(printf '%s' "$crash" | grep -A60 'FATAL EXCEPTION\|Fatal signal\|\*\*\* \*\*\*' | head -60)"
  local log; log="$(adb logcat -d 2>/dev/null | grep -E "AndroidRuntime|(ActivityManager|ActivityTaskManager|libc|DEBUG).*kurumsalpuantaj|kurumsalpuantaj.*(died|crash|Exception)" | tail -40)"
  local ps; ps="$(adb shell ps -A 2>/dev/null | grep -i kurumsal | tr -d '\r')"
  local top; top="$(adb shell dumpsys activity activities 2>/dev/null | grep -E 'mResumedActivity|topResumedActivity' | head -3 | tr -d '\r')"
  log="$(printf 'am start:\n%s\nps:\n%s\nÖn plandaki ekran:\n%s\nKayıtlar:\n%s' "$LAST_LAUNCH" "$ps" "$top" "$log")"
  echo "$crash"; echo "$log"
  echo "::error title=Emülatör testi: $step::$(printf 'Çökme: %s\n---- Son kayıtlar ----\n%s' "${trace:-yok}" "$log" | enc)"
  exit 1
}

crashed() { adb logcat -d -b crash 2>/dev/null | grep -q "$PKG"; }

# Emülatörde Google Play Hizmetleri kendini güncellerken Android, ona bağlı uygulamaları da kapatabiliyor
# ("depends on provider ... in dying proc com.google.android.gms"). Bu bir çökme değildir: bir kez yeniden açıp bakılır.
killed_by_system() {
  adb logcat -d 2>/dev/null | grep -E "Killing [0-9]+:$PKG/.*(depends on provider|dying proc)" >/dev/null
}

check() {
  local step="$1"
  local pid; pid="$(adb shell pidof "$PKG" | tr -d '\r')"
  if crashed; then fail "$step"; fi
  if [[ -z "$pid" ]]; then
    if killed_by_system; then
      echo "::notice::$step: uygulamayı sistem kapattı (Google Play Hizmetleri yeniden başladı); yeniden açılıyor."
      adb logcat -c || true
      launch; sleep 20
      pid="$(adb shell pidof "$PKG" | tr -d '\r')"
      if crashed || [[ -z "$pid" ]]; then fail "$step (yeniden açma)"; fi
    else
      fail "$step"
    fi
  fi
  echo "OK: $step (pid $pid)"
}

adb wait-for-device
adb install -r "$APK" || { echo "::error::APK kurulamadı"; exit 1; }
adb logcat -c || true

echo "== 1. açılış"; launch; sleep 25; check "ilk açılış"
echo "== arka plan / geri"; adb shell input keyevent KEYCODE_HOME; sleep 3; launch; sleep 5; check "arka plandan dönüş"
echo "== soğuk açılış"; adb shell am force-stop "$PKG"; sleep 2; launch; sleep 20; check "kapatıp yeniden açma"

CONSOLE_ERRORS="$(adb logcat -d 2>/dev/null | grep -E 'chromium.*(Uncaught|SyntaxError|ReferenceError|TypeError)' | head -20)"
if [[ -n "$CONSOLE_ERRORS" ]]; then
  echo "::warning::WebView JavaScript hataları:%0A$(printf '%s' "$CONSOLE_ERRORS" | enc)"
fi
echo "Uygulama tüm adımlarda çalışıyor."
