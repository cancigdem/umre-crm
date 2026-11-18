// ============================================================
//  VERİTABANI ŞEMASI (sürümlü göçler)
//  Her göç bir kez çalışır; sürüm PRAGMA user_version'da tutulur.
//  Var olan göçler DEĞİŞTİRİLMEZ, yeni değişiklik yeni göç olarak eklenir.
//
//  Temel kural: yolcu BİR KEZ kaydedilir (yolcular). Her tur için yalnızca bir
//  "tur kaydı" açılır (tur_kayitlari). Odalama, uçuş, evrak, vize, ödeme ve
//  mesajların tamamı bu tur kaydına bağlanır; yolcu bilgisi hiçbir yerde tekrar yazılmaz.
// ============================================================

const GOCLER = [
  // ---------------------------------------------------------- 1: ilk şema
  `
  -- ===== Kullanıcılar ve güvenlik =====
  CREATE TABLE kullanicilar (
    id INTEGER PRIMARY KEY,
    kullanici_adi TEXT NOT NULL UNIQUE COLLATE NOCASE,
    sifre_ozet TEXT NOT NULL,
    ad_soyad TEXT NOT NULL,
    eposta TEXT UNIQUE COLLATE NOCASE,
    rol TEXT NOT NULL CHECK (rol IN ('yonetici', 'personel')),
    aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
    sifre_degisim TEXT,
    sifre_degismeli INTEGER NOT NULL DEFAULT 0 CHECK (sifre_degismeli IN (0, 1)),
    son_giris TEXT,
    olusturma TEXT NOT NULL
  );

  CREATE TABLE oturumlar (
    token_ozet TEXT PRIMARY KEY,
    kullanici_id INTEGER NOT NULL REFERENCES kullanicilar(id) ON DELETE CASCADE,
    olusturma INTEGER NOT NULL,      -- ms
    son_erisim INTEGER NOT NULL,     -- ms
    ip TEXT,
    tarayici TEXT
  );
  CREATE INDEX oturumlar_kullanici ON oturumlar(kullanici_id);

  -- İşlem geçmişi yalnızca eklenir; değiştirilemez ve silinemez (tetikleyiciler aşağıda)
  CREATE TABLE islem_gecmisi (
    id INTEGER PRIMARY KEY,
    zaman TEXT NOT NULL,
    kullanici_id INTEGER,
    kullanici_adi TEXT NOT NULL,
    islem TEXT NOT NULL,
    varlik TEXT,
    varlik_id INTEGER,
    yolcu_id INTEGER,
    ozet TEXT,
    ip TEXT
  );
  CREATE INDEX islem_gecmisi_zaman ON islem_gecmisi(zaman);
  CREATE INDEX islem_gecmisi_yolcu ON islem_gecmisi(yolcu_id);
  CREATE TRIGGER islem_gecmisi_degismez BEFORE UPDATE ON islem_gecmisi
    BEGIN SELECT RAISE(ABORT, 'İşlem geçmişi değiştirilemez'); END;
  CREATE TRIGGER islem_gecmisi_silinmez BEFORE DELETE ON islem_gecmisi
    BEGIN SELECT RAISE(ABORT, 'İşlem geçmişi silinemez'); END;

  CREATE TABLE ayarlar (anahtar TEXT PRIMARY KEY, deger TEXT);

  -- ===== Merkezi yolcu kaydı =====
  CREATE TABLE yolcular (
    id INTEGER PRIMARY KEY,
    kayit_no TEXT NOT NULL UNIQUE,                 -- YLC-26-0001
    ad TEXT NOT NULL,
    soyad TEXT NOT NULL,
    cinsiyet TEXT CHECK (cinsiyet IN ('E', 'K')),
    dogum_tarihi TEXT,
    uyruk TEXT,                                    -- ISO 3166 üç harf (TUR)
    telefon TEXT,
    eposta TEXT,
    adres TEXT,
    acil_ad TEXT,
    acil_yakinlik TEXT,
    acil_tel TEXT,
    pasaport_no_sifreli TEXT,                      -- AES-256-GCM
    pasaport_ozet TEXT UNIQUE,                     -- HMAC: mükerrer kayıt engeli
    pasaport_ulke TEXT,
    pasaport_bitis TEXT,
    iletisim_izni INTEGER NOT NULL DEFAULT 0 CHECK (iletisim_izni IN (0, 1)),
    iletisim_izin_tarihi TEXT,
    kvkk_onay_tarihi TEXT,
    notlar TEXT,
    demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0, 1)),
    anonim_tarihi TEXT,
    olusturma TEXT NOT NULL,
    guncelleme TEXT
  );
  CREATE INDEX yolcular_ad ON yolcular(soyad, ad);
  CREATE INDEX yolcular_telefon ON yolcular(telefon);

  -- ===== Tanımlar =====
  CREATE TABLE rehberler (
    id INTEGER PRIMARY KEY,
    ad_soyad TEXT NOT NULL,
    telefon TEXT,
    diller TEXT,
    notlar TEXT,
    aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1))
  );

  CREATE TABLE oteller (
    id INTEGER PRIMARY KEY,
    ad TEXT NOT NULL,
    sehir TEXT NOT NULL CHECK (sehir IN ('mekke', 'medine')),
    adres TEXT,
    telefon TEXT,
    harem_mesafe TEXT,
    aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
    UNIQUE (ad, sehir)
  );

  CREATE TABLE evrak_turleri (
    kod TEXT PRIMARY KEY,
    ad TEXT NOT NULL,
    zorunlu INTEGER NOT NULL DEFAULT 1 CHECK (zorunlu IN (0, 1)),
    sira INTEGER NOT NULL DEFAULT 0,
    aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1))
  );

  -- ===== Tur ve kafile =====
  CREATE TABLE turlar (
    id INTEGER PRIMARY KEY,
    kod TEXT NOT NULL UNIQUE,                      -- TR-2027-01
    ad TEXT NOT NULL,
    baslangic TEXT NOT NULL,
    bitis TEXT NOT NULL,
    kapasite INTEGER NOT NULL DEFAULT 45 CHECK (kapasite > 0),
    durum TEXT NOT NULL DEFAULT 'planlama'
      CHECK (durum IN ('planlama', 'satista', 'hazirlik', 'yolda', 'tamamlandi', 'iptal')),
    evrak_son_teslim TEXT,
    bulusma_yeri TEXT,
    bulusma_saati TEXT,
    notlar TEXT,
    demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0, 1)),
    olusturma TEXT NOT NULL,
    CHECK (bitis >= baslangic)
  );

  CREATE TABLE tur_fiyatlari (
    tur_id INTEGER NOT NULL REFERENCES turlar(id) ON DELETE CASCADE,
    oda_tipi INTEGER NOT NULL CHECK (oda_tipi IN (2, 3, 4)),
    fiyat REAL NOT NULL CHECK (fiyat >= 0),
    para_birimi TEXT NOT NULL DEFAULT 'TRY' CHECK (para_birimi IN ('TRY', 'USD', 'EUR', 'SAR')),
    PRIMARY KEY (tur_id, oda_tipi)
  );

  CREATE TABLE kafileler (
    id INTEGER PRIMARY KEY,
    tur_id INTEGER NOT NULL REFERENCES turlar(id) ON DELETE CASCADE,
    ad TEXT NOT NULL,
    rehber_id INTEGER REFERENCES rehberler(id) ON DELETE SET NULL,
    notlar TEXT,
    UNIQUE (tur_id, ad)
  );

  -- Otobüs / transfer
  CREATE TABLE transferler (
    id INTEGER PRIMARY KEY,
    tur_id INTEGER NOT NULL REFERENCES turlar(id) ON DELETE CASCADE,
    kafile_id INTEGER REFERENCES kafileler(id) ON DELETE SET NULL,
    guzergah TEXT NOT NULL,                        -- ör. Cidde Havalimanı → Mekke otel
    tarih TEXT NOT NULL,
    saat TEXT,
    firma TEXT,
    arac_plaka TEXT,
    sofor_ad TEXT,
    sofor_tel TEXT,
    kapasite INTEGER,
    notlar TEXT
  );

  -- ===== Tur kaydı: yolcu ile tur arasındaki tek bağ =====
  CREATE TABLE tur_kayitlari (
    id INTEGER PRIMARY KEY,
    yolcu_id INTEGER NOT NULL REFERENCES yolcular(id) ON DELETE RESTRICT,
    tur_id INTEGER NOT NULL REFERENCES turlar(id) ON DELETE RESTRICT,
    kafile_id INTEGER REFERENCES kafileler(id) ON DELETE SET NULL,
    oda_tipi INTEGER NOT NULL CHECK (oda_tipi IN (2, 3, 4)),
    fiyat REAL NOT NULL CHECK (fiyat >= 0),
    para_birimi TEXT NOT NULL DEFAULT 'TRY' CHECK (para_birimi IN ('TRY', 'USD', 'EUR', 'SAR')),
    odeme_turu TEXT NOT NULL DEFAULT 'pesin' CHECK (odeme_turu IN ('pesin', 'taksit', 'albaraka')),
    durum TEXT NOT NULL DEFAULT 'on_kayit' CHECK (durum IN ('on_kayit', 'kesin', 'iptal')),
    iptal_nedeni TEXT,
    beraber_tercih TEXT,                           -- "eşiyle aynı odada" gibi serbest not
    kayit_tarihi TEXT NOT NULL,
    notlar TEXT,
    olusturan TEXT,
    UNIQUE (yolcu_id, tur_id)
  );
  CREATE INDEX tur_kayitlari_tur ON tur_kayitlari(tur_id);

  -- ===== Konaklama ve odalama (ODA NUMARASI YOKTUR) =====
  CREATE TABLE konaklamalar (
    id INTEGER PRIMARY KEY,
    tur_id INTEGER NOT NULL REFERENCES turlar(id) ON DELETE CASCADE,
    sehir TEXT NOT NULL CHECK (sehir IN ('mekke', 'medine')),
    otel_id INTEGER NOT NULL REFERENCES oteller(id) ON DELETE RESTRICT,
    giris TEXT NOT NULL,
    cikis TEXT NOT NULL,
    CHECK (cikis >= giris),
    UNIQUE (tur_id, sehir, otel_id)
  );

  CREATE TABLE oda_gruplari (
    id INTEGER PRIMARY KEY,
    konaklama_id INTEGER NOT NULL REFERENCES konaklamalar(id) ON DELETE CASCADE,
    tip INTEGER NOT NULL CHECK (tip IN (2, 3, 4)),  -- kişi sayısı
    etiket TEXT,                                    -- ör. "Aile Kaya" (numara değil)
    notlar TEXT
  );

  CREATE TABLE oda_yerlesimleri (
    id INTEGER PRIMARY KEY,
    oda_grubu_id INTEGER NOT NULL REFERENCES oda_gruplari(id) ON DELETE CASCADE,
    konaklama_id INTEGER NOT NULL REFERENCES konaklamalar(id) ON DELETE CASCADE,
    tur_kayit_id INTEGER NOT NULL REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    UNIQUE (konaklama_id, tur_kayit_id)            -- bir konaklamada bir yolcu yalnızca bir odada
  );
  CREATE TRIGGER oda_yerlesim_kontrol BEFORE INSERT ON oda_yerlesimleri
  BEGIN
    SELECT RAISE(ABORT, 'Oda grubu bu konaklamaya ait değil')
      WHERE (SELECT konaklama_id FROM oda_gruplari WHERE id = NEW.oda_grubu_id) IS NOT NEW.konaklama_id;
    SELECT RAISE(ABORT, 'Yolcu bu tura kayıtlı değil')
      WHERE (SELECT tur_id FROM tur_kayitlari WHERE id = NEW.tur_kayit_id)
         IS NOT (SELECT tur_id FROM konaklamalar WHERE id = NEW.konaklama_id);
    SELECT RAISE(ABORT, 'Oda kapasitesi dolu')
      WHERE (SELECT COUNT(*) FROM oda_yerlesimleri WHERE oda_grubu_id = NEW.oda_grubu_id)
         >= (SELECT tip FROM oda_gruplari WHERE id = NEW.oda_grubu_id);
  END;
  CREATE TRIGGER oda_yerlesim_degismez BEFORE UPDATE ON oda_yerlesimleri
    BEGIN SELECT RAISE(ABORT, 'Yerleşim güncellenmez; silip yeniden ekleyin'); END;
  CREATE TRIGGER oda_tipi_kucultme BEFORE UPDATE OF tip ON oda_gruplari
  BEGIN
    SELECT RAISE(ABORT, 'Odadaki kişi sayısı yeni kapasiteden fazla')
      WHERE (SELECT COUNT(*) FROM oda_yerlesimleri WHERE oda_grubu_id = NEW.id) > NEW.tip;
  END;

  -- ===== Uçuş (KAPI / GATE ALANI YOKTUR) =====
  CREATE TABLE ucuslar (
    id INTEGER PRIMARY KEY,
    tur_id INTEGER NOT NULL REFERENCES turlar(id) ON DELETE CASCADE,
    yon TEXT NOT NULL CHECK (yon IN ('gidis', 'donus')),
    havayolu TEXT NOT NULL,
    ucus_no TEXT NOT NULL,
    pnr TEXT,
    kalkis_yeri TEXT NOT NULL,                     -- IATA kodu (IST)
    varis_yeri TEXT NOT NULL,
    tarih TEXT NOT NULL,
    kalkis_saati TEXT,
    varis_saati TEXT,
    notlar TEXT
  );
  CREATE TABLE ucus_yolculari (
    ucus_id INTEGER NOT NULL REFERENCES ucuslar(id) ON DELETE CASCADE,
    tur_kayit_id INTEGER NOT NULL REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    pnr TEXT,                                      -- yolcuya özel PNR (gruptan farklıysa)
    PRIMARY KEY (ucus_id, tur_kayit_id)
  );
  CREATE TRIGGER ucus_yolcu_kontrol BEFORE INSERT ON ucus_yolculari
  BEGIN
    SELECT RAISE(ABORT, 'Yolcu bu tura kayıtlı değil')
      WHERE (SELECT tur_id FROM tur_kayitlari WHERE id = NEW.tur_kayit_id)
         IS NOT (SELECT tur_id FROM ucuslar WHERE id = NEW.ucus_id);
  END;

  -- ===== Evrak, vize ve Nusuk =====
  CREATE TABLE belgeler (
    id INTEGER PRIMARY KEY,
    dosya TEXT NOT NULL UNIQUE,                    -- diskte şifreli dosya adı
    ad TEXT NOT NULL,
    mime TEXT NOT NULL,
    boyut INTEGER NOT NULL,
    tur TEXT NOT NULL,
    yolcu_id INTEGER REFERENCES yolcular(id) ON DELETE SET NULL,
    tur_kayit_id INTEGER REFERENCES tur_kayitlari(id) ON DELETE SET NULL,
    yukleyen TEXT,
    tarih TEXT NOT NULL
  );

  CREATE TABLE evraklar (
    id INTEGER PRIMARY KEY,
    tur_kayit_id INTEGER NOT NULL REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    evrak_kodu TEXT NOT NULL REFERENCES evrak_turleri(kod),
    durum TEXT NOT NULL DEFAULT 'eksik' CHECK (durum IN ('eksik', 'teslim', 'kontrol', 'red')),
    teslim_tarihi TEXT,
    kontrol_tarihi TEXT,
    aciklama TEXT,
    belge_id INTEGER REFERENCES belgeler(id) ON DELETE SET NULL,
    UNIQUE (tur_kayit_id, evrak_kodu)
  );

  CREATE TABLE vize_nusuk (
    tur_kayit_id INTEGER PRIMARY KEY REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    nusuk_durum TEXT NOT NULL DEFAULT 'bekliyor' CHECK (nusuk_durum IN ('bekliyor', 'kayitli', 'hatali')),
    nusuk_tarih TEXT,
    vize_durum TEXT NOT NULL DEFAULT 'bekliyor'
      CHECK (vize_durum IN ('bekliyor', 'basvuruldu', 'onaylandi', 'reddedildi')),
    vize_basvuru_tarihi TEXT,
    vize_onay_tarihi TEXT,
    vize_no_sifreli TEXT,
    aciklama TEXT
  );

  -- ===== Finans =====
  -- Taksit planı yalnızca vade ve hatırlatma içindir; borcu TAHSİLAT düşürür.
  CREATE TABLE odeme_plani (
    id INTEGER PRIMARY KEY,
    tur_kayit_id INTEGER NOT NULL REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    sira INTEGER NOT NULL,
    vade TEXT NOT NULL,
    tutar REAL NOT NULL CHECK (tutar > 0),
    aciklama TEXT,
    UNIQUE (tur_kayit_id, sira)
  );

  -- Tahsilat silinmez; hatalı kayıt nedeniyle iptal edilir. İade ayrı kayıttır.
  CREATE TABLE tahsilatlar (
    id INTEGER PRIMARY KEY,
    tur_kayit_id INTEGER NOT NULL REFERENCES tur_kayitlari(id) ON DELETE RESTRICT,
    makbuz_no TEXT NOT NULL UNIQUE,                -- TAH-26-0001
    tur TEXT NOT NULL DEFAULT 'tahsilat' CHECK (tur IN ('tahsilat', 'iade')),
    tutar REAL NOT NULL CHECK (tutar > 0),         -- tur kaydının para biriminde, borca etkisi
    islem_tutari REAL,                             -- farklı dövizle alındıysa alınan tutar
    islem_para_birimi TEXT,
    kur REAL,
    tarih TEXT NOT NULL,
    yontem TEXT NOT NULL CHECK (yontem IN ('nakit', 'havale', 'kart', 'albaraka', 'diger')),
    aciklama TEXT,
    durum TEXT NOT NULL DEFAULT 'gecerli' CHECK (durum IN ('gecerli', 'iptal')),
    iptal_nedeni TEXT,
    iptal_eden TEXT,
    iptal_zamani TEXT,
    kaydeden TEXT NOT NULL,
    kayit_zamani TEXT NOT NULL,
    istek_no TEXT UNIQUE                           -- çift tıklamada mükerrer kaydı engeller
  );
  CREATE INDEX tahsilatlar_kayit ON tahsilatlar(tur_kayit_id);
  CREATE TRIGGER tahsilat_silinmez BEFORE DELETE ON tahsilatlar
    BEGIN SELECT RAISE(ABORT, 'Tahsilat silinemez; iptal edin'); END;
  CREATE TRIGGER tahsilat_degismez BEFORE UPDATE ON tahsilatlar
  BEGIN
    SELECT RAISE(ABORT, 'Tahsilat yalnızca iptal edilebilir')
      WHERE OLD.durum <> 'gecerli' OR NEW.durum <> 'iptal'
         OR NEW.tutar IS NOT OLD.tutar OR NEW.tur IS NOT OLD.tur OR NEW.tarih IS NOT OLD.tarih
         OR NEW.tur_kayit_id IS NOT OLD.tur_kayit_id OR NEW.makbuz_no IS NOT OLD.makbuz_no
         OR NEW.yontem IS NOT OLD.yontem OR NEW.iptal_nedeni IS NULL;
  END;

  -- Albaraka: banka API bağlantısı YOKTUR. Tüm durumlar personelce elle girilir.
  CREATE TABLE albaraka_basvurulari (
    id INTEGER PRIMARY KEY,
    tur_kayit_id INTEGER NOT NULL UNIQUE REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    durum TEXT NOT NULL DEFAULT 'hazirlaniyor' CHECK (durum IN
      ('hazirlaniyor', 'belge_teslim', 'basvuru', 'degerlendirme', 'onaylandi', 'odeme_bekleniyor', 'tamamlandi', 'red')),
    basvuru_tarihi TEXT,
    onay_tarihi TEXT,
    onaylanan_tutar REAL,
    aciklama TEXT,
    veri_kaynagi TEXT NOT NULL DEFAULT 'manuel' CHECK (veri_kaynagi IN ('manuel')),
    guncelleyen TEXT,
    guncelleme TEXT
  );

  -- ===== CRM =====
  CREATE TABLE gorusmeler (
    id INTEGER PRIMARY KEY,
    yolcu_id INTEGER NOT NULL REFERENCES yolcular(id) ON DELETE CASCADE,
    tur_kayit_id INTEGER REFERENCES tur_kayitlari(id) ON DELETE SET NULL,
    kanal TEXT NOT NULL CHECK (kanal IN ('telefon', 'whatsapp', 'yuz_yuze', 'eposta', 'sms', 'diger')),
    yon TEXT NOT NULL DEFAULT 'gelen' CHECK (yon IN ('gelen', 'giden')),
    konu TEXT NOT NULL,
    ozet TEXT,
    sonraki_takip TEXT,
    personel TEXT NOT NULL,
    zaman TEXT NOT NULL
  );
  CREATE INDEX gorusmeler_yolcu ON gorusmeler(yolcu_id);

  CREATE TABLE talepler (
    id INTEGER PRIMARY KEY,
    yolcu_id INTEGER NOT NULL REFERENCES yolcular(id) ON DELETE CASCADE,
    tur_kayit_id INTEGER REFERENCES tur_kayitlari(id) ON DELETE SET NULL,
    kategori TEXT NOT NULL,
    aciklama TEXT NOT NULL,
    oncelik TEXT NOT NULL DEFAULT 'normal' CHECK (oncelik IN ('dusuk', 'normal', 'yuksek')),
    durum TEXT NOT NULL DEFAULT 'acik' CHECK (durum IN ('acik', 'islemde', 'cozuldu', 'iptal')),
    atanan_id INTEGER REFERENCES kullanicilar(id) ON DELETE SET NULL,
    son_tarih TEXT,
    olusturan TEXT NOT NULL,
    olusturma TEXT NOT NULL,
    kapanis TEXT
  );
  CREATE INDEX talepler_yolcu ON talepler(yolcu_id);

  -- ===== Mesajlar (gerçek entegrasyon kurulana kadar taslak + elle gönderim) =====
  CREATE TABLE mesaj_sablonlari (
    kod TEXT PRIMARY KEY,
    ad TEXT NOT NULL,
    metin TEXT NOT NULL,
    aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1))
  );

  CREATE TABLE mesajlar (
    id INTEGER PRIMARY KEY,
    anahtar TEXT UNIQUE,                           -- aynı otomatik mesaj iki kez oluşmasın
    sablon_kodu TEXT,
    yolcu_id INTEGER REFERENCES yolcular(id) ON DELETE CASCADE,
    tur_kayit_id INTEGER REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    kanal TEXT NOT NULL CHECK (kanal IN ('whatsapp', 'sms', 'eposta')),
    metin TEXT NOT NULL,
    planlanan TEXT NOT NULL,
    durum TEXT NOT NULL DEFAULT 'taslak' CHECK (durum IN ('taslak', 'gonderildi', 'iptal')),
    gonderim_yolu TEXT CHECK (gonderim_yolu IN ('manuel', 'api')),
    gonderen TEXT,
    gonderim_zamani TEXT,
    olusturan TEXT NOT NULL DEFAULT 'sistem',
    olusturma TEXT NOT NULL
  );
  CREATE INDEX mesajlar_durum ON mesajlar(durum, planlanan);

  CREATE TABLE anketler (
    id INTEGER PRIMARY KEY,
    tur_kayit_id INTEGER NOT NULL UNIQUE REFERENCES tur_kayitlari(id) ON DELETE CASCADE,
    kod TEXT NOT NULL UNIQUE,
    puan INTEGER CHECK (puan BETWEEN 1 AND 5),
    yorum TEXT,
    oneri TEXT,
    yanit_zamani TEXT,
    takip_durumu TEXT CHECK (takip_durumu IN ('aranacak', 'arandi'))
  );
  `,
];

function semayiKur(db) {
  const surum = db.prepare('PRAGMA user_version').get().user_version;
  for (let i = surum; i < GOCLER.length; i++) {
    db.exec('BEGIN');
    try {
      db.exec(GOCLER[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw new Error(`Şema göçü ${i + 1} başarısız: ${e.message}`);
    }
  }
}

module.exports = { semayiKur, SEMA_SURUMU: GOCLER.length };
