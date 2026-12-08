# Puantaj - R8 kuralları
#
# Web sayfası (bireysel.html, kurumsal.html) Android'e window.PlayBilling, window.PuantajAds,
# window.PuantajNative üzerinden ulaşır. Bu köprülerin metot adları değişirse yedek kaydetme,
# PDF, satın alma ve reklam çalışmaz; bu yüzden adları korunur.
-keepattributes JavascriptInterface
-keepattributes *Annotation*
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}

# Hata raporlarında satır numaraları okunabilsin
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
