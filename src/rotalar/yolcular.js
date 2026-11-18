// ============================================================
//  MERKEZİ YOLCU VE CRM
//  Yolcu bir kez kaydedilir; tüm modüller bu kaydı kullanır.
// ============================================================
const V = require('../db');
const Y = require('../yolcu');
const { Hata, rota, YONETICI, id } = require('../yonlendirici');
const { simdi, bugun, metin, tarihMi, adNorm, telefonNorm, pasaportNorm, gunEkle } = require('../yardimci');

// ---------- Kişisel veri görüntüleme kaydı ----------
// Aynı kullanıcı aynı yolcu kartını 10 dakika içinde tekrar açarsa yeni kayıt yazılmaz.
const goruntulemeler = new Map();
function goruntulemeKaydet(kullanici, yolcuId, ip) {
  const a = `${kullanici.id}:${yolcuId}`;
  if (Date.now() - (goruntulemeler.get(a) || 0) < 600_000) return;
  goruntulemeler.set(a, Date.now());
  V.islemKaydet({ kullanici, islem: 'Yolcu kartı görüntülendi', varlik: 'yolcu', varlikId: yolcuId, yolcuId, ip });
}
setInterval(() => { for (const [a, t] of goruntulemeler) if (Date.now() - t > 600_000) goruntulemeler.delete(a); }, 600_000).unref();

function yolcuGetir(yolcuId) {
  const y = V.get('SELECT * FROM yolcular WHERE id = ?', id(yolcuId));
  if (!y) throw new Hata('Yolcu bulunamadı', 404);
  return y;
}
const anonimDegil = (y) => { if (y.anonim_tarihi) throw new Hata('Bu yolcunun kişisel verileri anonimleştirilmiş; değişiklik yapılamaz'); };

const ALAN_ADLARI = {
  ad: 'ad', soyad: 'soyad', cinsiyet: 'cinsiyet', dogum_tarihi: 'doğum tarihi', uyruk: 'uyruk', telefon: 'telefon', eposta: 'e-posta',
  adres: 'adres', acil_ad: 'acil durum kişisi', acil_yakinlik: 'yakınlık', acil_tel: 'acil durum telefonu', pasaport_no_sifreli: 'pasaport no',
  pasaport_ulke: 'pasaport ülkesi', pasaport_bitis: 'pasaport geçerlilik', notlar: 'notlar', iletisim_izni: 'iletişim izni',
};

// ---------- Liste ve arama ----------
rota('GET', '/api/yolcular', ({ q }) => {
  const B = bugun();
  const boyut = 25;
  const sayfa = Math.max(1, Number(q.sayfa) || 1);
  const ara = String(q.ara || '').trim().slice(0, 60);
  const filtre = ['aktif', 'gecmis', 'tursuz', 'anonim'].includes(q.filtre) ? q.filtre : 'tum';

  let satirlar = V.all(`SELECT y.*,
      (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.yolcu_id = y.id AND k.durum != 'iptal') AS tur_sayisi,
      (SELECT COUNT(*) FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id WHERE k.yolcu_id = y.id AND k.durum != 'iptal' AND t.bitis >= ?) AS aktif_tur,
      (SELECT t.ad || '|' || t.baslangic FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id WHERE k.yolcu_id = y.id AND k.durum != 'iptal' ORDER BY t.baslangic DESC LIMIT 1) AS son_tur
    FROM yolcular y ORDER BY y.id DESC`, B);

  if (filtre === 'anonim') satirlar = satirlar.filter((y) => y.anonim_tarihi);
  else satirlar = satirlar.filter((y) => !y.anonim_tarihi);
  if (filtre === 'aktif') satirlar = satirlar.filter((y) => y.aktif_tur > 0);
  if (filtre === 'gecmis') satirlar = satirlar.filter((y) => y.tur_sayisi > 0 && !y.aktif_tur);
  if (filtre === 'tursuz') satirlar = satirlar.filter((y) => !y.tur_sayisi);

  if (ara) {
    const a = adNorm(ara);
    const tel = telefonNorm(ara);
    const pasOzet = /^[A-Za-z0-9<\s]{5,12}$/.test(ara) && /\d/.test(ara) ? Y.pasaportOzeti(ara) : null;
    satirlar = satirlar.filter((y) =>
      adNorm(`${y.ad} ${y.soyad}`).includes(a) || adNorm(`${y.soyad} ${y.ad}`).includes(a) ||
      y.kayit_no.toLowerCase().includes(ara.toLowerCase()) ||
      (tel.length >= 4 && telefonNorm(y.telefon).includes(tel)) ||
      (y.eposta && y.eposta.includes(ara.toLowerCase())) ||
      (pasOzet && y.pasaport_ozet === pasOzet));
  }
  const toplam = satirlar.length;
  return {
    toplam, sayfa, boyut,
    satirlar: satirlar.slice((sayfa - 1) * boyut, sayfa * boyut).map((y) => {
      const [ad, tarih] = (y.son_tur || '').split('|');
      return { ...Y.ozetBilgi(y), eposta: y.eposta, tur_sayisi: y.tur_sayisi, aktif_tur: y.aktif_tur, son_tur: y.son_tur ? { ad, baslangic: tarih } : null };
    }),
  };
});

// ---------- Mükerrer kontrolü (kayıttan önce formdan çağrılır) ----------
rota('POST', '/api/yolcular/mukerrer-kontrol', ({ govde }) => {
  const p = pasaportNorm(govde.pasaport_no);
  return {
    adaylar: Y.mukerrerAdaylar({
      ad: metin(govde.ad, 60), soyad: metin(govde.soyad, 60), telefon: govde.telefon, dogum_tarihi: tarihMi(govde.dogum_tarihi) ? govde.dogum_tarihi : null,
      pasaport_ozet: p ? Y.pasaportOzeti(p) : null,
    }, Number(govde.haric_id) || 0),
  };
});

// ---------- Yeni yolcu ----------
rota('POST', '/api/yolcular', ({ govde, kullanici, ip }) => {
  const alanlar = Y.yolcuAlanlari(govde);
  const adaylar = Y.mukerrerAdaylar({ ...alanlar, pasaport_ozet: alanlar.pasaport_ozet });
  const kesin = adaylar.find((a) => a.kesin);
  if (kesin) throw new Hata(`Bu pasaport numarası ${kesin.kayit_no} numaralı yolcuda kayıtlı (${kesin.ad_soyad}). Yeni kayıt açılmaz; mevcut kaydı kullanın.`, 409, { adaylar, kesin: true });
  if (adaylar.length && govde.mukerrer_onay !== true) throw new Hata('Bu kişi zaten kayıtlı olabilir. Lütfen kontrol edin.', 409, { adaylar, kesin: false });

  const z = simdi();
  const izin = govde.iletisim_izni === true;
  const yeniId = V.islem(() => V.ekle('yolcular', {
    ...alanlar, kayit_no: V.yeniYolcuNo(),
    iletisim_izni: izin ? 1 : 0, iletisim_izin_tarihi: izin ? z : null,
    kvkk_onay_tarihi: govde.kvkk_onay === true ? z : null, olusturma: z,
  }));
  V.islemKaydet({ kullanici, islem: 'Yolcu kaydedildi', varlik: 'yolcu', varlikId: yeniId, yolcuId: yeniId, ozet: [govde.kaynak === 'mrz' && 'Pasaport taramasıyla', adaylar.length && 'Olası mükerrer uyarısına rağmen personel onayıyla'].filter(Boolean).join(' · ') || null, ip });
  return { id: yeniId, kayit_no: V.get('SELECT kayit_no FROM yolcular WHERE id = ?', yeniId).kayit_no };
});

// ---------- Yolcu kartı (CRM) ----------
rota('GET', '/api/yolcular/:id', ({ p, kullanici, ip }) => {
  const y = yolcuGetir(p.id);
  goruntulemeKaydet(kullanici, y.id, ip);
  const B = bugun();
  const turlar = V.all(`SELECT k.*, t.kod AS tur_kod, t.ad AS tur_ad, t.baslangic, t.bitis, t.durum AS tur_durum, kf.ad AS kafile_ad,
      (SELECT COUNT(*) FROM evraklar e WHERE e.tur_kayit_id = k.id AND e.durum IN ('eksik', 'red')) AS eksik_evrak,
      (SELECT vize_durum FROM vize_nusuk v WHERE v.tur_kayit_id = k.id) AS vize_durum,
      (SELECT nusuk_durum FROM vize_nusuk v WHERE v.tur_kayit_id = k.id) AS nusuk_durum,
      (SELECT durum FROM albaraka_basvurulari a WHERE a.tur_kayit_id = k.id) AS albaraka_durum
    FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id LEFT JOIN kafileler kf ON kf.id = k.kafile_id
    WHERE k.yolcu_id = ? ORDER BY t.baslangic DESC`, y.id)
    .map((k) => ({ ...k, odeme: Y.odemeOzeti(k.id), zaman: k.bitis < B ? 'gecmis' : k.baslangic > B ? 'gelecek' : 'yolda' }));

  return {
    yolcu: Y.kartBilgisi(y),
    turlar,
    gorusmeler: V.all('SELECT g.*, t.ad AS tur_ad FROM gorusmeler g LEFT JOIN tur_kayitlari k ON k.id = g.tur_kayit_id LEFT JOIN turlar t ON t.id = k.tur_id WHERE g.yolcu_id = ? ORDER BY g.zaman DESC', y.id),
    talepler: V.all(`SELECT tl.*, ku.ad_soyad AS atanan_ad, t.ad AS tur_ad FROM talepler tl LEFT JOIN kullanicilar ku ON ku.id = tl.atanan_id
      LEFT JOIN tur_kayitlari k ON k.id = tl.tur_kayit_id LEFT JOIN turlar t ON t.id = k.tur_id
      WHERE tl.yolcu_id = ? ORDER BY CASE tl.durum WHEN 'acik' THEN 0 WHEN 'islemde' THEN 1 ELSE 2 END, tl.olusturma DESC`, y.id),
    mesajlar: V.all("SELECT id, sablon_kodu, kanal, metin, planlanan, durum, gonderim_yolu, gonderen, gonderim_zamani FROM mesajlar WHERE yolcu_id = ? ORDER BY planlanan DESC LIMIT 50", y.id),
    islemler: kullanici.rol === 'yonetici' ? V.all('SELECT zaman, kullanici_adi, islem, ozet FROM islem_gecmisi WHERE yolcu_id = ? ORDER BY id DESC LIMIT 40', y.id) : null,
    kullanicilar: V.all('SELECT id, ad_soyad FROM kullanicilar WHERE aktif = 1 ORDER BY ad_soyad'),
    pasaport_uyari: y.pasaport_bitis && turlar.some((k) => k.zaman !== 'gecmis' && k.durum !== 'iptal' && y.pasaport_bitis < gunEkle(k.bitis, 183)) ? 'Pasaport, dönüş tarihinden sonra 6 aydan az geçerli' : null,
  };
});

// ---------- Pasaport numarasını aç (kayıt altına alınır) ----------
rota('POST', '/api/yolcular/:id/pasaport', ({ p, kullanici, ip }) => {
  const y = yolcuGetir(p.id);
  if (!y.pasaport_no_sifreli) throw new Hata('Pasaport numarası girilmemiş', 404);
  V.islemKaydet({ kullanici, islem: 'Pasaport numarası açıkça görüntülendi', varlik: 'yolcu', varlikId: y.id, yolcuId: y.id, ip });
  return { pasaport_no: Y.pasaportCoz(y) };
});

// ---------- Güncelle ----------
rota('PUT', '/api/yolcular/:id', ({ p, govde, kullanici, ip }) => {
  const y = yolcuGetir(p.id);
  anonimDegil(y);
  const alanlar = Y.yolcuAlanlari(govde, { kismi: true });
  if ('pasaport_ozet' in alanlar && alanlar.pasaport_ozet === y.pasaport_ozet) { delete alanlar.pasaport_ozet; delete alanlar.pasaport_no_sifreli; }
  if (alanlar.pasaport_ozet) {
    const r = V.get('SELECT kayit_no, ad, soyad FROM yolcular WHERE pasaport_ozet = ? AND id != ?', alanlar.pasaport_ozet, y.id);
    if (r) throw new Hata(`Bu pasaport numarası ${r.kayit_no} numaralı yolcuda kayıtlı (${r.ad} ${r.soyad})`, 409);
  }
  if ('iletisim_izni' in govde) {
    const izin = govde.iletisim_izni === true ? 1 : 0;
    if (izin !== y.iletisim_izni) { alanlar.iletisim_izni = izin; alanlar.iletisim_izin_tarihi = izin ? simdi() : null; }
  }
  const degisen = Object.keys(alanlar).filter((k) => k in ALAN_ADLARI && (k === 'pasaport_no_sifreli' || alanlar[k] !== y[k]));
  if (!degisen.length) return { tamam: true, degisen: [] };
  V.guncelle('yolcular', y.id, { ...alanlar, guncelleme: simdi() });
  // Değerler değil yalnızca alan adları kaydedilir (işlem geçmişine kişisel veri yazılmaz)
  V.islemKaydet({ kullanici, islem: 'Yolcu bilgileri güncellendi', varlik: 'yolcu', varlikId: y.id, yolcuId: y.id, ozet: degisen.map((k) => ALAN_ADLARI[k]).join(', ') + (govde.kaynak === 'mrz' ? ' (pasaport taramasıyla)' : ''), ip });
  return { tamam: true, degisen };
});

// ---------- Sil (yalnızca hiç tura kaydedilmemiş, yanlışlıkla açılmış kayıt) ----------
rota('DELETE', '/api/yolcular/:id', ({ p, kullanici, ip }) => {
  const y = yolcuGetir(p.id);
  if (V.get('SELECT 1 FROM tur_kayitlari WHERE yolcu_id = ?', y.id)) throw new Hata('Tura kaydı olan yolcu silinemez. Kişisel verileri silmek için anonimleştirin.');
  V.run('DELETE FROM yolcular WHERE id = ?', y.id);
  V.islemKaydet({ kullanici, islem: 'Yolcu kaydı silindi', varlik: 'yolcu', varlikId: y.id, yolcuId: y.id, ozet: y.kayit_no, ip });
  return { tamam: true };
}, { roller: YONETICI });

// ---------- KVKK: anonimleştirme ----------
function anonimlestirilebilir(yolcuId) {
  const aktif = V.get(`SELECT t.ad FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id
    WHERE k.yolcu_id = ? AND k.durum != 'iptal' AND t.bitis >= ?`, yolcuId, bugun());
  if (aktif) return `Yolcunun devam eden veya gelecek bir turu var (${aktif.ad})`;
  return null;
}

rota('POST', '/api/yolcular/:id/anonimlestir', ({ p, govde, kullanici, ip }) => {
  const y = yolcuGetir(p.id);
  anonimDegil(y);
  const engel = anonimlestirilebilir(y.id);
  if (engel) throw new Hata(engel);
  if (String(govde.onay || '').trim().toUpperCase() !== y.kayit_no.toUpperCase()) throw new Hata('Onaylamak için yolcunun kayıt numarasını yazın');
  const z = simdi();
  V.islem(() => {
    V.guncelle('yolcular', y.id, {
      ad: 'Anonim', soyad: y.kayit_no, cinsiyet: null, dogum_tarihi: null, uyruk: null, telefon: null, eposta: null, adres: null,
      acil_ad: null, acil_yakinlik: null, acil_tel: null, pasaport_no_sifreli: null, pasaport_ozet: null, pasaport_ulke: null, pasaport_bitis: null,
      notlar: null, iletisim_izni: 0, iletisim_izin_tarihi: null, anonim_tarihi: z, guncelleme: z,
    });
    V.run("UPDATE gorusmeler SET konu = 'Anonimleştirildi', ozet = NULL WHERE yolcu_id = ?", y.id);
    V.run("UPDATE talepler SET aciklama = 'Anonimleştirildi' WHERE yolcu_id = ?", y.id);
    V.run("UPDATE mesajlar SET metin = '[anonimleştirildi]' WHERE yolcu_id = ?", y.id);
    V.run('UPDATE anketler SET yorum = NULL, oneri = NULL WHERE tur_kayit_id IN (SELECT id FROM tur_kayitlari WHERE yolcu_id = ?)', y.id);
    V.run("UPDATE tur_kayitlari SET beraber_tercih = NULL, notlar = NULL WHERE yolcu_id = ?", y.id);
    V.run("UPDATE vize_nusuk SET vize_no_sifreli = NULL, aciklama = NULL WHERE tur_kayit_id IN (SELECT id FROM tur_kayitlari WHERE yolcu_id = ?)", y.id);
  });
  V.islemKaydet({ kullanici, islem: 'Yolcu kişisel verileri anonimleştirildi (KVKK)', varlik: 'yolcu', varlikId: y.id, yolcuId: y.id, ozet: `${y.kayit_no} · mali kayıtlar yasal saklama için korundu`, ip });
  return { tamam: true };
}, { roller: YONETICI });

rota('GET', '/api/kvkk/saklama', () => {
  const ay = Number(V.ayarlar().kvkk_saklama_ay) || 24;
  const sinir = (() => { const d = new Date(); d.setMonth(d.getMonth() - ay); return d.toISOString().slice(0, 10); })();
  const satirlar = V.all(`SELECT y.*, (SELECT MAX(t.bitis) FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id WHERE k.yolcu_id = y.id) AS son_donus
    FROM yolcular y WHERE y.anonim_tarihi IS NULL`)
    .filter((y) => (y.son_donus ? y.son_donus < sinir : y.olusturma.slice(0, 10) < sinir))
    .map((y) => ({ ...Y.ozetBilgi(y), son_donus: y.son_donus, olusturma: y.olusturma }));
  return { ay, sinir, satirlar };
}, { roller: YONETICI });

// ---------- Görüşmeler ----------
const KANALLAR = ['telefon', 'whatsapp', 'yuz_yuze', 'eposta', 'sms', 'diger'];
function turKaydiDogrula(yolcuId, turKayitId) {
  if (!turKayitId) return null;
  const k = V.get('SELECT id FROM tur_kayitlari WHERE id = ? AND yolcu_id = ?', Number(turKayitId), yolcuId);
  if (!k) throw new Hata('Seçilen tur bu yolcuya ait değil');
  return k.id;
}

rota('POST', '/api/yolcular/:id/gorusmeler', ({ p, govde, kullanici, ip }) => {
  const y = yolcuGetir(p.id);
  anonimDegil(y);
  if (!KANALLAR.includes(govde.kanal)) throw new Hata('Görüşme kanalı seçin');
  const konu = metin(govde.konu, 120);
  if (!konu) throw new Hata('Konu gerekli');
  const takip = metin(govde.sonraki_takip, 10);
  if (takip && !tarihMi(takip)) throw new Hata('Takip tarihi geçersiz');
  const gid = V.ekle('gorusmeler', {
    yolcu_id: y.id, tur_kayit_id: turKaydiDogrula(y.id, govde.tur_kayit_id), kanal: govde.kanal, yon: govde.yon === 'giden' ? 'giden' : 'gelen',
    konu, ozet: metin(govde.ozet, 2000), sonraki_takip: takip, personel: kullanici.ad_soyad, zaman: simdi(),
  });
  V.islemKaydet({ kullanici, islem: 'Görüşme kaydedildi', varlik: 'gorusme', varlikId: gid, yolcuId: y.id, ozet: konu, ip });
  return { id: gid };
});

rota('GET', '/api/gorusmeler/takip', () => {
  const B = bugun();
  return {
    satirlar: V.all(`SELECT g.*, y.ad || ' ' || y.soyad AS ad_soyad, y.kayit_no FROM gorusmeler g JOIN yolcular y ON y.id = g.yolcu_id
      WHERE g.sonraki_takip BETWEEN ? AND ? AND y.anonim_tarihi IS NULL
        AND NOT EXISTS (SELECT 1 FROM gorusmeler g2 WHERE g2.yolcu_id = g.yolcu_id AND g2.zaman > g.zaman)
      ORDER BY g.sonraki_takip`, gunEkle(B, -14), gunEkle(B, 14)),
  };
});

// ---------- Talepler ----------
const TALEP_DURUMLARI = ['acik', 'islemde', 'cozuldu', 'iptal'];
const ONCELIKLER = ['dusuk', 'normal', 'yuksek'];
const atananDogrula = (v) => {
  if (!v) return null;
  const k = V.get('SELECT id FROM kullanicilar WHERE id = ? AND aktif = 1', Number(v));
  if (!k) throw new Hata('Atanan kullanıcı bulunamadı');
  return k.id;
};

rota('POST', '/api/yolcular/:id/talepler', ({ p, govde, kullanici, ip }) => {
  const y = yolcuGetir(p.id);
  anonimDegil(y);
  const kategori = metin(govde.kategori, 60);
  const aciklama = metin(govde.aciklama, 2000);
  if (!kategori || !aciklama) throw new Hata('Kategori ve açıklama gerekli');
  const son = metin(govde.son_tarih, 10);
  if (son && !tarihMi(son)) throw new Hata('Son tarih geçersiz');
  const tid = V.ekle('talepler', {
    yolcu_id: y.id, tur_kayit_id: turKaydiDogrula(y.id, govde.tur_kayit_id), kategori, aciklama,
    oncelik: ONCELIKLER.includes(govde.oncelik) ? govde.oncelik : 'normal', atanan_id: atananDogrula(govde.atanan_id),
    son_tarih: son, olusturan: kullanici.ad_soyad, olusturma: simdi(),
  });
  V.islemKaydet({ kullanici, islem: 'Talep oluşturuldu', varlik: 'talep', varlikId: tid, yolcuId: y.id, ozet: kategori, ip });
  return { id: tid };
});

rota('PUT', '/api/talepler/:id', ({ p, govde, kullanici, ip }) => {
  const t = V.get('SELECT * FROM talepler WHERE id = ?', id(p.id));
  if (!t) throw new Hata('Talep bulunamadı', 404);
  const d = {};
  if ('durum' in govde) {
    if (!TALEP_DURUMLARI.includes(govde.durum)) throw new Hata('Geçersiz durum');
    d.durum = govde.durum;
    d.kapanis = ['cozuldu', 'iptal'].includes(govde.durum) ? simdi() : null;
  }
  if ('oncelik' in govde) { if (!ONCELIKLER.includes(govde.oncelik)) throw new Hata('Geçersiz öncelik'); d.oncelik = govde.oncelik; }
  if ('atanan_id' in govde) d.atanan_id = atananDogrula(govde.atanan_id);
  if ('son_tarih' in govde) { d.son_tarih = metin(govde.son_tarih, 10); if (d.son_tarih && !tarihMi(d.son_tarih)) throw new Hata('Son tarih geçersiz'); }
  V.guncelle('talepler', t.id, d);
  V.islemKaydet({ kullanici, islem: 'Talep güncellendi', varlik: 'talep', varlikId: t.id, yolcuId: t.yolcu_id, ozet: Object.keys(d).filter((k) => k !== 'kapanis').join(', '), ip });
  return { tamam: true };
});

rota('GET', '/api/talepler', ({ q, kullanici }) => {
  const kosul = [], deger = [];
  if (q.durum === 'kapali') kosul.push("tl.durum IN ('cozuldu', 'iptal')");
  else kosul.push("tl.durum IN ('acik', 'islemde')");
  if (q.atanan === 'ben') { kosul.push('tl.atanan_id = ?'); deger.push(kullanici.id); }
  return {
    satirlar: V.all(`SELECT tl.*, y.ad || ' ' || y.soyad AS ad_soyad, y.kayit_no, ku.ad_soyad AS atanan_ad
      FROM talepler tl JOIN yolcular y ON y.id = tl.yolcu_id LEFT JOIN kullanicilar ku ON ku.id = tl.atanan_id
      WHERE ${kosul.join(' AND ')}
      ORDER BY CASE tl.oncelik WHEN 'yuksek' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, COALESCE(tl.son_tarih, '9999'), tl.olusturma DESC LIMIT 200`, ...deger),
  };
});

module.exports = { anonimlestirilebilir };
