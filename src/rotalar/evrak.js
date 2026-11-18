// ============================================================
//  EVRAK, VİZE, NUSUK VE UYARI MERKEZİ
//  Evrak durumu: eksik → teslim alındı → kontrol edildi (veya reddedildi + neden)
//  Vize numarası şifreli saklanır, ekranda maskeli gösterilir.
//  Uyarı merkezi: bir turdaki tüm eksikleri (evrak, pasaport, vize, Nusuk, ödeme, uçuş, oda...)
//  önem sırasıyla tek listede toplar; her uyarı ilgili ekrana bağlanır.
// ============================================================
const V = require('../db');
const { Hata, rota, YONETICI, id } = require('../yonlendirici');
const { metin, tarihMi, bugun, gunEkle, adaGoreSirala, maskele } = require('../yardimci');
const { sifrele, coz } = require('../sifreleme');
const { finansOzeti } = require('./finans');

const EVRAK_DURUM = { eksik: 'Eksik', teslim: 'Teslim alındı', kontrol: 'Kontrol edildi', red: 'Reddedildi' };
const VIZE_DURUM = { bekliyor: 'Bekliyor', basvuruldu: 'Başvuruldu', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi' };
const NUSUK_DURUM = { bekliyor: 'Bekliyor', kayitli: 'Kayıtlı', hatali: 'Hatalı' };
const VIZE_BAGLAM = 'vize_nusuk.vize_no';

function turGetir(turId) {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', id(turId));
  if (!t) throw new Hata('Tur bulunamadı', 404);
  return t;
}
/** Sonradan eklenen evrak türleri için eksik satırları ve vize/Nusuk satırını tamamlar */
function satirlariTamamla(turId) {
  V.run(`INSERT OR IGNORE INTO evraklar (tur_kayit_id, evrak_kodu)
    SELECT k.id, e.kod FROM tur_kayitlari k CROSS JOIN evrak_turleri e WHERE k.tur_id = ? AND k.durum != 'iptal' AND e.aktif = 1`, turId);
  V.run(`INSERT OR IGNORE INTO vize_nusuk (tur_kayit_id) SELECT id FROM tur_kayitlari WHERE tur_id = ? AND durum != 'iptal'`, turId);
}

// ---------- Evrak tablosu ----------
rota('GET', '/api/turlar/:id/evrak', ({ p }) => {
  const t = turGetir(p.id);
  satirlariTamamla(t.id);
  const turler = V.all('SELECT * FROM evrak_turleri WHERE aktif = 1 ORDER BY sira, ad');
  const evraklar = V.all(`SELECT e.* FROM evraklar e JOIN tur_kayitlari k ON k.id = e.tur_kayit_id WHERE k.tur_id = ? AND k.durum != 'iptal'`, t.id);
  const vn = new Map(V.all(`SELECT v.* FROM vize_nusuk v JOIN tur_kayitlari k ON k.id = v.tur_kayit_id WHERE k.tur_id = ?`, t.id).map((v) => [v.tur_kayit_id, v]));
  const altiAy = gunEkle(t.bitis, 183);
  const kayitlar = adaGoreSirala(V.all(`SELECT k.id, k.yolcu_id, k.kafile_id, y.ad, y.soyad, y.kayit_no, y.pasaport_bitis, y.pasaport_no_sifreli IS NOT NULL AS pasaport_var
      FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id WHERE k.tur_id = ? AND k.durum != 'iptal'`, t.id))
    .map((k) => {
      const v = vn.get(k.id) || {};
      const { vize_no_sifreli, ...vize } = v;
      return {
        ...k, ad_soyad: `${k.ad} ${k.soyad}`, pasaport_var: !!k.pasaport_var,
        pasaport_uyari: !k.pasaport_var ? 'Pasaport no yok' : !k.pasaport_bitis ? 'Bitiş tarihi yok' : k.pasaport_bitis < altiAy ? '6 aydan az geçerli' : null,
        evrak: Object.fromEntries(evraklar.filter((e) => e.tur_kayit_id === k.id).map((e) => [e.evrak_kodu, e])),
        vize: { ...vize, vize_no_maske: vize_no_sifreli ? maskele(coz(vize_no_sifreli, VIZE_BAGLAM)) : null },
      };
    });
  return { tur: t, turler, kayitlar, evrak_durum: EVRAK_DURUM, vize_durum: VIZE_DURUM, nusuk_durum: NUSUK_DURUM };
});

function evrakGuncelle(e, durum, aciklama) {
  if (!EVRAK_DURUM[durum]) throw new Hata('Geçersiz evrak durumu');
  const not = metin(aciklama, 300);
  if (durum === 'red' && !not) throw new Hata('Reddedilen evrak için neden yazın (ör. fotoğraf arka planı beyaz değil)');
  const B = bugun();
  const d = { durum, aciklama: not };
  if (durum === 'eksik') { d.teslim_tarihi = null; d.kontrol_tarihi = null; }
  if (durum === 'teslim') { d.teslim_tarihi = e.teslim_tarihi || B; d.kontrol_tarihi = null; }
  if (durum === 'kontrol') { d.teslim_tarihi = e.teslim_tarihi || B; d.kontrol_tarihi = B; }
  if (durum === 'red') { d.teslim_tarihi = e.teslim_tarihi || B; d.kontrol_tarihi = B; }
  V.guncelle('evraklar', e.id, d);
}

rota('PUT', '/api/evraklar/:id', ({ p, govde, kullanici, ip }) => {
  const e = V.get(`SELECT e.*, k.yolcu_id, k.durum AS kayit_durum, et.ad AS tur_adi FROM evraklar e JOIN tur_kayitlari k ON k.id = e.tur_kayit_id
    JOIN evrak_turleri et ON et.kod = e.evrak_kodu WHERE e.id = ?`, id(p.id));
  if (!e) throw new Hata('Evrak bulunamadı', 404);
  if (e.kayit_durum === 'iptal') throw new Hata('İptal edilmiş kaydın evrakı değiştirilemez');
  evrakGuncelle(e, govde.durum, govde.aciklama);
  V.islemKaydet({ kullanici, islem: 'Evrak durumu güncellendi', varlik: 'evrak', varlikId: e.id, yolcuId: e.yolcu_id, ozet: `${e.tur_adi}: ${EVRAK_DURUM[e.durum]} → ${EVRAK_DURUM[govde.durum]}`, ip });
  return { tamam: true };
});

rota('POST', '/api/turlar/:id/evrak-toplu', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const idler = [...new Set((Array.isArray(govde.kayit_idler) ? govde.kayit_idler : []).map(Number).filter(Number.isInteger))];
  if (!idler.length) throw new Hata('Yolcu seçin');
  const tur = V.get('SELECT * FROM evrak_turleri WHERE kod = ? AND aktif = 1', String(govde.evrak_kodu || ''));
  if (!tur) throw new Hata('Evrak türü seçin');
  satirlariTamamla(t.id);
  const n = V.islem(() => {
    let say = 0;
    for (const kid of idler) {
      const e = V.get(`SELECT e.* FROM evraklar e JOIN tur_kayitlari k ON k.id = e.tur_kayit_id WHERE e.tur_kayit_id = ? AND e.evrak_kodu = ? AND k.tur_id = ? AND k.durum != 'iptal'`, kid, tur.kod, t.id);
      if (!e) continue;
      evrakGuncelle(e, govde.durum, govde.aciklama);
      say++;
    }
    return say;
  });
  V.islemKaydet({ kullanici, islem: 'Toplu evrak güncellemesi', varlik: 'tur', varlikId: t.id, ozet: `${tur.ad} → ${EVRAK_DURUM[govde.durum]} · ${n} yolcu`, ip });
  return { guncellenen: n };
});

// ---------- Vize ve Nusuk ----------
function vizeAlanlari(g, mevcut) {
  const d = {};
  const B = bugun();
  const tarih = (k) => { const v = metin(g[k], 10); if (v && (!tarihMi(v) || v > B)) throw new Hata('Tarihler geçerli olmalı ve ileri tarih olamaz'); return v; };
  if ('nusuk_durum' in g) {
    if (!NUSUK_DURUM[g.nusuk_durum]) throw new Hata('Geçersiz Nusuk durumu');
    d.nusuk_durum = g.nusuk_durum;
    d.nusuk_tarih = tarih('nusuk_tarih') || (g.nusuk_durum === 'kayitli' ? mevcut.nusuk_tarih || B : null);
  }
  if ('vize_durum' in g) {
    if (!VIZE_DURUM[g.vize_durum]) throw new Hata('Geçersiz vize durumu');
    d.vize_durum = g.vize_durum;
    d.vize_basvuru_tarihi = tarih('vize_basvuru_tarihi') ?? mevcut.vize_basvuru_tarihi;
    d.vize_onay_tarihi = tarih('vize_onay_tarihi') ?? mevcut.vize_onay_tarihi;
    if (g.vize_durum === 'bekliyor') { d.vize_basvuru_tarihi = null; d.vize_onay_tarihi = null; }
    if (['basvuruldu', 'onaylandi', 'reddedildi'].includes(g.vize_durum) && !d.vize_basvuru_tarihi) throw new Hata('Vize başvuru tarihini girin');
    if (g.vize_durum === 'onaylandi' && !d.vize_onay_tarihi) throw new Hata('Vize onay tarihini girin');
    if (g.vize_durum !== 'onaylandi') d.vize_onay_tarihi = null;
    if (d.vize_onay_tarihi && d.vize_onay_tarihi < d.vize_basvuru_tarihi) throw new Hata('Onay tarihi başvurudan önce olamaz');
  }
  if ('vize_no' in g) {
    const no = String(g.vize_no || '').toUpperCase().replace(/\s+/g, '');
    if (no && !/^[A-Z0-9-]{4,20}$/.test(no)) throw new Hata('Vize numarası geçersiz');
    if (no) d.vize_no_sifreli = sifrele(no, VIZE_BAGLAM); // boş gönderilirse mevcut numara korunur
  }
  if ('aciklama' in g) d.aciklama = metin(g.aciklama, 300);
  if ((d.nusuk_durum ?? mevcut.nusuk_durum) === 'hatali' && !(d.aciklama ?? mevcut.aciklama)) throw new Hata('Nusuk hatasını açıklamaya yazın');
  return d;
}

rota('PUT', '/api/tur-kayitlari/:id/vize-nusuk', ({ p, govde, kullanici, ip }) => {
  const k = V.get('SELECT * FROM tur_kayitlari WHERE id = ?', id(p.id));
  if (!k) throw new Hata('Tur kaydı bulunamadı', 404);
  if (k.durum === 'iptal') throw new Hata('İptal edilmiş kayıt değiştirilemez');
  V.run('INSERT OR IGNORE INTO vize_nusuk (tur_kayit_id) VALUES (?)', k.id);
  const m = V.get('SELECT * FROM vize_nusuk WHERE tur_kayit_id = ?', k.id);
  const d = vizeAlanlari(govde, m);
  const k2 = Object.keys(d);
  if (k2.length) V.run(`UPDATE vize_nusuk SET ${k2.map((x) => `${x} = ?`).join(', ')} WHERE tur_kayit_id = ?`, ...k2.map((x) => d[x]), k.id);
  const ozet = [d.vize_durum && d.vize_durum !== m.vize_durum && `vize: ${VIZE_DURUM[m.vize_durum]} → ${VIZE_DURUM[d.vize_durum]}`,
    d.nusuk_durum && d.nusuk_durum !== m.nusuk_durum && `Nusuk: ${NUSUK_DURUM[m.nusuk_durum]} → ${NUSUK_DURUM[d.nusuk_durum]}`, d.vize_no_sifreli && 'vize no'].filter(Boolean);
  V.islemKaydet({ kullanici, islem: 'Vize / Nusuk güncellendi', varlik: 'vize', varlikId: k.id, yolcuId: k.yolcu_id, ozet: ozet.join(', ') || 'tarih/not', ip });
  return { tamam: true };
});

rota('POST', '/api/tur-kayitlari/:id/vize-no', ({ p, kullanici, ip }) => {
  const k = V.get('SELECT * FROM tur_kayitlari WHERE id = ?', id(p.id));
  const v = k && V.get('SELECT vize_no_sifreli FROM vize_nusuk WHERE tur_kayit_id = ?', k.id);
  if (!v?.vize_no_sifreli) throw new Hata('Vize numarası girilmemiş', 404);
  V.islemKaydet({ kullanici, islem: 'Vize numarası açıkça görüntülendi', varlik: 'vize', varlikId: k.id, yolcuId: k.yolcu_id, ip });
  return { vize_no: coz(v.vize_no_sifreli, VIZE_BAGLAM) };
});

rota('POST', '/api/turlar/:id/vize-toplu', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const idler = [...new Set((Array.isArray(govde.kayit_idler) ? govde.kayit_idler : []).map(Number).filter(Number.isInteger))];
  if (!idler.length) throw new Hata('Yolcu seçin');
  if (!['vize', 'nusuk'].includes(govde.alan)) throw new Hata('Vize veya Nusuk seçin');
  satirlariTamamla(t.id);
  const g = govde.alan === 'vize'
    ? { vize_durum: govde.durum, vize_basvuru_tarihi: govde.basvuru_tarihi, vize_onay_tarihi: govde.onay_tarihi }
    : { nusuk_durum: govde.durum, nusuk_tarih: govde.tarih, aciklama: govde.aciklama };
  if (govde.alan === 'nusuk' && !govde.aciklama) delete g.aciklama;
  const n = V.islem(() => {
    let say = 0;
    for (const kid of idler) {
      const m = V.get(`SELECT v.* FROM vize_nusuk v JOIN tur_kayitlari k ON k.id = v.tur_kayit_id WHERE v.tur_kayit_id = ? AND k.tur_id = ? AND k.durum != 'iptal'`, kid, t.id);
      if (!m) continue;
      const d = vizeAlanlari(g, m);
      const k2 = Object.keys(d);
      V.run(`UPDATE vize_nusuk SET ${k2.map((x) => `${x} = ?`).join(', ')} WHERE tur_kayit_id = ?`, ...k2.map((x) => d[x]), kid);
      say++;
    }
    return say;
  });
  V.islemKaydet({ kullanici, islem: `Toplu ${govde.alan === 'vize' ? 'vize' : 'Nusuk'} güncellemesi`, varlik: 'tur', varlikId: t.id,
    ozet: `${(govde.alan === 'vize' ? VIZE_DURUM : NUSUK_DURUM)[govde.durum]} · ${n} yolcu`, ip });
  return { guncellenen: n };
});

// ---------- Evrak türleri (yönetici) ----------
rota('GET', '/api/evrak-turleri', () => ({ satirlar: V.all('SELECT * FROM evrak_turleri ORDER BY aktif DESC, sira, ad') }));
rota('POST', '/api/evrak-turleri', ({ govde, kullanici, ip }) => {
  const ad = metin(govde.ad, 80);
  if (!ad) throw new Hata('Evrak adı gerekli');
  const kod = ad.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30);
  if (!kod || V.get('SELECT 1 FROM evrak_turleri WHERE kod = ?', kod)) throw new Hata('Bu adda evrak türü var');
  const sira = (V.get('SELECT MAX(sira) AS m FROM evrak_turleri').m || 0) + 1;
  V.ekle('evrak_turleri', { kod, ad, zorunlu: govde.zorunlu === false ? 0 : 1, sira, aktif: 1 });
  V.islemKaydet({ kullanici, islem: 'Evrak türü eklendi', varlik: 'evrak_turu', ozet: ad, ip });
  return { kod };
}, { roller: YONETICI });
rota('PUT', '/api/evrak-turleri/:kod', ({ p, govde, kullanici, ip }) => {
  const e = V.get('SELECT * FROM evrak_turleri WHERE kod = ?', p.kod);
  if (!e) throw new Hata('Evrak türü bulunamadı', 404);
  const ad = metin(govde.ad, 80) || e.ad;
  V.run('UPDATE evrak_turleri SET ad = ?, zorunlu = ?, aktif = ? WHERE kod = ?', ad, govde.zorunlu === false ? 0 : 1, govde.aktif === false ? 0 : 1, e.kod);
  V.islemKaydet({ kullanici, islem: 'Evrak türü güncellendi', varlik: 'evrak_turu', ozet: `${ad}${govde.aktif === false ? ' (pasif)' : ''}`, ip });
  return { tamam: true };
}, { roller: YONETICI });

// ============================================================
//  UYARI MERKEZİ
// ============================================================
// seviye: kritik (hemen ilgilenilmeli) · uyari · bilgi. Tur yaklaştıkça uyarılar kritikleşir.
function turUyarilari(t) {
  satirlariTamamla(t.id);
  const B = bugun();
  const kalanGun = Math.round((new Date(t.baslangic) - new Date(B)) / 86400000);
  const yolda = t.baslangic <= B;
  const yakin = (gun) => kalanGun <= gun;
  const u = [];
  const ekle = (seviye, kategori, mesaj, adres, k = null) => u.push({ seviye, kategori, mesaj, adres, yolcu: k ? { ad_soyad: `${k.ad} ${k.soyad}`, yolcu_id: k.yolcu_id, kayit_id: k.id } : null });

  if (t.bitis < B) return { tur: t, kalan_gun: kalanGun, uyarilar: [], gecmis: true };

  const kayitlar = adaGoreSirala(V.all(`SELECT k.*, y.ad, y.soyad, y.telefon, y.iletisim_izni, y.pasaport_bitis, y.pasaport_no_sifreli IS NOT NULL AS pasaport_var
    FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id WHERE k.tur_id = ? AND k.durum != 'iptal'`, t.id));
  if (!kayitlar.length) return { tur: t, kalan_gun: kalanGun, uyarilar: [], gecmis: false };

  // Tur geneli
  const konaklamalar = V.all('SELECT k.*, o.ad AS otel_ad FROM konaklamalar k JOIN oteller o ON o.id = k.otel_id WHERE k.tur_id = ?', t.id);
  const ucuslar = V.all('SELECT * FROM ucuslar WHERE tur_id = ?', t.id);
  for (const sehir of ['mekke', 'medine']) if (!konaklamalar.some((k) => k.sehir === sehir)) ekle(yakin(30) ? 'kritik' : 'uyari', 'Konaklama', `${sehir === 'mekke' ? 'Mekke' : 'Medine'} konaklaması tanımlanmamış`, '#/operasyon/odalama');
  for (const yon of ['gidis', 'donus']) if (!ucuslar.some((x) => x.yon === yon)) ekle(yakin(30) ? 'kritik' : 'uyari', 'Uçuş', `${yon === 'gidis' ? 'Gidiş' : 'Dönüş'} uçuşu tanımlanmamış`, '#/operasyon/ucus');
  if (yakin(21) && !V.get('SELECT 1 FROM transferler WHERE tur_id = ?', t.id)) ekle('uyari', 'Otobüs', 'Otobüs / transfer kaydı yok', '#/operasyon/kafile');
  const kafileler = V.all('SELECT kf.*, (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.kafile_id = kf.id AND k.durum != \'iptal\') AS n FROM kafileler kf WHERE tur_id = ?', t.id);
  for (const kf of kafileler) if (!kf.rehber_id && kf.n) ekle('uyari', 'Kafile', `${kf.ad}: rehber atanmamış`, '#/operasyon/kafile');

  const zorunlu = V.all('SELECT * FROM evrak_turleri WHERE aktif = 1 AND zorunlu = 1');
  const altiAy = gunEkle(t.bitis, 183);
  const sonTeslimGecti = t.evrak_son_teslim && t.evrak_son_teslim < B;

  for (const k of kayitlar) {
    // Pasaport
    if (!k.pasaport_var) ekle(yakin(45) ? 'kritik' : 'uyari', 'Pasaport', 'Pasaport numarası girilmemiş', `#/yolcu/${k.yolcu_id}`, k);
    else if (!k.pasaport_bitis) ekle('uyari', 'Pasaport', 'Pasaport geçerlilik tarihi girilmemiş', `#/yolcu/${k.yolcu_id}`, k);
    else if (k.pasaport_bitis < B) ekle('kritik', 'Pasaport', 'Pasaportun süresi dolmuş', `#/yolcu/${k.yolcu_id}`, k);
    else if (k.pasaport_bitis < altiAy) ekle('kritik', 'Pasaport', `Pasaport dönüşten sonra 6 aydan az geçerli (${k.pasaport_bitis.split('-').reverse().join('.')})`, `#/yolcu/${k.yolcu_id}`, k);
    // Evrak
    const ev = V.all('SELECT e.*, et.ad FROM evraklar e JOIN evrak_turleri et ON et.kod = e.evrak_kodu WHERE e.tur_kayit_id = ? AND et.aktif = 1', k.id);
    const eksik = ev.filter((e) => e.durum === 'eksik' && zorunlu.some((z) => z.kod === e.evrak_kodu));
    if (eksik.length) ekle(sonTeslimGecti || yakin(30) ? 'kritik' : 'uyari', 'Evrak', `Eksik evrak: ${eksik.map((e) => e.ad.split(' (')[0]).join(', ')}${sonTeslimGecti ? ' · son teslim tarihi geçti' : ''}`, '#/operasyon/evrak', k);
    for (const e of ev.filter((x) => x.durum === 'red')) ekle('kritik', 'Evrak', `${e.ad.split(' (')[0]} reddedildi: ${e.aciklama || ''}`, '#/operasyon/evrak', k);
    const bekleyenKontrol = ev.filter((e) => e.durum === 'teslim');
    if (bekleyenKontrol.length && yakin(30)) ekle('bilgi', 'Evrak', `${bekleyenKontrol.length} evrak teslim alındı, kontrol bekliyor`, '#/operasyon/evrak', k);
    // Vize / Nusuk
    const v = V.get('SELECT * FROM vize_nusuk WHERE tur_kayit_id = ?', k.id) || {};
    if (v.vize_durum === 'reddedildi') ekle('kritik', 'Vize', 'Vize reddedildi', '#/operasyon/evrak', k);
    else if (v.vize_durum !== 'onaylandi' && yakin(30)) ekle(yakin(10) ? 'kritik' : 'uyari', 'Vize', v.vize_durum === 'basvuruldu' ? 'Vize başvurusu sonuçlanmadı' : 'Vize başvurusu yapılmadı', '#/operasyon/evrak', k);
    if (v.nusuk_durum === 'hatali') ekle('kritik', 'Nusuk', `Nusuk kaydı hatalı: ${v.aciklama || ''}`, '#/operasyon/evrak', k);
    else if (v.nusuk_durum !== 'kayitli' && yakin(30)) ekle(yakin(10) ? 'kritik' : 'uyari', 'Nusuk', 'Nusuk kaydı yapılmadı', '#/operasyon/evrak', k);
    // Ödeme
    const o = finansOzeti(k);
    if (o.kalan > 0) {
      if (yakin(14) || yolda) ekle('kritik', 'Ödeme', `Kalan borç: ${o.kalan.toLocaleString('tr-TR')} ${k.para_birimi}`, `#/finans/${k.id}`, k);
      else if (o.geciken > 0) ekle('uyari', 'Ödeme', `Vadesi geçen taksit: ${o.geciken.toLocaleString('tr-TR')} ${k.para_birimi}`, `#/finans/${k.id}`, k);
    }
    if (k.odeme_turu === 'taksit' && !o.plan.length && o.kalan > 0) ekle('bilgi', 'Ödeme', 'Taksitli ödeme seçildi ama vade planı yok', `#/finans/${k.id}`, k);
    if (k.odeme_turu === 'albaraka') {
      const a = V.get('SELECT durum FROM albaraka_basvurulari WHERE tur_kayit_id = ?', k.id);
      if (a?.durum === 'red') ekle('kritik', 'Ödeme', 'Albaraka finansmanı reddedildi; ödeme şekli yeniden belirlenmeli', `#/finans/${k.id}`, k);
      else if (a && !['onaylandi', 'odeme_bekleniyor', 'tamamlandi'].includes(a.durum) && yakin(30)) ekle('uyari', 'Ödeme', 'Albaraka onayı henüz girilmedi (elle takip)', `#/finans/${k.id}`, k);
    }
    // Uçuş ve oda
    for (const yon of ['gidis', 'donus']) {
      if (ucuslar.some((x) => x.yon === yon) && !V.get('SELECT 1 FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE uy.tur_kayit_id = ? AND u.yon = ?', k.id, yon)) {
        ekle(yakin(14) ? 'kritik' : 'uyari', 'Uçuş', `${yon === 'gidis' ? 'Gidiş' : 'Dönüş'} uçuşuna atanmamış`, '#/operasyon/ucus', k);
      }
    }
    for (const kon of konaklamalar) {
      if (!V.get('SELECT 1 FROM oda_yerlesimleri WHERE konaklama_id = ? AND tur_kayit_id = ?', kon.id, k.id)) ekle(yakin(14) ? 'kritik' : yakin(30) ? 'uyari' : 'bilgi', 'Oda', `${kon.sehir === 'mekke' ? 'Mekke' : 'Medine'} odası belirlenmemiş`, '#/operasyon/odalama', k);
    }
    // Kayıt ve iletişim
    if (k.durum === 'on_kayit' && yakin(30)) ekle('uyari', 'Kayıt', 'Ön kayıt henüz kesinleşmedi', '#/operasyon/yolcular', k);
    if (kafileler.length && !k.kafile_id) ekle('bilgi', 'Kafile', 'Kafile atanmamış', '#/operasyon/yolcular', k);
    if (!k.telefon) ekle(yakin(14) ? 'uyari' : 'bilgi', 'İletişim', 'Telefon numarası yok', `#/yolcu/${k.yolcu_id}`, k);
    else if (!k.iletisim_izni) ekle('bilgi', 'İletişim', 'Mesaj izni yok (hatırlatma mesajı gönderilmez)', `#/yolcu/${k.yolcu_id}`, k);
  }
  const sira = { kritik: 0, uyari: 1, bilgi: 2 };
  u.sort((a, b) => sira[a.seviye] - sira[b.seviye]);
  return { tur: t, kalan_gun: kalanGun, uyarilar: u, gecmis: false };
}

rota('GET', '/api/turlar/:id/uyarilar', ({ p }) => turUyarilari(turGetir(p.id)));

module.exports = { turUyarilari, EVRAK_DURUM };
