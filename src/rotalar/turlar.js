// ============================================================
//  TURLAR, TUR KAYITLARI, KAFİLE, REHBER VE OTOBÜS (TRANSFER)
//  Yolcu bilgisi buraya kopyalanmaz: tur kaydı yalnızca yolcu_id tutar.
// ============================================================
const V = require('../db');
const Y = require('../yolcu');
const { Hata, rota, YONETICI, id } = require('../yonlendirici');
const { simdi, bugun, metin, tarihMi, gunEkle, adaGoreSirala } = require('../yardimci');

const DURUMLAR = ['planlama', 'satista', 'hazirlik', 'yolda', 'tamamlandi', 'iptal'];
const KAYIT_ACIK_DURUMLAR = ['planlama', 'satista', 'hazirlik'];
const PARA = ['TRY', 'USD', 'EUR', 'SAR'];
const ODEME_TURLERI = ['pesin', 'taksit', 'albaraka'];
const saatMi = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));

function turGetir(turId) {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', id(turId));
  if (!t) throw new Hata('Tur bulunamadı', 404);
  return t;
}
const aktifKayitSayisi = (turId) => V.get("SELECT COUNT(*) AS n FROM tur_kayitlari WHERE tur_id = ? AND durum != 'iptal'", turId).n;

function yeniTurKodu(baslangic) {
  const yil = baslangic.slice(0, 4);
  const r = V.get("SELECT MAX(CAST(substr(kod, 9) AS INTEGER)) AS n FROM turlar WHERE kod LIKE ?", `TR-${yil}-%`);
  return `TR-${yil}-${String((r.n || 0) + 1).padStart(2, '0')}`;
}

/** Tur formunu doğrular */
function turAlanlari(g, mevcut = null) {
  const o = {};
  const al = (k) => (k in g ? g[k] : mevcut?.[k]);
  o.ad = metin(al('ad'), 120);
  if (!o.ad) throw new Hata('Tur adı gerekli');
  o.baslangic = al('baslangic'); o.bitis = al('bitis');
  if (!tarihMi(o.baslangic) || !tarihMi(o.bitis)) throw new Hata('Başlangıç ve bitiş tarihleri gerekli');
  if (o.bitis < o.baslangic) throw new Hata('Bitiş tarihi başlangıçtan önce olamaz');
  if (o.bitis > gunEkle(o.baslangic, 60)) throw new Hata('Tur süresi 60 günü geçemez');
  o.kapasite = Number(al('kapasite'));
  if (!Number.isInteger(o.kapasite) || o.kapasite < 1 || o.kapasite > 1000) throw new Hata('Kontenjan 1–1000 arasında olmalı');
  o.durum = al('durum') || 'planlama';
  if (!DURUMLAR.includes(o.durum)) throw new Hata('Geçersiz tur durumu');
  o.evrak_son_teslim = metin(al('evrak_son_teslim'), 10);
  if (o.evrak_son_teslim && (!tarihMi(o.evrak_son_teslim) || o.evrak_son_teslim > o.baslangic)) throw new Hata('Evrak son teslim tarihi turdan önce olmalı');
  o.bulusma_yeri = metin(al('bulusma_yeri'), 200);
  o.bulusma_saati = metin(al('bulusma_saati'), 5);
  if (o.bulusma_saati && !saatMi(o.bulusma_saati)) throw new Hata('Buluşma saati SS:DD biçiminde olmalı');
  o.notlar = metin(al('notlar'), 2000);
  return o;
}

function fiyatlariDogrula(liste) {
  if (!Array.isArray(liste)) return null;
  const pb = liste.find((f) => f.para_birimi)?.para_birimi || 'TRY';
  if (!PARA.includes(pb)) throw new Hata('Geçersiz para birimi');
  const out = [];
  for (const f of liste) {
    const tip = Number(f.oda_tipi);
    if (![2, 3, 4].includes(tip)) throw new Hata('Oda tipi 2, 3 veya 4 olmalı');
    if (f.fiyat === '' || f.fiyat === null || f.fiyat === undefined) continue; // satılmayan oda tipi
    const fiyat = Math.round(Number(f.fiyat) * 100) / 100;
    if (!Number.isFinite(fiyat) || fiyat < 0 || fiyat > 10_000_000) throw new Hata(`${tip} kişilik oda fiyatı geçersiz`);
    out.push({ oda_tipi: tip, fiyat, para_birimi: pb });
  }
  return out;
}

// ============================================================
//  TURLAR
// ============================================================
rota('GET', '/api/turlar', () => {
  const satirlar = V.all(`SELECT t.*,
      (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.tur_id = t.id AND k.durum != 'iptal') AS yolcu,
      (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.tur_id = t.id AND k.durum = 'on_kayit') AS on_kayit,
      (SELECT COUNT(*) FROM kafileler kf WHERE kf.tur_id = t.id) AS kafile
    FROM turlar t ORDER BY (t.durum IN ('tamamlandi', 'iptal')), t.baslangic`);
  const fiyatlar = V.all('SELECT * FROM tur_fiyatlari ORDER BY oda_tipi');
  return { satirlar: satirlar.map((t) => ({ ...t, fiyatlar: fiyatlar.filter((f) => f.tur_id === t.id) })) };
});

rota('GET', '/api/turlar/:id', ({ p }) => {
  const t = turGetir(p.id);
  return { tur: t, fiyatlar: V.all('SELECT * FROM tur_fiyatlari WHERE tur_id = ? ORDER BY oda_tipi', t.id), yolcu: aktifKayitSayisi(t.id) };
});

rota('POST', '/api/turlar', ({ govde, kullanici, ip }) => {
  const o = turAlanlari(govde);
  const fiyatlar = fiyatlariDogrula(govde.fiyatlar) || [];
  if (!fiyatlar.length) throw new Hata('En az bir oda tipi için fiyat girin');
  const turId = V.islem(() => {
    const tid = V.ekle('turlar', { ...o, kod: yeniTurKodu(o.baslangic), olusturma: simdi() });
    for (const f of fiyatlar) V.ekle('tur_fiyatlari', { tur_id: tid, ...f });
    return tid;
  });
  V.islemKaydet({ kullanici, islem: 'Tur oluşturuldu', varlik: 'tur', varlikId: turId, ozet: o.ad, ip });
  return { id: turId };
}, { roller: YONETICI });

rota('PUT', '/api/turlar/:id', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const o = turAlanlari(govde, t);
  const n = aktifKayitSayisi(t.id);
  if (o.kapasite < n) throw new Hata(`Kontenjan, kayıtlı yolcu sayısından (${n}) az olamaz`);
  if (o.baslangic !== t.baslangic || o.bitis !== t.bitis) {
    const disari = V.get(`SELECT 'konaklama' AS tur FROM konaklamalar WHERE tur_id = ? AND (giris < ? OR cikis > ?)
      UNION ALL SELECT 'uçuş' FROM ucuslar WHERE tur_id = ? AND (tarih < ? OR tarih > ?) LIMIT 1`, t.id, o.baslangic, o.bitis, t.id, o.baslangic, o.bitis);
    if (disari) throw new Hata(`Yeni tarihler, tanımlı ${disari.tur} tarihlerini kapsamıyor. Önce ${disari.tur} tarihlerini düzeltin.`);
    const cakisan = V.get(`SELECT y.ad || ' ' || y.soyad AS ad, t2.ad AS tur FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id
      JOIN tur_kayitlari k2 ON k2.yolcu_id = k.yolcu_id AND k2.tur_id != k.tur_id AND k2.durum != 'iptal' JOIN turlar t2 ON t2.id = k2.tur_id
      WHERE k.tur_id = ? AND k.durum != 'iptal' AND t2.durum != 'iptal' AND t2.baslangic <= ? AND t2.bitis >= ? LIMIT 1`, t.id, o.bitis, o.baslangic);
    if (cakisan) throw new Hata(`${cakisan.ad} aynı tarihlerde başka bir tura (${cakisan.tur}) kayıtlı; tarihler çakışıyor`);
  }
  if (o.durum === 'iptal' && t.durum !== 'iptal' && n > 0 && govde.iptal_onay !== true) {
    throw new Hata(`Bu turda ${n} kayıtlı yolcu var. Turu iptal etmek için onay verin; yolcu kayıtları ve ödemeleri korunur.`, 409, { onay_gerekli: true });
  }
  const fiyatlar = fiyatlariDogrula(govde.fiyatlar);
  V.islem(() => {
    V.guncelle('turlar', t.id, o);
    if (fiyatlar) {
      if (!fiyatlar.length) throw new Hata('En az bir oda tipi için fiyat girin');
      V.run('DELETE FROM tur_fiyatlari WHERE tur_id = ?', t.id);
      for (const f of fiyatlar) V.ekle('tur_fiyatlari', { tur_id: t.id, ...f });
    }
  });
  const degisen = Object.keys(o).filter((k) => o[k] !== t[k]);
  V.islemKaydet({ kullanici, islem: 'Tur güncellendi', varlik: 'tur', varlikId: t.id, ozet: `${t.ad}: ${[...degisen, fiyatlar && 'fiyatlar'].filter(Boolean).join(', ') || 'değişiklik yok'}`, ip });
  return { tamam: true };
}, { roller: YONETICI });

rota('DELETE', '/api/turlar/:id', ({ p, kullanici, ip }) => {
  const t = turGetir(p.id);
  if (V.get('SELECT 1 FROM tur_kayitlari WHERE tur_id = ?', t.id)) throw new Hata('Yolcu kaydı olan tur silinemez; durumunu "İptal" yapın');
  V.run('DELETE FROM turlar WHERE id = ?', t.id);
  V.islemKaydet({ kullanici, islem: 'Tur silindi', varlik: 'tur', varlikId: t.id, ozet: `${t.kod} ${t.ad}`, ip });
  return { tamam: true };
}, { roller: YONETICI });

// ---------- Operasyon görünümü: bir turun yolcuları, kafileleri, otobüsleri ----------
rota('GET', '/api/turlar/:id/operasyon', ({ p }) => {
  const t = turGetir(p.id);
  const odenen = new Map(V.all(`SELECT h.tur_kayit_id, SUM(CASE WHEN h.tur = 'tahsilat' THEN h.tutar ELSE -h.tutar END) AS t
    FROM tahsilatlar h JOIN tur_kayitlari k ON k.id = h.tur_kayit_id WHERE k.tur_id = ? AND h.durum = 'gecerli' GROUP BY h.tur_kayit_id`, t.id).map((r) => [r.tur_kayit_id, r.t]));
  const altiAy = gunEkle(t.bitis, 183);
  const kayitlar = adaGoreSirala(V.all(`SELECT k.*, y.kayit_no, y.ad, y.soyad, y.cinsiyet, y.dogum_tarihi, y.telefon, y.pasaport_bitis, y.pasaport_no_sifreli, y.anonim_tarihi,
      (SELECT COUNT(*) FROM evraklar e WHERE e.tur_kayit_id = k.id AND e.durum IN ('eksik', 'red')) AS eksik_evrak,
      (SELECT vize_durum FROM vize_nusuk v WHERE v.tur_kayit_id = k.id) AS vize_durum,
      (SELECT COUNT(*) FROM oda_yerlesimleri o WHERE o.tur_kayit_id = k.id) AS oda_yerlesim
    FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id WHERE k.tur_id = ?
    `, t.id)).sort((a, b) => (a.durum === 'iptal') - (b.durum === 'iptal')) // iptaller sona (sıralama kararlıdır)
    .map(({ pasaport_no_sifreli, ...k }) => {
      const od = Math.round((odenen.get(k.id) || 0) * 100) / 100;
      return {
        ...k, ad_soyad: `${k.ad} ${k.soyad}`, pasaport_var: !!pasaport_no_sifreli,
        pasaport_uyari: !pasaport_no_sifreli ? 'Pasaport girilmemiş' : !k.pasaport_bitis ? 'Geçerlilik tarihi yok' : k.pasaport_bitis < altiAy ? 'Dönüşten sonra 6 aydan az geçerli' : null,
        odenen: od, kalan: Math.round((k.fiyat - od) * 100) / 100,
      };
    });
  const kafileler = V.all(`SELECT kf.*, r.ad_soyad AS rehber_ad, r.telefon AS rehber_tel,
      (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.kafile_id = kf.id AND k.durum != 'iptal') AS yolcu
    FROM kafileler kf LEFT JOIN rehberler r ON r.id = kf.rehber_id WHERE kf.tur_id = ? ORDER BY kf.ad`, t.id);
  const transferler = V.all(`SELECT tr.*, kf.ad AS kafile_ad FROM transferler tr LEFT JOIN kafileler kf ON kf.id = tr.kafile_id
    WHERE tr.tur_id = ? ORDER BY tr.tarih, tr.saat`, t.id);
  return {
    tur: t, fiyatlar: V.all('SELECT * FROM tur_fiyatlari WHERE tur_id = ? ORDER BY oda_tipi', t.id),
    kayitlar, kafileler, transferler,
    rehberler: V.all('SELECT * FROM rehberler ORDER BY aktif DESC, ad_soyad'),
    kayit_acik: KAYIT_ACIK_DURUMLAR.includes(t.durum),
  };
});

// ============================================================
//  TUR KAYDI (yolcuyu tura ekleme)
// ============================================================
function kafileDogrula(turId, kafileId) {
  if (!kafileId) return null;
  const k = V.get('SELECT id FROM kafileler WHERE id = ? AND tur_id = ?', Number(kafileId), turId);
  if (!k) throw new Hata('Kafile bu tura ait değil');
  return k.id;
}

rota('POST', '/api/turlar/:id/kayitlar', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  if (!KAYIT_ACIK_DURUMLAR.includes(t.durum)) throw new Hata(`Bu tur "${t.durum}" durumunda; yeni kayıt alınamaz`);
  const y = V.get('SELECT * FROM yolcular WHERE id = ?', id(govde.yolcu_id));
  if (!y) throw new Hata('Yolcu bulunamadı', 404);
  if (y.anonim_tarihi) throw new Hata('Anonimleştirilmiş yolcu tura kaydedilemez');
  const onceki = V.get('SELECT id, durum FROM tur_kayitlari WHERE yolcu_id = ? AND tur_id = ?', y.id, t.id);
  if (onceki) throw new Hata(onceki.durum === 'iptal' ? 'Bu yolcunun bu turdaki kaydı iptal edilmiş; kaydı yeniden etkinleştirin' : 'Yolcu bu tura zaten kayıtlı', 409);
  const cakisan = V.get(`SELECT t.ad FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id
    WHERE k.yolcu_id = ? AND k.durum != 'iptal' AND t.durum != 'iptal' AND t.baslangic <= ? AND t.bitis >= ?`, y.id, t.bitis, t.baslangic);
  if (cakisan) throw new Hata(`Yolcu aynı tarihlerde başka bir tura kayıtlı: ${cakisan.ad}`, 409);
  if (aktifKayitSayisi(t.id) >= t.kapasite) throw new Hata(`Tur kontenjanı dolu (${t.kapasite} kişi)`, 409);

  const tip = Number(govde.oda_tipi);
  const f = V.get('SELECT * FROM tur_fiyatlari WHERE tur_id = ? AND oda_tipi = ?', t.id, tip);
  if (!f) throw new Hata('Bu oda tipi için turda fiyat tanımlı değil');
  let fiyat = f.fiyat;
  if (govde.fiyat !== undefined && govde.fiyat !== '' && Number(govde.fiyat) !== f.fiyat) {
    if (kullanici.rol !== 'yonetici') throw new Hata('Liste fiyatı dışında fiyatı yalnızca yönetici belirleyebilir', 403);
    fiyat = Math.round(Number(govde.fiyat) * 100) / 100;
    if (!Number.isFinite(fiyat) || fiyat < 0) throw new Hata('Fiyat geçersiz');
  }
  const odemeTuru = ODEME_TURLERI.includes(govde.odeme_turu) ? govde.odeme_turu : 'pesin';
  const durum = govde.durum === 'kesin' ? 'kesin' : 'on_kayit';
  const z = simdi();
  const kayitId = V.islem(() => {
    const kid = V.ekle('tur_kayitlari', {
      yolcu_id: y.id, tur_id: t.id, kafile_id: kafileDogrula(t.id, govde.kafile_id), oda_tipi: tip, fiyat, para_birimi: f.para_birimi,
      odeme_turu: odemeTuru, durum, beraber_tercih: metin(govde.beraber_tercih, 300), kayit_tarihi: bugun(), notlar: metin(govde.notlar, 1000),
      olusturan: kullanici.kullanici_adi,
    });
    // Evrak listesi, vize/Nusuk satırı ve (seçildiyse) Albaraka takibi kendiliğinden açılır
    for (const e of V.all('SELECT kod FROM evrak_turleri WHERE aktif = 1')) V.ekle('evraklar', { tur_kayit_id: kid, evrak_kodu: e.kod });
    V.ekle('vize_nusuk', { tur_kayit_id: kid });
    if (odemeTuru === 'albaraka') V.ekle('albaraka_basvurulari', { tur_kayit_id: kid, guncelleyen: kullanici.kullanici_adi, guncelleme: z });
    return kid;
  });
  V.islemKaydet({ kullanici, islem: 'Yolcu tura kaydedildi', varlik: 'tur_kaydi', varlikId: kayitId, yolcuId: y.id,
    ozet: `${t.ad} · ${tip} kişilik · ${odemeTuru}${fiyat !== f.fiyat ? ` · özel fiyat ${fiyat} (liste ${f.fiyat})` : ''}`, ip });
  const uyarilar = [];
  if (!y.pasaport_no_sifreli) uyarilar.push('Yolcunun pasaport numarası girilmemiş');
  else if (!y.pasaport_bitis || y.pasaport_bitis < gunEkle(t.bitis, 183)) uyarilar.push('Pasaport, dönüşten sonra 6 aydan az geçerli veya geçerlilik tarihi girilmemiş');
  return { id: kayitId, uyarilar };
});

function kayitGetir(kayitId) {
  const k = V.get('SELECT k.*, t.durum AS tur_durum, t.ad AS tur_ad FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id WHERE k.id = ?', id(kayitId));
  if (!k) throw new Hata('Tur kaydı bulunamadı', 404);
  return k;
}

rota('PUT', '/api/tur-kayitlari/:id', ({ p, govde, kullanici, ip }) => {
  const k = kayitGetir(p.id);
  if (k.durum === 'iptal') throw new Hata('İptal edilmiş kayıt değiştirilemez; önce yeniden etkinleştirin');
  const d = {};
  if ('kafile_id' in govde) d.kafile_id = kafileDogrula(k.tur_id, govde.kafile_id);
  if ('durum' in govde) { if (!['on_kayit', 'kesin'].includes(govde.durum)) throw new Hata('Geçersiz durum'); d.durum = govde.durum; }
  if ('beraber_tercih' in govde) d.beraber_tercih = metin(govde.beraber_tercih, 300);
  if ('notlar' in govde) d.notlar = metin(govde.notlar, 1000);
  if ('oda_tipi' in govde && Number(govde.oda_tipi) !== k.oda_tipi) {
    const tip = Number(govde.oda_tipi);
    const f = V.get('SELECT * FROM tur_fiyatlari WHERE tur_id = ? AND oda_tipi = ?', k.tur_id, tip);
    if (!f) throw new Hata('Bu oda tipi için turda fiyat tanımlı değil');
    if (V.get('SELECT 1 FROM oda_yerlesimleri WHERE tur_kayit_id = ?', k.id)) throw new Hata('Yolcu bir odaya yerleştirilmiş. Oda tipini değiştirmeden önce odadan çıkarın.');
    d.oda_tipi = tip;
    if (!('fiyat' in govde)) d.fiyat = f.fiyat; // oda tipi değişince liste fiyatı uygulanır
  }
  if ('fiyat' in govde && govde.fiyat !== '' && Number(govde.fiyat) !== k.fiyat) {
    if (kullanici.rol !== 'yonetici') throw new Hata('Fiyatı yalnızca yönetici değiştirebilir', 403);
    d.fiyat = Math.round(Number(govde.fiyat) * 100) / 100;
    if (!Number.isFinite(d.fiyat) || d.fiyat < 0) throw new Hata('Fiyat geçersiz');
  }
  if ('odeme_turu' in govde && govde.odeme_turu !== k.odeme_turu) {
    if (!ODEME_TURLERI.includes(govde.odeme_turu)) throw new Hata('Geçersiz ödeme türü');
    const alb = V.get('SELECT * FROM albaraka_basvurulari WHERE tur_kayit_id = ?', k.id);
    if (k.odeme_turu === 'albaraka' && alb && !['hazirlaniyor', 'red'].includes(alb.durum)) {
      throw new Hata('Albaraka süreci başlamış. Ödeme türünü değiştirmeden önce finansman kaydını "Reddedildi" olarak kapatın.');
    }
    d.odeme_turu = govde.odeme_turu;
  }
  const yeniFiyat = d.fiyat ?? k.fiyat;
  V.islem(() => {
    V.guncelle('tur_kayitlari', k.id, d);
    if (d.odeme_turu) {
      const alb = V.get('SELECT * FROM albaraka_basvurulari WHERE tur_kayit_id = ?', k.id);
      if (d.odeme_turu === 'albaraka' && !alb) V.ekle('albaraka_basvurulari', { tur_kayit_id: k.id, guncelleyen: kullanici.kullanici_adi, guncelleme: simdi() });
      if (d.odeme_turu !== 'albaraka' && alb?.durum === 'hazirlaniyor') V.run('DELETE FROM albaraka_basvurulari WHERE id = ?', alb.id);
    }
  });
  const ad = { kafile_id: 'kafile', durum: 'kayıt durumu', beraber_tercih: 'beraber kalma tercihi', notlar: 'notlar', oda_tipi: 'oda tipi', fiyat: 'fiyat', odeme_turu: 'ödeme türü' };
  const degisen = Object.keys(d).filter((x) => d[x] !== k[x]);
  if (degisen.length) V.islemKaydet({ kullanici, islem: 'Tur kaydı güncellendi', varlik: 'tur_kaydi', varlikId: k.id, yolcuId: k.yolcu_id, ozet: `${k.tur_ad}: ${degisen.map((x) => ad[x]).join(', ')}${d.fiyat !== undefined ? ` (${k.fiyat} → ${d.fiyat})` : ''}`, ip });
  const odenen = Y.odemeOzeti(k.id).odenen;
  return { tamam: true, uyari: odenen > yeniFiyat ? 'Ödenen tutar yeni fiyattan fazla; fark iade edilmeli (Finans).' : null };
});

// Toplu kafile ataması
rota('POST', '/api/turlar/:id/kafile-ata', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const kafileId = kafileDogrula(t.id, govde.kafile_id);
  const idler = (Array.isArray(govde.kayit_idler) ? govde.kayit_idler : []).map(Number).filter(Number.isInteger);
  if (!idler.length) throw new Hata('Yolcu seçin');
  const n = V.islem(() => idler.reduce((say, kid) => say + Number(V.run("UPDATE tur_kayitlari SET kafile_id = ? WHERE id = ? AND tur_id = ? AND durum != 'iptal'", kafileId, kid, t.id).changes), 0));
  V.islemKaydet({ kullanici, islem: 'Toplu kafile ataması', varlik: 'tur', varlikId: t.id, ozet: `${n} yolcu → ${kafileId ? V.get('SELECT ad FROM kafileler WHERE id = ?', kafileId).ad : 'kafilesiz'}`, ip });
  return { guncellenen: n };
});

rota('POST', '/api/tur-kayitlari/:id/iptal', ({ p, govde, kullanici, ip }) => {
  const k = kayitGetir(p.id);
  if (k.durum === 'iptal') throw new Hata('Kayıt zaten iptal');
  const neden = metin(govde.neden, 300);
  if (!neden) throw new Hata('İptal nedeni gerekli');
  V.islem(() => {
    V.run("UPDATE tur_kayitlari SET durum = 'iptal', iptal_nedeni = ? WHERE id = ?", neden, k.id);
    // İptal edilen yolcu oda ve uçuş listelerinden çıkar; ödemeler korunur (iade Finans'tan yapılır)
    V.run('DELETE FROM oda_yerlesimleri WHERE tur_kayit_id = ?', k.id);
    V.run('DELETE FROM ucus_yolculari WHERE tur_kayit_id = ?', k.id);
    V.run("UPDATE mesajlar SET durum = 'iptal' WHERE tur_kayit_id = ? AND durum = 'taslak'", k.id);
  });
  V.islemKaydet({ kullanici, islem: 'Tur kaydı iptal edildi', varlik: 'tur_kaydi', varlikId: k.id, yolcuId: k.yolcu_id, ozet: `${k.tur_ad}: ${neden}`, ip });
  const o = Y.odemeOzeti(k.id);
  return { tamam: true, uyari: o.odenen > 0 ? `Yolcunun ${o.odenen} ${o.para_birimi} ödemesi var; iade gerekiyorsa Finans'tan kaydedin.` : null };
});

rota('POST', '/api/tur-kayitlari/:id/etkinlestir', ({ p, kullanici, ip }) => {
  const k = kayitGetir(p.id);
  if (k.durum !== 'iptal') throw new Hata('Kayıt zaten etkin');
  if (!KAYIT_ACIK_DURUMLAR.includes(k.tur_durum)) throw new Hata('Bu tura artık kayıt alınmıyor');
  const t = turGetir(k.tur_id);
  if (aktifKayitSayisi(t.id) >= t.kapasite) throw new Hata('Tur kontenjanı dolu', 409);
  const cakisan = V.get(`SELECT t.ad FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id
    WHERE k.yolcu_id = ? AND k.id != ? AND k.durum != 'iptal' AND t.durum != 'iptal' AND t.baslangic <= ? AND t.bitis >= ?`, k.yolcu_id, k.id, t.bitis, t.baslangic);
  if (cakisan) throw new Hata(`Yolcu aynı tarihlerde başka bir tura kayıtlı: ${cakisan.ad}`, 409);
  V.run("UPDATE tur_kayitlari SET durum = 'on_kayit', iptal_nedeni = NULL WHERE id = ?", k.id);
  V.islemKaydet({ kullanici, islem: 'İptal edilen tur kaydı yeniden etkinleştirildi', varlik: 'tur_kaydi', varlikId: k.id, yolcuId: k.yolcu_id, ozet: k.tur_ad, ip });
  return { tamam: true };
});

// Yolcu kartından tura kayıt için uygun turlar
rota('GET', '/api/kayit-acik-turlar', ({ q }) => {
  const yolcuId = Number(q.yolcu) || 0;
  return {
    satirlar: V.all(`SELECT t.id, t.kod, t.ad, t.baslangic, t.bitis, t.kapasite, t.durum,
        (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.tur_id = t.id AND k.durum != 'iptal') AS yolcu,
        (SELECT 1 FROM tur_kayitlari k WHERE k.tur_id = t.id AND k.yolcu_id = ?) AS kayitli
      FROM turlar t WHERE t.durum IN ('planlama', 'satista', 'hazirlik') AND t.bitis >= ? ORDER BY t.baslangic`, yolcuId, bugun())
      .map((t) => ({ ...t, fiyatlar: V.all('SELECT oda_tipi, fiyat, para_birimi FROM tur_fiyatlari WHERE tur_id = ? ORDER BY oda_tipi', t.id),
        kafileler: V.all('SELECT id, ad FROM kafileler WHERE tur_id = ? ORDER BY ad', t.id) })),
  };
});

// ============================================================
//  REHBERLER
// ============================================================
function rehberAlanlari(g) {
  const ad = metin(g.ad_soyad, 80);
  if (!ad) throw new Hata('Rehber adı gerekli');
  return { ad_soyad: ad, telefon: Y.telefonBicimle(g.telefon), diller: metin(g.diller, 120), notlar: metin(g.notlar, 500), aktif: g.aktif === false ? 0 : 1 };
}
rota('GET', '/api/rehberler', () => ({ satirlar: V.all('SELECT * FROM rehberler ORDER BY aktif DESC, ad_soyad') }));
rota('POST', '/api/rehberler', ({ govde, kullanici, ip }) => {
  const rid = V.ekle('rehberler', rehberAlanlari(govde));
  V.islemKaydet({ kullanici, islem: 'Rehber eklendi', varlik: 'rehber', varlikId: rid, ozet: govde.ad_soyad, ip });
  return { id: rid };
});
rota('PUT', '/api/rehberler/:id', ({ p, govde, kullanici, ip }) => {
  const r = V.get('SELECT * FROM rehberler WHERE id = ?', id(p.id));
  if (!r) throw new Hata('Rehber bulunamadı', 404);
  V.guncelle('rehberler', r.id, rehberAlanlari(govde));
  V.islemKaydet({ kullanici, islem: 'Rehber güncellendi', varlik: 'rehber', varlikId: r.id, ozet: r.ad_soyad, ip });
  return { tamam: true };
});

// ============================================================
//  KAFİLELER
// ============================================================
function rehberDogrula(v) {
  if (!v) return null;
  const r = V.get('SELECT id FROM rehberler WHERE id = ? AND aktif = 1', Number(v));
  if (!r) throw new Hata('Rehber bulunamadı veya pasif');
  return r.id;
}
rota('POST', '/api/turlar/:id/kafileler', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const ad = metin(govde.ad, 60);
  if (!ad) throw new Hata('Kafile adı gerekli');
  if (V.get('SELECT 1 FROM kafileler WHERE tur_id = ? AND ad = ?', t.id, ad)) throw new Hata('Bu turda aynı adda kafile var');
  const kid = V.ekle('kafileler', { tur_id: t.id, ad, rehber_id: rehberDogrula(govde.rehber_id), notlar: metin(govde.notlar, 500) });
  V.islemKaydet({ kullanici, islem: 'Kafile oluşturuldu', varlik: 'kafile', varlikId: kid, ozet: `${t.ad} · ${ad}`, ip });
  return { id: kid };
});
rota('PUT', '/api/kafileler/:id', ({ p, govde, kullanici, ip }) => {
  const k = V.get('SELECT * FROM kafileler WHERE id = ?', id(p.id));
  if (!k) throw new Hata('Kafile bulunamadı', 404);
  const ad = metin(govde.ad, 60);
  if (!ad) throw new Hata('Kafile adı gerekli');
  if (V.get('SELECT 1 FROM kafileler WHERE tur_id = ? AND ad = ? AND id != ?', k.tur_id, ad, k.id)) throw new Hata('Bu turda aynı adda kafile var');
  V.guncelle('kafileler', k.id, { ad, rehber_id: rehberDogrula(govde.rehber_id), notlar: metin(govde.notlar, 500) });
  V.islemKaydet({ kullanici, islem: 'Kafile güncellendi', varlik: 'kafile', varlikId: k.id, ozet: ad, ip });
  return { tamam: true };
});
rota('DELETE', '/api/kafileler/:id', ({ p, kullanici, ip }) => {
  const k = V.get('SELECT * FROM kafileler WHERE id = ?', id(p.id));
  if (!k) throw new Hata('Kafile bulunamadı', 404);
  V.run('DELETE FROM kafileler WHERE id = ?', k.id); // yolcular ve otobüsler kafilesiz kalır (silinmez)
  V.islemKaydet({ kullanici, islem: 'Kafile silindi', varlik: 'kafile', varlikId: k.id, ozet: k.ad, ip });
  return { tamam: true };
});

// ============================================================
//  OTOBÜS / TRANSFER
// ============================================================
function transferAlanlari(g, t) {
  const guzergah = metin(g.guzergah, 150);
  if (!guzergah) throw new Hata('Güzergâh gerekli');
  if (!tarihMi(g.tarih) || g.tarih < gunEkle(t.baslangic, -1) || g.tarih > gunEkle(t.bitis, 1)) throw new Hata('Transfer tarihi tur tarihleri içinde olmalı');
  const saat = metin(g.saat, 5);
  if (saat && !saatMi(saat)) throw new Hata('Saat SS:DD biçiminde olmalı');
  const kapasite = g.kapasite === '' || g.kapasite == null ? null : Number(g.kapasite);
  if (kapasite !== null && (!Number.isInteger(kapasite) || kapasite < 1 || kapasite > 100)) throw new Hata('Araç kapasitesi 1–100 olmalı');
  return {
    kafile_id: kafileDogrula(t.id, g.kafile_id), guzergah, tarih: g.tarih, saat, firma: metin(g.firma, 100),
    arac_plaka: metin(g.arac_plaka, 20)?.toLocaleUpperCase('tr-TR') || null, sofor_ad: metin(g.sofor_ad, 80), sofor_tel: Y.telefonBicimle(g.sofor_tel),
    kapasite, notlar: metin(g.notlar, 500),
  };
}
rota('POST', '/api/turlar/:id/transferler', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const tid = V.ekle('transferler', { tur_id: t.id, ...transferAlanlari(govde, t) });
  V.islemKaydet({ kullanici, islem: 'Otobüs/transfer eklendi', varlik: 'transfer', varlikId: tid, ozet: `${t.ad} · ${govde.guzergah}`, ip });
  return { id: tid };
});
rota('PUT', '/api/transferler/:id', ({ p, govde, kullanici, ip }) => {
  const tr = V.get('SELECT * FROM transferler WHERE id = ?', id(p.id));
  if (!tr) throw new Hata('Transfer bulunamadı', 404);
  V.guncelle('transferler', tr.id, transferAlanlari(govde, turGetir(tr.tur_id)));
  V.islemKaydet({ kullanici, islem: 'Otobüs/transfer güncellendi', varlik: 'transfer', varlikId: tr.id, ozet: govde.guzergah, ip });
  return { tamam: true };
});
rota('DELETE', '/api/transferler/:id', ({ p, kullanici, ip }) => {
  const tr = V.get('SELECT * FROM transferler WHERE id = ?', id(p.id));
  if (!tr) throw new Hata('Transfer bulunamadı', 404);
  V.run('DELETE FROM transferler WHERE id = ?', tr.id);
  V.islemKaydet({ kullanici, islem: 'Otobüs/transfer silindi', varlik: 'transfer', varlikId: tr.id, ozet: tr.guzergah, ip });
  return { tamam: true };
});
