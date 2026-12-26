Puantaj 1.2.4 (28)

- Geçiş reklamı sayacı yeniden sayfa açılışlarını da sayıyor (1.0.18'deki davranış): kurumsal veya bireysel sayfa her açıldığında sayaç 1 artar, sayfalar arasında gidip gelince de reklam çıkar. Kural aynı: 5 sayımda bir, en az 3 dakika arayla, PRO'da reklam yok.
- 1.0.19'da hatırlatma düzeltmesi için açılıştaki otomatik kayıt sayaca sayılmaz olmuştu; hatırlatma davranışı değişmeden sayım ayrı olarak geri getirildi.

Google Play "Bu sürümdeki yenilikler" metni:

Küçük düzeltmeler ve iyileştirmeler.

----- Önceki sürüm -----

Puantaj 1.2.3 (27)

Geçiş reklamı düzeltmesi:
- Geçiş reklamı artık alttaki banner'dan bağımsız yüklenir (önceden banner yüklenmezse hiç istenmiyordu).
- Yükleme hatasında 30 sn'den 10 dk'ya kadar artan aralıkla yeniden denenir (önceden tek hatadan sonra oturum boyunca denenmiyordu). Banner için de aynı.
- Ayarlarda "Reklam durumu" satırı: reklam izni, banner ve geçiş reklamının durumu ile AdMob hata kodu.
- Gösterim kuralı değişmedi: 5 kayıtta bir, en az 3 dakika arayla; PRO kullanıcılara reklam yok.

Uygulama içi güncelleme:
- Google Play'de daha yeni sürüm varsa açılışta "Yeni sürüm hazır" penceresi çıkar (günde en fazla bir kez). "Güncelle" Play'in tam ekran güncellemesini başlatır.
- Bu kod 1.2.3 ile geldiği için pencere 1.2.3 ve sonrasını kullananlarda, bir sonraki sürüm yayınlandığında görünür.

Google Play "Bu sürümdeki yenilikler" metni:

Yeni sürüm çıktığında uygulama içinden güncelleme bildirimi. Reklam gösterimiyle ilgili hata düzeltildi, ayarlara durum bilgisi eklendi.

----- Önceki sürüm -----

Puantaj 1.2.2 (26)

Kod olarak 1.2.1 (25) ile aynıdır; Play Console'da taslakta kalan 25 yerine yeniden yüklemek için sürüm kodu yükseltildi.
1.0.18'den (19) sonra yayınlanan ilk sürüm olduğu için Play metni 1.2.0 ve 1.2.1 yeniliklerini birlikte içerir.

Google Play "Bu sürümdeki yenilikler" metni (Türkçe, 281 karakter):

Yeni: Hesap dökümünü WhatsApp ile gönderme, gerçek Excel (.xlsx) çıktı, logolu antetli PDF ve imza alanları, ay kapatma, Pazar ve resmi tatil için yevmiye çarpanı, günlük puantaj hatırlatma bildirimi (durum bilgisiyle). Resmi tatiller takvimde işaretli. Uygulama boyutu küçültüldü.

----- Önceki sürüm -----

Puantaj 1.2.1 (25)

Google Play "Bu sürümdeki yenilikler" metni (Türkçe, 182 karakter):

Hatırlatma ayarına durum bilgisi eklendi: sıradaki hatırlatma saati, izinler ve son çalışma sonucu görünür. Uygulama boyutu küçültüldü ve performans iyileştirildi. Hata düzeltmeleri.

Ayrıntılar:
- Hatırlatma durum satırı (Ayarlar > Günlük Hatırlatma): sıradaki hatırlatma (tam saat / gecikebilir), tam saat ve bildirim izni, son çalışma zamanı ve sonucu (gösterildi / bugün kayıt girildiği için atlandı / gösterilemedi: neden).
- R8 kod küçültme açıldı (Play Console "DEX kodu optimizasyonu" uyarısı). 1.1.0 (22) derlemesindeki açılış çökmesinin sebebi (reklam kütüphanesinin kullandığı WorkManager/Room sınıflarının silinmesi) koruma kuralları ve güncel WorkManager ile giderildi.
- Her derlemede release APK emülatörde açılış, arka plandan dönüş ve kapatıp yeniden açma adımlarıyla test ediliyor; web-Android köprü metotları dexdump ile doğrulanıyor.

----- Önceki sürüm -----

Puantaj 1.2.0 (24)

Google Play "Bu sürümdeki yenilikler" metni (Türkçe, 500 karakter sınırı, 263 karakter):

Yeni: Hesap dökümünü WhatsApp ile gönderme, gerçek Excel (.xlsx) çıktı, logolu antetli PDF ve imza alanları, ay kapatma (kapalı ayda kayıt değişmez), Pazar ve resmi tatil için yevmiye çarpanı, günlük puantaj hatırlatma bildirimi. Resmi tatiller takvimde işaretli.

Ayrıntılar:
- WhatsApp ile gönder: kurumsalda rapor ve "Kalan Ödemeler" satırındaki 📤 düğmesi, bireyselde ödeme kartındaki "WhatsApp ile Gönder" çalışanın gün, hak ediş, ödenen ve kalan özetini paylaşır.
- Excel: CSV yerine gerçek .xlsx dosyası (biçimli başlık, TL sütunları, TOPLAM satırı; kurumsalda "Puantaj" ve "Ekipler" sayfaları).
- Antetli PDF: Ayarlar > Rapor Antedi'nden logo, adres/telefon, Hazırlayan ve Onaylayan adı; PDF'de imza alanları.
- Ay kapatma: Raporlar > Aylık ekranında "Ayı Kapat"; bireyselde ödeme kartında. Kapalı ayda puantaj, mesai ve ödemeler değiştirilemez, istenince yeniden açılır.
- Pazar / resmi tatil ücreti: Ayarlar'dan Pazar ve resmi tatil çarpanı (ör. 1,5 veya 2) ve ek tatil günleri. Varsayılan 1 (önceki hesap değişmez). Resmi tatiller 2025-2027 dini bayramları dahil takvimde gösterilir.
- Günlük hatırlatma: Ayarlar'dan açılır, saat seçilir. O gün kayıt girilmediyse bildirim gelir; telefon yeniden başlayınca da çalışır. Android 13+ bildirim izni ister.

Ücretli özellikler (değişmedi): ücretsiz sürümde 3 şantiye / 3 ekip / 3 çalışan; Excel ve PDF dışa aktarma PRO.

Teknik: yeni izinler POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED ve SCHEDULE_EXACT_ALARM ("Alarmlar ve hatırlatıcılar"; kullanıcının seçtiği saatte hatırlatma için, kullanıcı izin vermezse bildirim gecikebilir). Her derlemede release APK emülatörde açılıp çökme kontrol ediliyor.
R8 çökmesinin sebebi bulundu (WorkManager/Room sınıfları siliniyor); R8 hâlâ kapalı.

----- Önceki sürüm -----

Puantaj 1.1.0 (23)

Google Play "Bu sürümdeki yenilikler" metni (Türkçe, 500 karakter sınırı):

Yeni: Fazla mesai saati ve ücreti, çalışan düzenleme, geçmiş ay ve tarih aralığı raporları, raporlarda hak ediş / ödenen / kalan tutarlar, prim ve kesinti kaydı, ödeme tarihi seçme ve ödeme silme, "Önceki Günü Kopyala" ve "Hepsini Çalıştı Yap". Bireysel bölüme aylık Excel ve PDF rapor eklendi. Yedek almayı unutanlara hatırlatma eklendi. İşaretlenmemiş günler artık "Çalıştı" görünmüyor.

Ayrıntılar:

Kurumsal
- Çalışan düzenleme: ad, görev, telefon, yevmiye, mesai ücreti ve ekip sonradan değiştirilebiliyor (önceden yalnızca silip yeniden eklenebiliyordu ve bu ödemeleri de siliyordu).
- Fazla mesai: ekip ekranında her çalışana o gün için mesai saati girilebiliyor. Saat ücreti çalışan bilgisinden alınır; boşsa yevmiye ÷ 8 × 1,5 kullanılır.
- Raporlar: Günlük / Haftalık / Aylık / Tarih Aralığı. Oklarla önceki dönemlere gidilebiliyor, ay veya tarih seçilebiliyor.
- Raporlarda gün, mesai, hak ediş, ödenen ve fark; ekip ve şantiye toplamlarıyla. Excel/CSV ve PDF çıktılarında toplam satırı var.
- Ödemeler: tarih seçilebiliyor; "Prim / Ek ödeme" (hak edişe eklenir) ve "Kesinti" (hak edişten düşülür) türleri eklendi; ödeme kaydı silinebiliyor.
- "Önceki Günü Kopyala": dünkü işaretleri, bu gün henüz işaretlenmemiş çalışanlara kopyalar.
- İşaretlenmemiş gün "İşaretlenmedi" olarak gösteriliyor; "Hepsini Çalıştı Yap" ile tek dokunuşta işaretlenebiliyor; seçili duruma tekrar dokunmak işareti kaldırıyor.

Bireysel
- Seçili çalışanın ayı için Excel/CSV ve PDF rapor (gün gün durum, saat, not; hak edilen, alınan, kalan).

Genel
- Yedek hatırlatması: son yedekten 14 gün sonra (hiç yedek yoksa ilk kullanımdan 7 gün sonra) altta küçük bir uyarı çıkar. "Sonra" 3 gün erteler.
- Kayıtlı veriler korunarak yeni veri sürümüne otomatik geçiliyor.
- Açılışta gereksiz reklam sayımı düzeltildi.

Ücretli özellikler (değişmedi):
- Ücretsiz sürümde kurumsalda 3 şantiye, 3 ekip, 3 çalışan; bireyselde 3 şantiye, 3 çalışan.
- Excel/CSV ve PDF dışa aktarma PRO özelliğidir (bireysel rapor dahil). Rapor ekranını görüntülemek ücretsizdir.

Teknik (1.1.0 / 23):
- 22 numaralı derlemede açılan R8 ve androidx.fragment güncellemesi telefonda çökmeye yol açtı; ikisi de geri alındı.
  Derleme ayarları 21 numaralı (telefonda denenmiş) derlemeyle aynı. R8 kuralları proguard-rules.pro'da duruyor; çökme sebebi bulununca tekrar açılacak.
