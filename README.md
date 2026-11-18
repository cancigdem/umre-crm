# Umre CRM ve Operasyon Yönetim Sistemi

Umre acenteleri için merkezi yolcu kaydı, odalama, uçuş, finans, CRM ve operasyon yönetimi.
Eski "Umre Takip Sistemi" projesinin işe yarayan güvenlik ve finans kurallarından yararlanılarak **ayrı bir proje** olarak geliştirilmektedir.

- **Sunucu:** Node.js (22.16 veya üstü, önerilen güncel LTS) — dış paket yok
- **Pasaport tarama:** tesseract.js 7 (tarayıcıda, yerel dosyalardan)
- **Veritabanı:** Node'un yerleşik SQLite'ı (`data/umre-crm.db`)
- **Arayüz:** HTML, CSS, saf JavaScript (ES modülleri) — derleme adımı yok

## Çalıştırma

```
npm start            # http://localhost:3000
npm test             # testler (geçici klasörde; gerçek veriye dokunmaz)
```

İlk açılışta terminale **yönetici kullanıcı adı ve geçici şifre** bir kez yazılır. İlk girişte yeni şifre belirlemeniz istenir.
Geliştirmede sahte (demo) yolcu ve tur verileri otomatik yüklenir (`DEMO_VERI=0` ile kapatılır).

| Komut | Ne yapar |
|---|---|
| `npm run gelistir` | Kod değiştikçe sunucuyu yeniden başlatır |
| `npm run anahtar-uret` | Canlı ortam için veri anahtarı üretir |
| `npm run kullanici -- ekle ayse personel "Ayşe Y."` | Kullanıcı ekler (geçici şifre verir) |
| `npm run kullanici -- sifirla ayse` | Şifre sıfırlar (geçici şifre verir) |
| `npm run yedek-al` | Şifreli yedek alır |
| `npm run geri-yukle -- <dosya>` | Yedeği geri yükler (önce sunucuyu durdurun) |
| `npm run sifirla -- --evet` | Veritabanını siler (önce yedek alır; canlıda çalışmaz) |

## Veri anahtarı (önemli)

Pasaport numarası gibi hassas alanlar ve yedekler **AES-256-GCM** ile şifrelenir. Anahtar:
- Canlı ortamda `.env` içindeki `VERI_ANAHTARI` (zorunlu),
- Geliştirmede yoksa otomatik oluşturulan `anahtar/veri.key` dosyasıdır.

**Anahtar kaybolursa şifreli alanlar ve yedekler açılamaz.** Anahtarı yedeklerden ayrı, güvenli bir yerde saklayın. `anahtar/` ve `data/` klasörleri git'e eklenmez.

## Güvenlik özeti

- Roller: **Yönetici** (her şey) ve **Personel** (operasyon ve CRM; kullanıcı, yedek, ayar ve işlem geçmişi ekranlarına erişemez)
- Şifreler scrypt ile özetlenir; en az 10 karakter, harf + rakam. Yeni hesaplar geçici şifreyle açılır, ilk girişte değiştirilir.
- Oturum çerezi tarayıcı betiklerine kapalıdır (HttpOnly, SameSite=Strict); veritabanında yalnızca özeti tutulur. 12 saat en uzun, 2 saat hareketsizlikte kapanır.
- 15 dakikada 5 hatalı girişte geçici kilit. Başka sitelerden gelen yazma istekleri reddedilir. Sıkı içerik güvenlik politikası (CSP).
- **İşlem geçmişi** değiştirilemez ve silinemez (veritabanı tetikleyicisi).
- **Pasaport no** listelerde ve yolcu kartında maskeli görünür (`DM1****14`); tamamı "Göster" ile açılır ve bu işlem kayda geçer. Yolcu kartını açmak da kaydedilir.
- **Mükerrer kayıt:** aynı pasaport kesin engellenir; aynı ad + soyad + doğum tarihi veya telefon için uyarı verilir, personel onayıyla devam edilir.
- **KVKK:** saklama süresi dolan yolcular Ayarlar › KVKK'da listelenir; yönetici anonimleştirir (mali kayıtlar kişiye bağlanmadan korunur).
- **Tahsilat** silinemez, tutarı değiştirilemez; yalnızca nedeni yazılarak iptal edilir.
- **Şifreli otomatik yedek**: alınan her yedek açılıp bütünlüğü doğrulanır.

## Pasaport tarama (MRZ)

**Yolcular › Pasaport tara** veya yolcu formundaki **Pasaporttan doldur** düğmesiyle açılır. Kamera ya da fotoğraf/görsel kullanılabilir.

- Görüntü **yalnızca tarayıcıda** işlenir; sunucuya gönderilmez ve saklanmaz. Yazı tanıma (tesseract.js) `public/vendor/tesseract` içinde projeyle gelir, internetten yüklenmez.
- Pasaportun alttaki iki satırı (MRZ) okunur. Ad, soyad, doğum tarihi, cinsiyet, pasaport no, uyruk, veren ülke ve geçerlilik tarihi forma aktarılmadan önce **kontrol ekranında** gösterilir. Satırlar elle düzeltilebilir.
- **Kontrol haneleri** (ICAO 9303) ile doğrulanır. Tahmin yapılmaz: kontrol hanesi tutmayan alan kırmızı işaretlenir, personel pasaporttan kontrol eder. Görüntü birkaç farklı biçimde okunur, her alan doğrulanan okumadan alınır.
- MRZ'de Türkçe karakter yoktur (Ş→S, İ→I…). Yeni kayıtta ad/soyad pasaporttaki yazılışa göre düzeltilmelidir; düzenlemede mevcut ad/soyad ezilmez, farklıysa uyarı verilir.
- Aynı pasaport zaten kayıtlıysa tarama sonrası form hemen uyarır, sunucu da kaydı reddeder.
- Kamera yalnızca güvenli bağlantıda (https veya bu bilgisayarda `localhost`) açılır. Telefonda “Fotoğraf / görsel seç” kamerayı açar.
- Okuma başarısı fotoğraf kalitesine bağlıdır: düz, net, parlamasız ve MRZ satırları kadrajı dolduracak şekilde çekin.

## Turlar ve operasyon

- **Turlar** ekranı: tur oluşturma/düzenleme, kontenjan, oda tipine göre kişi başı fiyat (yalnızca yönetici). Fiyat değişikliği mevcut kayıtları etkilemez.
- **Operasyon** ekranı üstten seçilen turla çalışır (aynı ekran tekrarlanmaz):
  - *Tur Yolcuları*: yolcu ekleme (kayıtlı yolcu aranıp seçilir, bilgisi yeniden girilmez), oda tipi, ödeme şekli (peşin / taksitli / Albaraka), ön kayıt / kesin kayıt, toplu kafile ataması, iptal ve yeniden etkinleştirme.
  - *Kafile · Rehber · Otobüs*: kafileler ve rehberleri, rehber listesi, otobüs/transfer kayıtları (kapasite uyarısıyla).
- Tura kayıtta evrak listesi ve vize/Nusuk satırı otomatik açılır; Albaraka seçilirse elle takip edilen finansman kaydı açılır.
- Engellenenler: aynı yolcunun aynı tura ikinci kaydı, tarihleri çakışan iki tur, kontenjan aşımı, satışa kapalı oda tipi, anonimleştirilmiş yolcu, personelin liste dışı fiyat girmesi.
- İptal edilen kayıt oda ve uçuş listelerinden çıkar; ödemeler silinmez.

## Otel ve odalama

- **Operasyon › Otel ve Odalama**: tur için Mekke ve Medine konaklamaları (otel, giriş/çıkış) ayrı sekmelerdedir. Otel tanımları “Oteller” düğmesinden yönetilir.
- Personel soldaki “Odası belirlenmemiş” listesinden kişileri seçer ve **2'li / 3'lü / 4'lü oda yap** der; seçilenler mevcut bir odanın boş yerine de eklenebilir. **Oda numarası yoktur** (isteğe bağlı etiket, ör. “Kaya ailesi”).
- Engellenenler: kapasiteden fazla kişi, aynı otelde bir kişinin iki odada olması, başka turun veya iptal edilmiş kaydın yolcusu, odada kişi varken oda tipini küçültme.
- Uyarı + onay: yolcunun kayıttaki oda tipinden farklı odaya konması, kadın-erkek aynı oda (aile olabilir). Onaylanan uyarılar işlem geçmişine yazılır.
- **Diğer otelden kopyala**: Mekke düzeni tek tıkla Medine'ye aktarılır.
- **Excel / PDF**: otel, tur, giriş/çıkış, oda tipi ve aynı odadakilerin adları; her otel ayrı sayfa. Dosyalar tarayıcıda üretilir; dışa aktarma işlem geçmişine yazılır. PDF için yerel pdfmake 0.2.23 (`public/vendor/pdfmake`).

## Uçuş operasyonu

- **Operasyon › Uçuş**: gidiş ve dönüş uçuşları ayrı sütunlarda; havayolu, uçuş no (TK 3691 biçimine getirilir), kalkış/varış havalimanı kodu, tarih, saatler, grup PNR. **Kapı (gate) alanı yoktur.**
- Uçuş eklerken “bu yönde uçuşu olmayan tüm yolcuları ekle” seçeneği; tablodan yolcu başına gidiş/dönüş seçimi; toplu atama; aktarmalı (iki uçuşlu) yolculuk; yolcuya özel PNR.
- **Uçuş listesi Excel / PDF**: sıra, soyadı, adı, cinsiyet, doğum tarihi, uyruk, pasaport no, pasaport bitiş, PNR. Pasaport numaraları istenirse tam yazılır (havayolu için); bu durum işlem geçmişine kaydedilir, aksi hâlde maskelidir.
- Tüm kişi listeleri Türkçe alfabeye göre sıralanır.

## Finans ve Albaraka

- **Finans** ekranı: tur bazında borç listesi (borçlu, vadesi geçen, Albaraka, iade/fazla ödeme, ödendi), para birimine göre toplamlar, Excel çıktısı.
- **Ödeme kartı** (`#/finans/<kayıt>`): tutar / ödenen / kalan; tahsilat ve iade geçmişi; makbuz PDF (bilgi amaçlı, resmî mali belge değildir).
- Kalan borç **yalnızca geçerli tahsilat ve iadelerden** hesaplanır. Taksit planı vade ve hatırlatma içindir; ödemeler vade sırasıyla taksitlere dağıtılarak gösterilir (ödendi / kısmi / gecikti).
- **Peşin** ödemede taksit planı ve finansman alanları gösterilmez. **Taksitli** ödemede plan (hızlı oluşturma ile) yapılır; toplam tur fiyatına eşit olmalıdır.
- Tahsilat: makbuz no (TAH-YY-NNNN), kalan borçtan fazla olamaz, ileri tarih olamaz, çift tıklamada ikinci kayıt oluşmaz. **Döviz**: alınan tutar, para birimi ve kur ayrı saklanır; borçtan karşılığı düşer.
- **İptal** ve **iade** yalnızca yönetici; nedeni zorunlu. Tahsilat silinmez (veritabanı da engeller); iptal kaydı görünür kalır. Ödenen tutarı eksiye düşürecek iptal engellenir.
- **Albaraka**: banka bağlantısı yoktur; durum adımları personelce elle girilir ve ekranda “Elle girilen bilgi” olarak gösterilir. Banka onayı borcu düşürmez; bankadan şirket hesabına geçen tutar “Albaraka” yöntemiyle tahsilat olarak kaydedilir (onay girilmeden seçilemez). Kalan borç varken “Tamamlandı” seçilemez. Her değişiklik geçmişte görünür.

## Evrak, vize, Nusuk ve uyarılar

- **Operasyon › Evrak · Vize · Nusuk**: satırlar yolcular, sütunlar evrak türleri. Durum hücreden değişir: eksik → teslim alındı → kontrol edildi, ya da reddedildi (neden zorunlu). Teslim ve kontrol tarihleri kendiliğinden yazılır. Seçilen yolcular için toplu işaretleme; Excel çıktısı.
- **Vize**: bekliyor / başvuruldu / onaylandı / reddedildi; başvuru ve onay tarihleri kurala uyar. Vize numarası şifreli saklanır, maskeli görünür; açıkça görüntülemek kayda geçer. **Nusuk**: bekliyor / kayıtlı / hatalı (hata nedeni zorunlu).
- **Ayarlar › Evrak türleri** (yönetici): tür ekleme, zorunlu/isteğe bağlı, pasif yapma. Yeni tür devam eden turların yolcularına “eksik” olarak eklenir; pasif türün geçmiş kayıtları silinmez.
- **Operasyon › Uyarılar**: turdaki tüm eksikler tek listede — pasaport (yok / süresi dolmuş / dönüşten sonra 6 aydan az), eksik ve reddedilen evrak, vize, Nusuk, kalan borç ve geciken taksit, Albaraka, uçuş ve oda ataması, konaklama/uçuş/otobüs tanımı, rehbersiz kafile, ön kayıt, telefon ve mesaj izni. Kritik / uyarı / bilgi olarak sıralanır; hareket tarihi yaklaştıkça kendiliğinden kritikleşir. Her uyarı ilgili ekrana bağlanır; konuya veya yolcuya göre gruplanır.

## Mesajlar ve memnuniyet anketi

- **Gerçek WhatsApp/SMS bağlantısı yoktur.** Zamanı gelen mesajlar **taslak** olarak hazırlanır (her 30 dakikada ve “Şimdi kontrol et” ile). Personel “WhatsApp'ta aç” ile kendi WhatsApp'ını hazır metinle açar (wa.me), gönderir ve **Gönderildi ✓** ile işaretler. SMS ve e-posta için de telefonun/bilgisayarın kendi uygulaması açılır.
- Otomatik kurallar (her tur kaydı için bir kez):
  - Evrak hatırlatması: evrak son teslim tarihinden 7 gün önce, zorunlu evrakı eksik olana
  - Hareket hatırlatması: yola çıkıştan 2 gün önce (buluşma yeri ve saati ile)
  - **Teşekkür: dönüşten 1 gün sonra**
  - **Memnuniyet anketi + Google yorum daveti: dönüşten 3 gün sonra**
  - Dönüşten 7 gün sonra mesaj **yoktur**.
- Mesaj izni olmayan, iptal edilmiş veya anonimleştirilmiş yolcuya taslak hazırlanmaz; izni sonradan kalkarsa “gönderildi” işaretlenemez. Kurulumdan önce dönmüş eski turlar için geriye dönük toplu mesaj üretilmez.
- **Tura duyuru**: bir turun izinli yolcularına yer tutuculu ({ad}, {tur}, {bulusma}…) taslak hazırlar.
- **Anket sayfası** `/anket/KOD`: giriş gerektirmez, yolcuya özel 10 karakterlik koddur, bir kez yanıtlanır; yalnızca adın ilk kelimesini ve tur adını gösterir; istek sınırı vardır. 1–3 puan “aranacak” olarak takibe düşer.
- **Tarafsız Google yorum daveti**: anket yanıtından sonra puana bakılmaksızın herkese aynı şekilde gösterilir; şablonda “memnun kaldıysanız / 5 yıldız” gibi taraflı ifadeler kabul edilmez. Google adresi Ayarlar › Genel'den girilir; boşsa davet cümlesi mesajdan çıkarılır.
- Yolcuların anket bağlantısını açabilmesi için sistemin internette (https) yayında olması ve `SITE_ADRESI`'nin bu adres olması gerekir.

## Raporlar

- **Raporlar** ekranı: tur seçilir; doluluk, tahsil oranı, evrakı eksik yolcu ve memnuniyet özeti görünür.
- Tur bazında altı rapor, ayrı ayrı veya **tümü tek dosyada** Excel (her bölüm ayrı sayfa) ve PDF olarak alınır: tur özeti (yolcu profili, oda/ödeme dağılımı, konaklama, uçuş, kafileler, finans, memnuniyet), yolcu listesi (oda arkadaşları ve uçuşlarla), finans (yolcu bazında borç, yöntem dağılımı, tahsilat hareketleri), evrak/vize/Nusuk, memnuniyet (yorumlar isimsiz), otobüs ve transfer planı.
- Odalama ve uçuş listeleri kendi ekranlarından alınır (otel ve havayoluna gönderilen listeler).
- **Turlar arası genel özet**: seçilen tarih aralığındaki turların yolcu, satış, tahsilat, kalan borç ve memnuniyet toplamları; Excel.
- Raporlarda pasaport numarası yer almaz; dışa aktarılan her rapor işlem geçmişine yazılır. Finans rakamları Finans ekranıyla aynı hesaptan gelir (testle doğrulanır).

## Veri modeli kuralları

- Yolcu **bir kez** kaydedilir (`yolcular`). Her tur için yalnızca bir **tur kaydı** açılır (`tur_kayitlari`); odalama, uçuş, evrak, vize/Nusuk, ödeme ve mesajlar buna bağlıdır.
- Mekke ve Medine konaklamaları ayrıdır; 2/3/4 kişilik **oda grupları** vardır. **Oda numarası alanı yoktur.** Kapasite ve aynı yolcunun tekrar yerleştirilmesi veritabanında engellenir.
- Gidiş ve dönüş uçuşları ayrı kayıtlardır. **Kapı (gate) alanı yoktur.**
- Albaraka kayıtlarının veri kaynağı yalnızca **"manuel"** olabilir; banka bağlantısı varmış gibi gösterilmez.
- Dönüş sonrası yalnızca 1. gün teşekkür ve 3. gün anket + tarafsız Google yorum daveti vardır; 7. gün mesajı yoktur.

## Geliştirme aşamaları

| # | Aşama | Durum |
|---|---|---|
| 0 | İskelet, güvenlik çekirdeği, şema, şifreli yedek, demo veri | ✅ Tamam |
| 1 | Merkezi yolcu ve CRM kartı, görüşme, talep, KVKK anonimleştirme | ✅ Tamam |
| 2 | Pasaport MRZ tarama (kamera / görsel, kontrol ekranı) | ✅ Tamam |
| 3 | Tur, tura kayıt, kafile, rehber, otobüs | ✅ Tamam |
| 4 | Otel ve odalama (Mekke/Medine ayrı, Excel/PDF) | ✅ Tamam |
| 5 | Uçuş (gidiş/dönüş ayrı, PNR, Excel/PDF) | ✅ Tamam |
| 6 | Finans: tahsilat, iade, taksit planı, döviz, Albaraka (elle takip), makbuz | ✅ Tamam |
| 7 | Evrak, vize, Nusuk, uyarı merkezi | ✅ Tamam |
| 8 | Otomatik mesaj taslakları, elle gönderim, memnuniyet anketi | ✅ Tamam |
| 9 | Raporlar (tur bazında Excel/PDF, turlar arası özet) | ✅ Tamam |
| 10 | Sistem analizi dokümanları (docs/Umre-CRM-Sistem-Analizi.pptx) | ✅ |

## Klasör yapısı

```
server.js               Sunucu: statik dosyalar, API, güvenlik başlıkları
src/
  db.js                 Veritabanı bağlantısı, ayarlar, numaralar, işlem geçmişi
  sema.js               Tüm tablolar ve kurallar (sürümlü göçler)
  sifreleme.js          Alan ve yedek şifreleme (AES-256-GCM, HMAC)
  guvenlik.js           Şifre, oturum, giriş sınırı, çerez
  yedek.js              Şifreli yedekleme ve doğrulama
  demo.js               Sahte demo verileri
  yonlendirici.js       Küçük API yönlendiricisi
  yolcu.js              Yolcu doğrulama, mükerrer kontrolü, ödeme özeti (tüm modüller kullanır)
  rotalar/              API uçları (oturum, yönetim, panel, yolcular/CRM)
public/                 Arayüz (index.html, css, js/sayfalar, js/mrz.js, js/pasaport-tara.js)
public/vendor/tesseract Yerel yazı tanıma dosyaları (Apache-2.0, ~14 MB)
public/vendor/pdfmake   Yerel PDF üretici (MIT, ~2 MB)
scripts/                Komut satırı araçları
test/                   Otomatik testler
```

**KVKK notu:** Sistem kişisel veri işler. Gerçek kullanımdan önce aydınlatma metni, açık rıza ve VERBİS yükümlülükleri için hukuki destek alınmalıdır.
