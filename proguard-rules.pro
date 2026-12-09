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

# ---- R8 çökme düzeltmesi (1.1.0 / 22) ----
# Reklam kütüphanesi (play-services-ads) açılışta WorkManager'ı başlatır. WorkManager, Room veritabanı
# sınıfını (WorkDatabase_Impl) adından yansıma (reflection) ile oluşturur. Eski Room sürümünün kuralları
# R8 "tam mod"da yapıcı metodu (<init>) korumadığı için sınıf siliniyor ve uygulama açılışta çöküyordu:
#   "Failed to create an instance of androidx.work.impl.WorkDatabase"
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class androidx.work.impl.WorkDatabase_Impl { *; }
-keep class * extends androidx.work.ListenableWorker { public <init>(android.content.Context, androidx.work.WorkerParameters); }
-keep class * extends androidx.work.InputMerger { public <init>(); }
-keep class androidx.work.WorkerParameters { *; }
-keep class * implements androidx.startup.Initializer { public <init>(); }
-dontwarn androidx.room.paging.**

# Uygulamanın kendi sınıfları (manifestte adıyla anılan Activity / BroadcastReceiver ve köprüler)
-keep class com.ediptan.kurumsalpuantaj.** { *; }
