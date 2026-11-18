// ============================================================
//  OTEL VE ODALAMA
//  Mekke ve Medine konaklamaları ayrı yönetilir. Odalar 2/3/4 kişilik gruplardır;
//  ODA NUMARASI YOKTUR. Kimin kiminle kalacağını personel belirler.
//  Kapasite, aynı konaklamada tekrar yerleştirme ve tur tutarlılığı veritabanı
//  tetikleyicileriyle de korunur (sema.js).
// ============================================================
const V = require('../db');
const { Hata, rota, YONETICI, id } = require('../yonlendirici');
const { metin, tarihMi, simdi, adaGoreSirala } = require('../yardimci');

const SEHIR_ADI = { mekke: 'Mekke', medine: 'Medine' };

// ---------- Oteller ----------
function otelAlanlari(g) {
  const ad = metin(g.ad, 120);
  if (!ad) throw new Hata('Otel adı gerekli');
  if (!SEHIR_ADI[g.sehir]) throw new Hata('Şehir Mekke veya Medine olmalı');
  return { ad, sehir: g.sehir, adres: metin(g.adres, 300), telefon: metin(g.telefon, 30), harem_mesafe: metin(g.harem_mesafe, 40), aktif: g.aktif === false ? 0 : 1 };
}
rota('GET', '/api/oteller', () => ({ satirlar: V.all('SELECT * FROM oteller ORDER BY aktif DESC, sehir, ad') }));
rota('POST', '/api/oteller', ({ govde, kullanici, ip }) => {
  const o = otelAlanlari(govde);
  if (V.get('SELECT 1 FROM oteller WHERE ad = ? AND sehir = ?', o.ad, o.sehir)) throw new Hata('Bu şehirde aynı adda otel var');
  const oid = V.ekle('oteller', o);
  V.islemKaydet({ kullanici, islem: 'Otel eklendi', varlik: 'otel', varlikId: oid, ozet: `${SEHIR_ADI[o.sehir]} · ${o.ad}`, ip });
  return { id: oid };
});
rota('PUT', '/api/oteller/:id', ({ p, govde, kullanici, ip }) => {
  const otel = V.get('SELECT * FROM oteller WHERE id = ?', id(p.id));
  if (!otel) throw new Hata('Otel bulunamadı', 404);
  const o = otelAlanlari(govde);
  if (o.sehir !== otel.sehir && V.get('SELECT 1 FROM konaklamalar WHERE otel_id = ?', otel.id)) throw new Hata('Konaklamada kullanılan otelin şehri değiştirilemez');
  if (V.get('SELECT 1 FROM oteller WHERE ad = ? AND sehir = ? AND id != ?', o.ad, o.sehir, otel.id)) throw new Hata('Bu şehirde aynı adda otel var');
  V.guncelle('oteller', otel.id, o);
  V.islemKaydet({ kullanici, islem: 'Otel güncellendi', varlik: 'otel', varlikId: otel.id, ozet: o.ad, ip });
  return { tamam: true };
});

// ---------- Konaklamalar (tur başına Mekke / Medine) ----------
function turGetir(turId) {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', id(turId));
  if (!t) throw new Hata('Tur bulunamadı', 404);
  return t;
}
function konaklamaGetir(kId) {
  const k = V.get(`SELECT k.*, o.ad AS otel_ad, o.adres AS otel_adres, o.harem_mesafe, t.ad AS tur_ad, t.kod AS tur_kod, t.baslangic, t.bitis
    FROM konaklamalar k JOIN oteller o ON o.id = k.otel_id JOIN turlar t ON t.id = k.tur_id WHERE k.id = ?`, id(kId));
  if (!k) throw new Hata('Konaklama bulunamadı', 404);
  return k;
}
function konaklamaAlanlari(g, t, haricId = 0) {
  if (!SEHIR_ADI[g.sehir]) throw new Hata('Şehir Mekke veya Medine olmalı');
  const otel = V.get('SELECT * FROM oteller WHERE id = ? AND aktif = 1', Number(g.otel_id));
  if (!otel) throw new Hata('Otel seçin');
  if (otel.sehir !== g.sehir) throw new Hata(`${otel.ad} ${SEHIR_ADI[otel.sehir]} otelidir; ${SEHIR_ADI[g.sehir]} konaklamasına seçilemez`);
  if (!tarihMi(g.giris) || !tarihMi(g.cikis)) throw new Hata('Giriş ve çıkış tarihleri gerekli');
  if (g.cikis <= g.giris) throw new Hata('Çıkış tarihi girişten sonra olmalı');
  if (g.giris < t.baslangic || g.cikis > t.bitis) throw new Hata('Konaklama tarihleri tur tarihleri içinde olmalı');
  // Aynı turda konaklamalar üst üste binemez (çıkış günü bir sonrakinin giriş günü olabilir)
  const cakisan = V.get(`SELECT k.sehir, o.ad FROM konaklamalar k JOIN oteller o ON o.id = k.otel_id
    WHERE k.tur_id = ? AND k.id != ? AND k.giris < ? AND ? < k.cikis`, t.id, haricId, g.cikis, g.giris);
  if (cakisan) throw new Hata(`Tarihler ${SEHIR_ADI[cakisan.sehir]} · ${cakisan.ad} konaklamasıyla çakışıyor`);
  return { sehir: g.sehir, otel_id: otel.id, giris: g.giris, cikis: g.cikis };
}

rota('GET', '/api/turlar/:id/konaklamalar', ({ p }) => {
  const t = turGetir(p.id);
  return {
    tur: t,
    konaklamalar: V.all(`SELECT k.*, o.ad AS otel_ad, o.harem_mesafe,
        (SELECT COUNT(*) FROM oda_gruplari g WHERE g.konaklama_id = k.id) AS oda,
        (SELECT COUNT(*) FROM oda_yerlesimleri y WHERE y.konaklama_id = k.id) AS yerlesen
      FROM konaklamalar k JOIN oteller o ON o.id = k.otel_id WHERE k.tur_id = ? ORDER BY k.giris`, t.id),
    yolcu: V.get("SELECT COUNT(*) AS n FROM tur_kayitlari WHERE tur_id = ? AND durum != 'iptal'", t.id).n,
    oteller: V.all('SELECT * FROM oteller WHERE aktif = 1 ORDER BY sehir, ad'),
  };
});

rota('POST', '/api/turlar/:id/konaklamalar', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const o = konaklamaAlanlari(govde, t);
  if (V.get('SELECT 1 FROM konaklamalar WHERE tur_id = ? AND sehir = ? AND otel_id = ?', t.id, o.sehir, o.otel_id)) throw new Hata('Bu otel bu turda zaten tanımlı');
  const kid = V.ekle('konaklamalar', { tur_id: t.id, ...o });
  V.islemKaydet({ kullanici, islem: 'Konaklama eklendi', varlik: 'konaklama', varlikId: kid, ozet: `${t.ad} · ${SEHIR_ADI[o.sehir]}`, ip });
  return { id: kid };
});

rota('PUT', '/api/konaklamalar/:id', ({ p, govde, kullanici, ip }) => {
  const k = konaklamaGetir(p.id);
  const o = konaklamaAlanlari(govde, turGetir(k.tur_id), k.id);
  if (o.sehir !== k.sehir && V.get('SELECT 1 FROM oda_gruplari WHERE konaklama_id = ?', k.id)) throw new Hata('Odalama yapılmış konaklamanın şehri değiştirilemez');
  V.guncelle('konaklamalar', k.id, o);
  V.islemKaydet({ kullanici, islem: 'Konaklama güncellendi', varlik: 'konaklama', varlikId: k.id, ozet: `${k.tur_ad} · ${SEHIR_ADI[o.sehir]}`, ip });
  return { tamam: true };
});

rota('DELETE', '/api/konaklamalar/:id', ({ p, q, kullanici, ip }) => {
  const k = konaklamaGetir(p.id);
  const oda = V.get('SELECT COUNT(*) AS n FROM oda_gruplari WHERE konaklama_id = ?', k.id).n;
  if (oda && q.onay !== '1') throw new Hata(`Bu konaklamada ${oda} oda oluşturulmuş. Silmek odalamayı da siler; onaylayın.`, 409, { onay_gerekli: true });
  V.run('DELETE FROM konaklamalar WHERE id = ?', k.id);
  V.islemKaydet({ kullanici, islem: 'Konaklama silindi', varlik: 'konaklama', varlikId: k.id, ozet: `${k.tur_ad} · ${SEHIR_ADI[k.sehir]} · ${k.otel_ad} (${oda} oda)`, ip });
  return { tamam: true };
});

// ---------- Odalama görünümü ----------
const yas = (d) => (d ? Math.floor((Date.now() - new Date(d)) / (365.25 * 86400_000)) : null);

function odalamaVerisi(k) {
  const ham = V.all(`SELECT k.id, k.oda_tipi, k.kafile_id, k.beraber_tercih, k.durum, y.id AS yolcu_id, y.ad, y.soyad, y.cinsiyet, y.dogum_tarihi, kf.ad AS kafile_ad
    FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id LEFT JOIN kafileler kf ON kf.id = k.kafile_id
    WHERE k.tur_id = ? AND k.durum != 'iptal'`, k.tur_id);
  const kayitlar = adaGoreSirala(ham)
    .map(({ dogum_tarihi, ...r }) => ({ ...r, ad_soyad: `${r.ad} ${r.soyad}`, yas: yas(dogum_tarihi) }));
  const harita = new Map(kayitlar.map((r) => [r.id, r]));
  const yerlesim = V.all('SELECT * FROM oda_yerlesimleri WHERE konaklama_id = ? ORDER BY id', k.id);
  const odalar = V.all('SELECT * FROM oda_gruplari WHERE konaklama_id = ? ORDER BY tip, id', k.id).map((g) => {
    const kisiler = yerlesim.filter((y) => y.oda_grubu_id === g.id).map((y) => harita.get(y.tur_kayit_id)).filter(Boolean);
    return { ...g, kisiler, uyarilar: odaUyarilari(g.tip, kisiler) };
  });
  const yerlesenler = new Set(yerlesim.map((y) => y.tur_kayit_id));
  return { konaklama: k, odalar, yerlesmemis: kayitlar.filter((r) => !yerlesenler.has(r.id)), toplam: kayitlar.length };
}

/** Odadaki olası sorunlar: personeli uyarır, engellemez (aile odaları karma olabilir) */
function odaUyarilari(tip, kisiler) {
  const u = [];
  const farkliTip = kisiler.filter((x) => x.oda_tipi !== tip);
  if (farkliTip.length) u.push(`${farkliTip.map((x) => x.ad_soyad).join(', ')} ${farkliTip.length > 1 ? 'kayıtlarında' : 'kaydında'} oda tipi farklı (${[...new Set(farkliTip.map((x) => `${x.oda_tipi} kişilik`))].join(', ')})`);
  const c = new Set(kisiler.map((x) => x.cinsiyet).filter(Boolean));
  if (c.size > 1) u.push('Kadın ve erkek aynı odada (aile değilse kontrol edin)');
  return u;
}

rota('GET', '/api/konaklamalar/:id/odalama', ({ p }) => odalamaVerisi(konaklamaGetir(p.id)));

function kayitlariDogrula(k, idler) {
  const temiz = [...new Set((Array.isArray(idler) ? idler : []).map(Number).filter(Number.isInteger))];
  if (!temiz.length) throw new Hata('Yolcu seçin');
  const kayitlar = temiz.map((kid) => {
    const r = V.get(`SELECT k.id, k.oda_tipi, k.durum, y.ad || ' ' || y.soyad AS ad_soyad, y.cinsiyet FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id
      WHERE k.id = ? AND k.tur_id = ?`, kid, k.tur_id);
    if (!r) throw new Hata('Seçilen yolcu bu tura kayıtlı değil');
    if (r.durum === 'iptal') throw new Hata(`${r.ad_soyad} kaydı iptal edilmiş`);
    const yer = V.get('SELECT 1 FROM oda_yerlesimleri WHERE konaklama_id = ? AND tur_kayit_id = ?', k.id, kid);
    if (yer) throw new Hata(`${r.ad_soyad} bu otelde zaten bir odada`);
    return r;
  });
  return kayitlar;
}

// Oda oluştur ve seçilen yolcuları yerleştir (tek işlem)
rota('POST', '/api/konaklamalar/:id/odalar', ({ p, govde, kullanici, ip }) => {
  const k = konaklamaGetir(p.id);
  const tip = Number(govde.tip);
  if (![2, 3, 4].includes(tip)) throw new Hata('Oda 2, 3 veya 4 kişilik olmalı');
  const kayitlar = kayitlariDogrula(k, govde.kayit_idler);
  if (kayitlar.length > tip) throw new Hata(`${tip} kişilik odaya en fazla ${tip} kişi yerleşir (${kayitlar.length} seçildi)`);
  const uyarilar = odaUyarilari(tip, kayitlar);
  if (uyarilar.length && govde.uyari_onay !== true) throw new Hata('Odada dikkat edilmesi gereken durumlar var', 409, { uyarilar, onay_gerekli: true });
  const odaId = V.islem(() => {
    const oid = V.ekle('oda_gruplari', { konaklama_id: k.id, tip, etiket: metin(govde.etiket, 60), notlar: metin(govde.notlar, 300) });
    for (const r of kayitlar) V.ekle('oda_yerlesimleri', { oda_grubu_id: oid, konaklama_id: k.id, tur_kayit_id: r.id });
    return oid;
  });
  V.islemKaydet({ kullanici, islem: 'Oda oluşturuldu', varlik: 'oda', varlikId: odaId, ozet: `${k.tur_ad} · ${SEHIR_ADI[k.sehir]} · ${tip} kişilik · ${kayitlar.length} kişi${uyarilar.length ? ' (uyarı onaylandı)' : ''}`, ip });
  return { id: odaId };
});

function odaGetir(odaId) {
  const g = V.get('SELECT * FROM oda_gruplari WHERE id = ?', id(odaId));
  if (!g) throw new Hata('Oda bulunamadı', 404);
  return { oda: g, k: konaklamaGetir(g.konaklama_id) };
}

rota('POST', '/api/odalar/:id/yolcular', ({ p, govde, kullanici, ip }) => {
  const { oda, k } = odaGetir(p.id);
  const [r] = kayitlariDogrula(k, [govde.tur_kayit_id]);
  const mevcut = V.all(`SELECT k.oda_tipi, k.id, y.ad || ' ' || y.soyad AS ad_soyad, y.cinsiyet FROM oda_yerlesimleri o JOIN tur_kayitlari k ON k.id = o.tur_kayit_id
    JOIN yolcular y ON y.id = k.yolcu_id WHERE o.oda_grubu_id = ?`, oda.id);
  if (mevcut.length >= oda.tip) throw new Hata('Oda kapasitesi dolu');
  const uyarilar = odaUyarilari(oda.tip, [...mevcut, r]).filter((u) => !odaUyarilari(oda.tip, mevcut).includes(u));
  if (uyarilar.length && govde.uyari_onay !== true) throw new Hata('Odada dikkat edilmesi gereken durumlar var', 409, { uyarilar, onay_gerekli: true });
  V.ekle('oda_yerlesimleri', { oda_grubu_id: oda.id, konaklama_id: k.id, tur_kayit_id: r.id });
  V.islemKaydet({ kullanici, islem: 'Yolcu odaya yerleştirildi', varlik: 'oda', varlikId: oda.id, ozet: `${SEHIR_ADI[k.sehir]} · ${r.ad_soyad}`, ip });
  return { tamam: true };
});

rota('DELETE', '/api/odalar/:id/yolcular/:kayit', ({ p, kullanici, ip }) => {
  const { oda, k } = odaGetir(p.id);
  const r = V.run('DELETE FROM oda_yerlesimleri WHERE oda_grubu_id = ? AND tur_kayit_id = ?', oda.id, id(p.kayit));
  if (!r.changes) throw new Hata('Yolcu bu odada değil', 404);
  V.islemKaydet({ kullanici, islem: 'Yolcu odadan çıkarıldı', varlik: 'oda', varlikId: oda.id, ozet: SEHIR_ADI[k.sehir], ip });
  return { tamam: true };
});

rota('PUT', '/api/odalar/:id', ({ p, govde, kullanici, ip }) => {
  const { oda } = odaGetir(p.id);
  const d = { etiket: metin(govde.etiket, 60), notlar: metin(govde.notlar, 300) };
  if (govde.tip !== undefined) { d.tip = Number(govde.tip); if (![2, 3, 4].includes(d.tip)) throw new Hata('Oda 2, 3 veya 4 kişilik olmalı'); }
  V.guncelle('oda_gruplari', oda.id, d); // kapasiteden fazla kişi varsa tetikleyici reddeder
  V.islemKaydet({ kullanici, islem: 'Oda güncellendi', varlik: 'oda', varlikId: oda.id, ozet: d.tip && d.tip !== oda.tip ? `${oda.tip} → ${d.tip} kişilik` : null, ip });
  return { tamam: true };
});

rota('DELETE', '/api/odalar/:id', ({ p, kullanici, ip }) => {
  const { oda, k } = odaGetir(p.id);
  V.run('DELETE FROM oda_gruplari WHERE id = ?', oda.id);
  V.islemKaydet({ kullanici, islem: 'Oda kaldırıldı', varlik: 'oda', varlikId: oda.id, ozet: `${SEHIR_ADI[k.sehir]} · ${oda.tip} kişilik`, ip });
  return { tamam: true };
});

// Bir otelin odalamasını diğerine kopyala (ör. Mekke → Medine; aynı kişiler birlikte kalır)
rota('POST', '/api/konaklamalar/:id/kopyala', ({ p, govde, kullanici, ip }) => {
  const hedef = konaklamaGetir(p.id);
  const kaynak = konaklamaGetir(govde.kaynak_id);
  if (kaynak.tur_id !== hedef.tur_id || kaynak.id === hedef.id) throw new Hata('Aynı turdaki başka bir konaklamayı seçin');
  const mevcut = V.get('SELECT COUNT(*) AS n FROM oda_gruplari WHERE konaklama_id = ?', hedef.id).n;
  if (mevcut && govde.degistir !== true) throw new Hata(`Hedef otelde ${mevcut} oda var. Kopyalama mevcut odalamanın yerine geçer; onaylayın.`, 409, { onay_gerekli: true });
  const n = V.islem(() => {
    V.run('DELETE FROM oda_gruplari WHERE konaklama_id = ?', hedef.id);
    let say = 0;
    for (const g of V.all('SELECT * FROM oda_gruplari WHERE konaklama_id = ? ORDER BY id', kaynak.id)) {
      const yeni = V.ekle('oda_gruplari', { konaklama_id: hedef.id, tip: g.tip, etiket: g.etiket, notlar: g.notlar });
      for (const y of V.all("SELECT o.tur_kayit_id FROM oda_yerlesimleri o JOIN tur_kayitlari k ON k.id = o.tur_kayit_id WHERE o.oda_grubu_id = ? AND k.durum != 'iptal'", g.id)) {
        V.ekle('oda_yerlesimleri', { oda_grubu_id: yeni, konaklama_id: hedef.id, tur_kayit_id: y.tur_kayit_id });
      }
      say++;
    }
    return say;
  });
  V.islemKaydet({ kullanici, islem: 'Odalama kopyalandı', varlik: 'konaklama', varlikId: hedef.id, ozet: `${SEHIR_ADI[kaynak.sehir]} → ${SEHIR_ADI[hedef.sehir]} · ${n} oda`, ip });
  return { oda: n };
});

// ---------- Odalama listesi (Excel / PDF için veri) ----------
// Liste: tur, otel, şehir, tarih, oda tipi ve aynı odada kalanların adları. Oda numarası yoktur.
rota('GET', '/api/turlar/:id/odalama-listesi', ({ p, q, kullanici, ip }) => {
  const t = turGetir(p.id);
  const secili = q.konaklama ? [konaklamaGetir(q.konaklama)].filter((k) => k.tur_id === t.id) : V.all('SELECT id FROM konaklamalar WHERE tur_id = ? ORDER BY giris', t.id).map((k) => konaklamaGetir(k.id));
  if (!secili.length) throw new Hata('Bu tur için konaklama tanımlı değil');
  const bolumler = secili.map((k) => {
    const v = odalamaVerisi(k);
    return {
      sehir: SEHIR_ADI[k.sehir], otel: k.otel_ad, otel_adres: k.otel_adres, giris: k.giris, cikis: k.cikis,
      odalar: v.odalar.filter((o) => o.kisiler.length).map((o) => ({ tip: o.tip, etiket: o.etiket, notlar: o.notlar, kisiler: o.kisiler.map((x) => ({ ad_soyad: x.ad_soyad, cinsiyet: x.cinsiyet })) })),
      yerlesmemis: v.yerlesmemis.map((x) => x.ad_soyad),
    };
  });
  if (q.amac === 'disa') {
    V.islemKaydet({ kullanici, islem: 'Odalama listesi dışa aktarıldı', varlik: 'tur', varlikId: t.id, ozet: `${t.ad} · ${bolumler.map((b) => b.sehir).join(', ')} · ${q.bicim === 'pdf' ? 'PDF' : 'Excel'}`, ip });
  }
  return { tur: { ad: t.ad, kod: t.kod, baslangic: t.baslangic, bitis: t.bitis }, acente: V.ayarlar().acente_adi, olusturma: simdi(), bolumler };
});

module.exports = { SEHIR_ADI };
