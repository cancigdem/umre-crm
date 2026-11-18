// ============================================================
//  YOLCU: doğrulama, şifreli alanlar, mükerrer kontrolü, ödeme özeti
//  Diğer modüller (tur, odalama, uçuş, finans) yolcu bilgisini buradan alır;
//  yolcu bilgisi hiçbir tabloya kopyalanmaz.
// ============================================================
const V = require('./db');
const { sifrele, coz, ozet } = require('./sifreleme');
const { Hata } = require('./yonlendirici');
const { metin, tarihMi, bugun, telefonNorm, adNorm, pasaportNorm, maskele } = require('./yardimci');

const PASAPORT_BAGLAM = 'yolcular.pasaport_no';
const pasaportOzeti = (no) => ozet(pasaportNorm(no), PASAPORT_BAGLAM);
const pasaportCoz = (y) => (y.pasaport_no_sifreli ? coz(y.pasaport_no_sifreli, PASAPORT_BAGLAM) : null);

/** Telefonu tek biçimde saklar: 0532 123 45 67 (Türkiye cep) veya +... (yurt dışı) */
function telefonBicimle(t) {
  const ham = metin(t, 30);
  if (!ham) return null;
  if (ham.trim().startsWith('+') && !ham.trim().startsWith('+90')) {
    const d = ham.replace(/\D/g, '');
    if (d.length < 8 || d.length > 15) throw new Hata('Yurt dışı telefon numarası geçersiz');
    return `+${d}`;
  }
  const d = telefonNorm(ham);
  if (!/^[2-5]\d{9}$/.test(d)) throw new Hata('Telefon 10 haneli olmalı (ör. 0532 123 45 67)');
  return `0${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 8)} ${d.slice(8)}`;
}

const isimBicimle = (s) => (s ? s.replace(/\s+/g, ' ').trim() : s);

/**
 * Formdan gelen yolcu bilgisini doğrular ve veritabanı alanlarına çevirir.
 * `kismi` true ise yalnızca gönderilen alanlar işlenir (güncelleme).
 */
function yolcuAlanlari(g, { kismi = false } = {}) {
  const o = {};
  const var_ = (k) => !kismi || k in g;

  if (var_('ad')) { o.ad = isimBicimle(metin(g.ad, 60)); if (!o.ad) throw new Hata('Ad gerekli'); }
  if (var_('soyad')) { o.soyad = isimBicimle(metin(g.soyad, 60)); if (!o.soyad) throw new Hata('Soyad gerekli'); }
  if (var_('cinsiyet')) {
    o.cinsiyet = metin(g.cinsiyet, 1);
    if (o.cinsiyet && !['E', 'K'].includes(o.cinsiyet)) throw new Hata('Cinsiyet E veya K olmalı');
  }
  if (var_('dogum_tarihi')) {
    o.dogum_tarihi = metin(g.dogum_tarihi, 10);
    if (o.dogum_tarihi && (!tarihMi(o.dogum_tarihi) || o.dogum_tarihi >= bugun() || o.dogum_tarihi < '1900-01-01')) throw new Hata('Doğum tarihi geçersiz');
  }
  if (var_('uyruk')) {
    o.uyruk = metin(g.uyruk, 3)?.toUpperCase() || null;
    if (o.uyruk && !/^[A-Z]{3}$/.test(o.uyruk)) throw new Hata('Uyruk üç harfli ülke kodu olmalı (ör. TUR)');
  }
  if (var_('telefon')) o.telefon = telefonBicimle(g.telefon);
  if (var_('eposta')) {
    o.eposta = metin(g.eposta, 200)?.toLowerCase() || null;
    if (o.eposta && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.eposta)) throw new Hata('E-posta geçersiz');
  }
  if (var_('adres')) o.adres = metin(g.adres, 300);
  if (var_('acil_ad')) o.acil_ad = isimBicimle(metin(g.acil_ad, 80));
  if (var_('acil_yakinlik')) o.acil_yakinlik = metin(g.acil_yakinlik, 40);
  if (var_('acil_tel')) o.acil_tel = telefonBicimle(g.acil_tel);
  if (var_('pasaport_no')) {
    const p = pasaportNorm(g.pasaport_no);
    if (p && !/^[A-Z0-9]{5,9}$/.test(p)) throw new Hata('Pasaport numarası 5–9 harf/rakam olmalı');
    o.pasaport_no_sifreli = p ? sifrele(p, PASAPORT_BAGLAM) : null;
    o.pasaport_ozet = p ? pasaportOzeti(p) : null;
  }
  if (var_('pasaport_ulke')) {
    o.pasaport_ulke = metin(g.pasaport_ulke, 3)?.toUpperCase() || null;
    if (o.pasaport_ulke && !/^[A-Z]{3}$/.test(o.pasaport_ulke)) throw new Hata('Pasaport ülkesi üç harfli kod olmalı');
  }
  if (var_('pasaport_bitis')) {
    o.pasaport_bitis = metin(g.pasaport_bitis, 10);
    if (o.pasaport_bitis && !tarihMi(o.pasaport_bitis)) throw new Hata('Pasaport geçerlilik tarihi geçersiz');
  }
  if (var_('notlar')) o.notlar = metin(g.notlar, 1000);
  return o;
}

/**
 * Aynı kişi olabilecek kayıtlar.
 *  - kesin: aynı pasaport (kayıt engellenir)
 *  - olasi: aynı ad+soyad+doğum tarihi veya aynı ad+soyad+telefon (personel onayıyla devam edilebilir)
 */
function mukerrerAdaylar({ ad, soyad, telefon, dogum_tarihi, pasaport_ozet }, haricId = 0) {
  const adaylar = [];
  if (pasaport_ozet) {
    const r = V.get('SELECT id FROM yolcular WHERE pasaport_ozet = ? AND id != ?', pasaport_ozet, haricId);
    if (r) adaylar.push({ id: r.id, neden: 'Aynı pasaport numarası', kesin: true });
  }
  const tamAd = adNorm(`${ad || ''} ${soyad || ''}`);
  if (tamAd.trim()) {
    const tel = telefonNorm(telefon);
    const benzer = V.all('SELECT id, ad, soyad, telefon, dogum_tarihi FROM yolcular WHERE id != ? AND anonim_tarihi IS NULL AND lower(soyad) = lower(?)', haricId, soyad || '');
    for (const y of benzer) {
      if (adaylar.some((a) => a.id === y.id) || adNorm(`${y.ad} ${y.soyad}`) !== tamAd) continue;
      if (dogum_tarihi && y.dogum_tarihi === dogum_tarihi) adaylar.push({ id: y.id, neden: 'Aynı ad, soyad ve doğum tarihi', kesin: false });
      else if (tel.length >= 10 && telefonNorm(y.telefon) === tel) adaylar.push({ id: y.id, neden: 'Aynı ad, soyad ve telefon', kesin: false });
    }
  }
  return adaylar.map((a) => ({ ...a, ...ozetBilgi(V.get('SELECT * FROM yolcular WHERE id = ?', a.id)) }));
}

/** Liste ve aramalar için kısa, maskeli bilgi */
function ozetBilgi(y) {
  return {
    id: y.id, kayit_no: y.kayit_no, ad: y.ad, soyad: y.soyad, ad_soyad: `${y.ad} ${y.soyad}`,
    telefon: y.telefon, dogum_tarihi: y.dogum_tarihi, cinsiyet: y.cinsiyet,
    pasaport_maske: y.pasaport_no_sifreli ? maskele(pasaportCoz(y)) : null,
    pasaport_bitis: y.pasaport_bitis, anonim: !!y.anonim_tarihi, demo: !!y.demo,
  };
}

/** Yolcu kartı için tam bilgi (pasaport yine MASKELİ; tamamı ayrı uçtan ve kayıt altında açılır) */
function kartBilgisi(y) {
  const { pasaport_no_sifreli, pasaport_ozet, ...geri } = y;
  return { ...geri, ad_soyad: `${y.ad} ${y.soyad}`, pasaport_maske: pasaport_no_sifreli ? maskele(pasaportCoz(y)) : null, anonim: !!y.anonim_tarihi, demo: !!y.demo, iletisim_izni: !!y.iletisim_izni };
}

/** Tur kaydı ödeme özeti: kalan borç yalnızca geçerli tahsilat ve iadelerden hesaplanır */
function odemeOzeti(turKayitId) {
  const k = V.get('SELECT fiyat, para_birimi FROM tur_kayitlari WHERE id = ?', turKayitId);
  const r = V.get(`SELECT COALESCE(SUM(CASE WHEN tur = 'tahsilat' THEN tutar ELSE -tutar END), 0) AS odenen
    FROM tahsilatlar WHERE tur_kayit_id = ? AND durum = 'gecerli'`, turKayitId);
  const odenen = Math.round(r.odenen * 100) / 100;
  const kalan = Math.round((k.fiyat - odenen) * 100) / 100;
  return { fiyat: k.fiyat, para_birimi: k.para_birimi, odenen, kalan, durum: kalan <= 0 ? 'odendi' : odenen > 0 ? 'kismi' : 'bekliyor' };
}

module.exports = { yolcuAlanlari, mukerrerAdaylar, ozetBilgi, kartBilgisi, odemeOzeti, pasaportCoz, pasaportOzeti, telefonBicimle, PASAPORT_BAGLAM };
