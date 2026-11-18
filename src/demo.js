// ============================================================
//  DEMO VERİLERİ — TAMAMEN SAHTEDİR
//  İsimler rastgele birleştirilir; pasaport numaraları "DM" ile başlar,
//  telefonlar 0500 000 .. .. biçimindedir, e-postalar @ornek.example alan adındadır.
//  Tarihler bugüne göre hesaplanır, böylece demo her zaman güncel görünür.
//  Yalnızca veritabanı boşken ve DEMO_VERI=1 iken yüklenir; canlı ortamda yüklenmez.
// ============================================================
const V = require('./db');
const { sifrele, ozet } = require('./sifreleme');
const { bugun, simdi, gunEkle } = require('./yardimci');

// Tekrarlanabilir sözde rastgele sayı üreteci (her kurulumda aynı demo)
function rastgele(tohum) {
  let s = tohum >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ERKEK = ['Ahmet', 'Mehmet', 'Mustafa', 'Ali', 'Hasan', 'Hüseyin', 'İbrahim', 'Yusuf', 'Osman', 'Ömer', 'Halil', 'Kemal', 'Bekir', 'Nuri', 'Selim'];
const KADIN = ['Ayşe', 'Fatma', 'Emine', 'Hatice', 'Zeynep', 'Meryem', 'Elif', 'Hacer', 'Saliha', 'Rukiye', 'Sevgi', 'Leyla', 'Gülay', 'Zehra', 'Esra'];
const SOYAD = ['Yıldırım', 'Kaya', 'Demirtaş', 'Arslan', 'Öztürk', 'Çelik', 'Şahin', 'Aydın', 'Yücel', 'Kurt', 'Polat', 'Aksu', 'Doğan', 'Yalçın', 'Koç', 'Güneş', 'Tan', 'Er', 'Kara', 'Şen'];

function demoVerileriYukle() {
  if (V.get('SELECT COUNT(*) AS n FROM turlar').n > 0 || V.get('SELECT COUNT(*) AS n FROM yolcular').n > 0) return false;
  const r = rastgele(20261116);
  const sec = (l) => l[Math.floor(r() * l.length)];
  const B = bugun();
  const z = simdi();
  const olusturan = 'demo';

  V.islem(() => {
    // --- Tanımlar ---
    const rehber = [
      V.ekle('rehberler', { ad_soyad: 'Rehber Demo Bir', telefon: '0500 000 90 01', diller: 'Türkçe, Arapça' }),
      V.ekle('rehberler', { ad_soyad: 'Rehber Demo İki', telefon: '0500 000 90 02', diller: 'Türkçe, Arapça, İngilizce' }),
    ];
    const otel = {
      mekke1: V.ekle('oteller', { ad: 'Demo Mekke Otel A', sehir: 'mekke', harem_mesafe: '350 m' }),
      mekke2: V.ekle('oteller', { ad: 'Demo Mekke Otel B', sehir: 'mekke', harem_mesafe: '600 m' }),
      medine1: V.ekle('oteller', { ad: 'Demo Medine Otel A', sehir: 'medine', harem_mesafe: '200 m' }),
    };

    // --- Turlar: biri dönmüş (CRM mesajları için), biri yakında, biri ileride ---
    const tur = (kod, ad, bas, gun, durum, mekke, medine, ek = {}) => {
      const bit = gunEkle(bas, gun);
      const id = V.ekle('turlar', { kod, ad, baslangic: bas, bitis: bit, kapasite: 40, durum, evrak_son_teslim: gunEkle(bas, -21), bulusma_yeri: 'İstanbul Havalimanı, dış hatlar gidiş katı, acente masası', bulusma_saati: '06:30', demo: 1, olusturma: z, ...ek });
      for (const [tip, fiyat] of [[2, 118000], [3, 108000], [4, 99000]]) V.ekle('tur_fiyatlari', { tur_id: id, oda_tipi: tip, fiyat: fiyat + gun * 500, para_birimi: 'TRY' });
      const mekkeGun = Math.round(gun * 0.6);
      const kMekke = V.ekle('konaklamalar', { tur_id: id, sehir: 'mekke', otel_id: mekke, giris: bas, cikis: gunEkle(bas, mekkeGun) });
      const kMedine = V.ekle('konaklamalar', { tur_id: id, sehir: 'medine', otel_id: medine, giris: gunEkle(bas, mekkeGun), cikis: bit });
      const no = 3700 + Number(kod.slice(-2)) * 2;
      const gidis = V.ekle('ucuslar', { tur_id: id, yon: 'gidis', havayolu: 'Demo Havayolları', ucus_no: `DM ${no}`, pnr: `DMG${kod.slice(-2)}A`, kalkis_yeri: 'IST', varis_yeri: 'JED', tarih: bas, kalkis_saati: '09:40', varis_saati: '13:35' });
      const donus = V.ekle('ucuslar', { tur_id: id, yon: 'donus', havayolu: 'Demo Havayolları', ucus_no: `DM ${no + 1}`, pnr: `DMD${kod.slice(-2)}B`, kalkis_yeri: 'MED', varis_yeri: 'IST', tarih: bit, kalkis_saati: '15:20', varis_saati: '19:05' });
      const kafile = [V.ekle('kafileler', { tur_id: id, ad: 'A Kafilesi', rehber_id: rehber[0] }), V.ekle('kafileler', { tur_id: id, ad: 'B Kafilesi', rehber_id: rehber[1] })];
      V.ekle('transferler', { tur_id: id, kafile_id: kafile[0], guzergah: 'Cidde Havalimanı → Mekke otel', tarih: bas, saat: '14:30', firma: 'Demo Turizm Taşımacılık', arac_plaka: 'DEMO-01', sofor_ad: 'Şoför Demo', sofor_tel: '0500 000 80 01', kapasite: 45 });
      V.ekle('transferler', { tur_id: id, kafile_id: kafile[0], guzergah: 'Mekke otel → Medine otel', tarih: gunEkle(bas, mekkeGun), saat: '08:00', firma: 'Demo Turizm Taşımacılık', arac_plaka: 'DEMO-01', sofor_ad: 'Şoför Demo', sofor_tel: '0500 000 80 01', kapasite: 45 });
      return { id, bas, bit, kMekke, kMedine, gidis, donus, kafile };
    };
    const T = {
      gecmis: tur('TR-DEMO-01', 'Demo Umre · 10 Gün (dönüş yaptı)', gunEkle(B, -12), 10, 'tamamlandi', otel.mekke1, otel.medine1),
      yakin: tur('TR-DEMO-02', 'Demo Umre · 14 Gün', gunEkle(B, 9), 14, 'hazirlik', otel.mekke1, otel.medine1),
      ileri: tur('TR-DEMO-03', 'Demo Umre · 20 Gün', gunEkle(B, 62), 20, 'satista', otel.mekke2, otel.medine1),
    };

    // --- Yolcular (tek kayıt) ---
    const yolcular = [];
    const kullanilan = new Set();
    for (let i = 0; i < 34; i++) {
      const kadin = r() < 0.5;
      let ad, soyad;
      do { ad = sec(kadin ? KADIN : ERKEK); soyad = sec(SOYAD); } while (kullanilan.has(ad + soyad));
      kullanilan.add(ad + soyad);
      const pasaport = `DM${String(1000000 + i * 7919).slice(-7)}`;
      const yil = 1950 + Math.floor(r() * 45);
      const id = V.ekle('yolcular', {
        kayit_no: V.yeniYolcuNo(), ad, soyad, cinsiyet: kadin ? 'K' : 'E',
        dogum_tarihi: `${yil}-${String(1 + Math.floor(r() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`,
        uyruk: 'TUR', telefon: i % 11 === 10 ? null : `0500 000 ${String(10 + i).padStart(2, '0')} ${String(10 + ((i * 37) % 90)).padStart(2, '0')}`,
        eposta: i % 4 === 0 ? null : `demo${i + 1}@ornek.example`,
        acil_ad: i % 3 === 0 ? `${sec(ERKEK)} ${soyad}` : null, acil_yakinlik: i % 3 === 0 ? 'Oğlu' : null, acil_tel: i % 3 === 0 ? `0500 000 70 ${String(i).padStart(2, '0')}` : null,
        pasaport_no_sifreli: sifrele(pasaport, 'yolcular.pasaport_no'), pasaport_ozet: ozet(pasaport, 'yolcular.pasaport_no'),
        pasaport_ulke: 'TUR', pasaport_bitis: i === 10 ? gunEkle(B, 120) : gunEkle(B, 900 + i * 30),
        iletisim_izni: i % 9 === 8 ? 0 : 1, iletisim_izin_tarihi: i % 9 === 8 ? null : z, kvkk_onay_tarihi: z,
        demo: 1, olusturma: z,
      });
      yolcular.push({ id, kadin });
    }

    // --- Tur kayıtları: bazı yolcular hem geçmiş hem yeni tura kayıtlı (geçmiş turlar örneği) ---
    const kayitlar = { gecmis: [], yakin: [], ileri: [] };
    const fiyat = (turId, tip) => V.get('SELECT fiyat FROM tur_fiyatlari WHERE tur_id = ? AND oda_tipi = ?', turId, tip).fiyat;
    const kayitAc = (anahtar, y, tip, odemeTuru, kafileSira) => {
      const t = T[anahtar];
      const id = V.ekle('tur_kayitlari', {
        yolcu_id: y.id, tur_id: t.id, kafile_id: t.kafile[kafileSira], oda_tipi: tip, fiyat: fiyat(t.id, tip), para_birimi: 'TRY',
        odeme_turu: odemeTuru, durum: 'kesin', kayit_tarihi: gunEkle(t.bas, -60 + Math.floor(r() * 30)), olusturan,
      });
      kayitlar[anahtar].push({ id, y, tip, t, odemeTuru });
      return id;
    };
    yolcular.slice(0, 8).forEach((y, i) => kayitAc('gecmis', y, [2, 3, 4][i % 3], 'pesin', 0));
    yolcular.slice(6, 26).forEach((y, i) => kayitAc('yakin', y, [2, 2, 3, 3, 3, 4, 4, 4, 4, 2][i % 10], i % 5 === 1 ? 'taksit' : i % 7 === 3 ? 'albaraka' : 'pesin', i < 10 ? 0 : 1));
    yolcular.slice(24, 34).forEach((y, i) => kayitAc('ileri', y, [3, 4][i % 2], i % 3 === 0 ? 'albaraka' : 'pesin', 0));

    // --- Evrak ve vize / Nusuk ---
    const evrakKodlari = V.all('SELECT kod FROM evrak_turleri WHERE aktif = 1 ORDER BY sira').map((e) => e.kod);
    for (const [anahtar, liste] of Object.entries(kayitlar)) {
      liste.forEach((k, i) => {
        evrakKodlari.forEach((kod, j) => {
          const tam = anahtar === 'gecmis' || (anahtar === 'yakin' && (i + j) % 6 !== 0) || (anahtar === 'ileri' && j < 2);
          V.ekle('evraklar', { tur_kayit_id: k.id, evrak_kodu: kod, durum: tam ? 'kontrol' : 'eksik', teslim_tarihi: tam ? gunEkle(k.t.bas, -30) : null, kontrol_tarihi: tam ? gunEkle(k.t.bas, -28) : null });
        });
        const vizeTamam = anahtar === 'gecmis' || (anahtar === 'yakin' && i % 4 !== 0);
        V.ekle('vize_nusuk', {
          tur_kayit_id: k.id, nusuk_durum: anahtar === 'ileri' ? 'bekliyor' : vizeTamam ? 'kayitli' : 'bekliyor',
          vize_durum: anahtar === 'ileri' ? 'bekliyor' : vizeTamam ? 'onaylandi' : 'basvuruldu',
          vize_basvuru_tarihi: anahtar === 'ileri' ? null : gunEkle(k.t.bas, -20), vize_onay_tarihi: vizeTamam && anahtar !== 'ileri' ? gunEkle(k.t.bas, -12) : null,
        });
      });
    }

    // --- Finans ---
    const tahsilat = (k, tutar, tarih, yontem = 'havale') => V.ekle('tahsilatlar', {
      tur_kayit_id: k.id, makbuz_no: V.yeniMakbuzNo(), tur: 'tahsilat', tutar, tarih, yontem, kaydeden: olusturan, kayit_zamani: z,
    });
    for (const k of kayitlar.gecmis) tahsilat(k, fiyat(k.t.id, k.tip), gunEkle(k.t.bas, -40));
    kayitlar.yakin.forEach((k, i) => {
      const f = fiyat(k.t.id, k.tip);
      if (k.odemeTuru === 'pesin') { if (i % 4 !== 2) tahsilat(k, f, gunEkle(B, -30), i % 2 ? 'kart' : 'havale'); else tahsilat(k, Math.round(f * 0.3), gunEkle(B, -30)); }
      if (k.odemeTuru === 'taksit') {
        const parca = Math.round(f / 4);
        [0, 1, 2, 3].forEach((s) => V.ekle('odeme_plani', { tur_kayit_id: k.id, sira: s + 1, vade: gunEkle(B, -45 + s * 20), tutar: s === 3 ? f - parca * 3 : parca, aciklama: s === 0 ? 'Peşinat' : `${s}. taksit` }));
        tahsilat(k, parca, gunEkle(B, -45));
        tahsilat(k, parca, gunEkle(B, -25));
      }
      if (k.odemeTuru === 'albaraka') {
        tahsilat(k, Math.round(f * 0.2), gunEkle(B, -40));
        V.ekle('albaraka_basvurulari', { tur_kayit_id: k.id, durum: 'odeme_bekleniyor', basvuru_tarihi: gunEkle(B, -35), onay_tarihi: gunEkle(B, -20), onaylanan_tutar: f - Math.round(f * 0.2), aciklama: 'Demo kayıt — banka bağlantısı yoktur, durum elle girilmiştir.', guncelleyen: olusturan, guncelleme: z });
      }
    });
    kayitlar.ileri.forEach((k) => {
      if (k.odemeTuru === 'albaraka') V.ekle('albaraka_basvurulari', { tur_kayit_id: k.id, durum: 'hazirlaniyor', aciklama: 'Demo kayıt — elle girilmiştir.', guncelleyen: olusturan, guncelleme: z });
      else tahsilat(k, 20000, gunEkle(B, -5));
    });

    // --- Odalama: geçmiş tur tamamen, yakın tur kısmen yerleştirilmiş ---
    const yerlestir = (konaklamaId, liste) => {
      // Demo odalaması: aynı oda tipini isteyen ve aynı cinsiyetten olanlar birlikte
      for (const [tip, kadin] of [2, 3, 4].flatMap((t) => [[t, true], [t, false]])) {
        const grup = liste.filter((k) => k.tip === tip && k.y.kadin === kadin);
        for (let i = 0; i < grup.length; i += tip) {
          const oda = V.ekle('oda_gruplari', { konaklama_id: konaklamaId, tip });
          for (const k of grup.slice(i, i + tip)) V.ekle('oda_yerlesimleri', { oda_grubu_id: oda, konaklama_id: konaklamaId, tur_kayit_id: k.id });
        }
      }
    };
    yerlestir(T.gecmis.kMekke, kayitlar.gecmis);
    yerlestir(T.gecmis.kMedine, kayitlar.gecmis);
    yerlestir(T.yakin.kMekke, kayitlar.yakin.slice(0, 12));

    // --- Uçuş yolcuları ---
    for (const anahtar of ['gecmis', 'yakin']) {
      for (const k of kayitlar[anahtar]) {
        V.ekle('ucus_yolculari', { ucus_id: T[anahtar].gidis, tur_kayit_id: k.id });
        V.ekle('ucus_yolculari', { ucus_id: T[anahtar].donus, tur_kayit_id: k.id });
      }
    }

    // --- CRM örnekleri ---
    const y0 = kayitlar.yakin[0];
    V.ekle('gorusmeler', { yolcu_id: y0.y.id, tur_kayit_id: y0.id, kanal: 'telefon', yon: 'gelen', konu: 'Oda tercihi', ozet: 'Eşiyle aynı odada kalmak istiyor.', personel: olusturan, zaman: `${gunEkle(B, -3)} 11:20:00` });
    V.ekle('talepler', { yolcu_id: y0.y.id, tur_kayit_id: y0.id, kategori: 'Sağlık', aciklama: 'Tekerlekli sandalye desteği talebi (demo).', oncelik: 'yuksek', durum: 'acik', son_tarih: gunEkle(B, 5), olusturan, olusturma: z });
  });
  V.islemKaydet({ islem: 'Demo verileri yüklendi', varlik: 'sistem', ozet: 'Sahte yolcu ve tur verileri' });
  return true;
}

module.exports = { demoVerileriYukle };
