// ============================================================
//  UÇUŞ OPERASYONU
//  Gidiş ve dönüş uçuşları ayrı kayıtlardır. Havayolu, uçuş no, PNR, tarih, saat.
//  KAPI (GATE) ALANI YOKTUR. Yolcular tur kaydı üzerinden uçuşa atanır.
// ============================================================
const V = require('../db');
const Y = require('../yolcu');
const { Hata, rota, id } = require('../yonlendirici');
const { metin, tarihMi, gunEkle, simdi, adaGoreSirala } = require('../yardimci');

const YON_ADI = { gidis: 'Gidiş', donus: 'Dönüş' };
const saatMi = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s || ''));

function turGetir(turId) {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', id(turId));
  if (!t) throw new Hata('Tur bulunamadı', 404);
  return t;
}
function ucusGetir(uId) {
  const u = V.get('SELECT u.*, t.ad AS tur_ad, t.kod AS tur_kod, t.baslangic, t.bitis FROM ucuslar u JOIN turlar t ON t.id = u.tur_id WHERE u.id = ?', id(uId));
  if (!u) throw new Hata('Uçuş bulunamadı', 404);
  return u;
}

/** "tk3691" → "TK 3691"; IATA havayolu kodu (2 karakter) + 1–4 rakam (+ isteğe bağlı harf) */
function ucusNoBicimle(s) {
  const t = String(s || '').toUpperCase().replace(/\s+/g, '');
  const m = /^([A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(t);
  if (!m || !/[A-Z]/.test(m[1])) throw new Hata('Uçuş numarası geçersiz (ör. TK 3691)');
  return `${m[1]} ${m[2]}`;
}
const pnrBicimle = (s) => {
  const p = String(s || '').toUpperCase().replace(/\s+/g, '');
  if (!p) return null;
  if (!/^[A-Z0-9]{5,8}$/.test(p)) throw new Hata('PNR 5–8 harf/rakam olmalı');
  return p;
};
const iata = (s, ad) => {
  const k = String(s || '').toUpperCase().trim();
  if (!/^[A-Z]{3}$/.test(k)) throw new Hata(`${ad} üç harfli havalimanı kodu olmalı (ör. IST, JED, MED)`);
  return k;
};

function ucusAlanlari(g, t) {
  if (!YON_ADI[g.yon]) throw new Hata('Yön gidiş veya dönüş olmalı');
  const havayolu = metin(g.havayolu, 80);
  if (!havayolu) throw new Hata('Havayolu gerekli');
  const o = {
    yon: g.yon, havayolu, ucus_no: ucusNoBicimle(g.ucus_no), pnr: pnrBicimle(g.pnr),
    kalkis_yeri: iata(g.kalkis_yeri, 'Kalkış yeri'), varis_yeri: iata(g.varis_yeri, 'Varış yeri'),
    tarih: g.tarih, kalkis_saati: metin(g.kalkis_saati, 5), varis_saati: metin(g.varis_saati, 5), notlar: metin(g.notlar, 500),
  };
  if (o.kalkis_yeri === o.varis_yeri) throw new Hata('Kalkış ve varış yeri aynı olamaz');
  if (!tarihMi(o.tarih) || o.tarih < gunEkle(t.baslangic, -1) || o.tarih > gunEkle(t.bitis, 1)) throw new Hata('Uçuş tarihi tur tarihlerine uygun olmalı');
  for (const k of ['kalkis_saati', 'varis_saati']) if (o[k] && !saatMi(o[k])) throw new Hata('Saat SS:DD biçiminde olmalı');
  return o;
}

// ---------- Uçuşlar ve atamalar ----------
rota('GET', '/api/turlar/:id/ucuslar', ({ p }) => {
  const t = turGetir(p.id);
  const ucuslar = V.all(`SELECT u.*, (SELECT COUNT(*) FROM ucus_yolculari uy JOIN tur_kayitlari k ON k.id = uy.tur_kayit_id
      WHERE uy.ucus_id = u.id AND k.durum != 'iptal') AS yolcu FROM ucuslar u WHERE u.tur_id = ? ORDER BY u.yon DESC, u.tarih, u.kalkis_saati`, t.id);
  const atamalar = V.all('SELECT uy.* FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE u.tur_id = ?', t.id);
  const kayitlar = adaGoreSirala(V.all(`SELECT k.id, k.kafile_id, y.id AS yolcu_id, y.ad, y.soyad, y.cinsiyet, y.pasaport_no_sifreli IS NOT NULL AS pasaport_var, y.pasaport_bitis, kf.ad AS kafile_ad
      FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id LEFT JOIN kafileler kf ON kf.id = k.kafile_id
      WHERE k.tur_id = ? AND k.durum != 'iptal'`, t.id))
    .map((k) => {
      const benim = atamalar.filter((a) => a.tur_kayit_id === k.id);
      const yonde = (yon) => benim.filter((a) => ucuslar.find((u) => u.id === a.ucus_id)?.yon === yon).map((a) => ({ ucus_id: a.ucus_id, pnr: a.pnr }));
      return { ...k, ad_soyad: `${k.ad} ${k.soyad}`, pasaport_var: !!k.pasaport_var, gidis: yonde('gidis'), donus: yonde('donus') };
    });
  return { tur: t, ucuslar, kayitlar };
});

rota('POST', '/api/turlar/:id/ucuslar', ({ p, govde, kullanici, ip }) => {
  const t = turGetir(p.id);
  const o = ucusAlanlari(govde, t);
  if (V.get('SELECT 1 FROM ucuslar WHERE tur_id = ? AND ucus_no = ? AND tarih = ?', t.id, o.ucus_no, o.tarih)) throw new Hata('Bu uçuş bu turda zaten tanımlı');
  const { uid, eklenen } = V.islem(() => {
    const yeni = V.ekle('ucuslar', { tur_id: t.id, ...o });
    let n = 0;
    // İsteğe bağlı: bu yönde henüz uçuşu olmayan tüm yolcuları ekle
    if (govde.tumunu_ata === true) {
      n = Number(V.run(`INSERT INTO ucus_yolculari (ucus_id, tur_kayit_id)
        SELECT ?, k.id FROM tur_kayitlari k WHERE k.tur_id = ? AND k.durum != 'iptal'
          AND NOT EXISTS (SELECT 1 FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE uy.tur_kayit_id = k.id AND u.yon = ?)`, yeni, t.id, o.yon).changes);
    }
    return { uid: yeni, eklenen: n };
  });
  V.islemKaydet({ kullanici, islem: 'Uçuş eklendi', varlik: 'ucus', varlikId: uid, ozet: `${t.ad} · ${YON_ADI[o.yon]} · ${o.ucus_no} ${o.kalkis_yeri}→${o.varis_yeri}${eklenen ? ` · ${eklenen} yolcu atandı` : ''}`, ip });
  return { id: uid, eklenen };
});

rota('PUT', '/api/ucuslar/:id', ({ p, govde, kullanici, ip }) => {
  const u = ucusGetir(p.id);
  const o = ucusAlanlari(govde, turGetir(u.tur_id));
  if (o.yon !== u.yon && V.get('SELECT 1 FROM ucus_yolculari WHERE ucus_id = ?', u.id)) throw new Hata('Yolcusu olan uçuşun yönü değiştirilemez');
  if (V.get('SELECT 1 FROM ucuslar WHERE tur_id = ? AND ucus_no = ? AND tarih = ? AND id != ?', u.tur_id, o.ucus_no, o.tarih, u.id)) throw new Hata('Bu uçuş bu turda zaten tanımlı');
  V.guncelle('ucuslar', u.id, o);
  const degisen = Object.keys(o).filter((k) => o[k] !== u[k]);
  V.islemKaydet({ kullanici, islem: 'Uçuş güncellendi', varlik: 'ucus', varlikId: u.id, ozet: `${o.ucus_no}: ${degisen.join(', ') || 'değişiklik yok'}`, ip });
  return { tamam: true };
});

rota('DELETE', '/api/ucuslar/:id', ({ p, q, kullanici, ip }) => {
  const u = ucusGetir(p.id);
  const n = V.get('SELECT COUNT(*) AS n FROM ucus_yolculari WHERE ucus_id = ?', u.id).n;
  if (n && q.onay !== '1') throw new Hata(`Bu uçuşa ${n} yolcu atanmış. Silmek atamaları da kaldırır; onaylayın.`, 409, { onay_gerekli: true });
  V.run('DELETE FROM ucuslar WHERE id = ?', u.id);
  V.islemKaydet({ kullanici, islem: 'Uçuş silindi', varlik: 'ucus', varlikId: u.id, ozet: `${u.tur_ad} · ${u.ucus_no} (${n} yolcu)`, ip });
  return { tamam: true };
});

rota('POST', '/api/ucuslar/:id/yolcular', ({ p, govde, kullanici, ip }) => {
  const u = ucusGetir(p.id);
  const idler = [...new Set((Array.isArray(govde.kayit_idler) ? govde.kayit_idler : []).map(Number).filter(Number.isInteger))];
  if (!idler.length) throw new Hata('Yolcu seçin');
  const pnr = pnrBicimle(govde.pnr);
  const n = V.islem(() => {
    let say = 0;
    for (const kid of idler) {
      const k = V.get('SELECT id, durum, tur_id FROM tur_kayitlari WHERE id = ?', kid);
      if (!k || k.tur_id !== u.tur_id) throw new Hata('Seçilen yolcu bu tura kayıtlı değil');
      if (k.durum === 'iptal') throw new Hata('İptal edilmiş kayıt uçuşa eklenemez');
      // Aynı yöndeki başka bir uçuştan taşı (aktarmalı uçuş için "ekle" seçeneği ayrı)
      if (govde.tasi === true) V.run('DELETE FROM ucus_yolculari WHERE tur_kayit_id = ? AND ucus_id IN (SELECT id FROM ucuslar WHERE tur_id = ? AND yon = ? AND id != ?)', kid, u.tur_id, u.yon, u.id);
      say += Number(V.run('INSERT OR IGNORE INTO ucus_yolculari (ucus_id, tur_kayit_id, pnr) VALUES (?, ?, ?)', u.id, kid, pnr).changes);
    }
    return say;
  });
  V.islemKaydet({ kullanici, islem: 'Yolcular uçuşa atandı', varlik: 'ucus', varlikId: u.id, ozet: `${u.ucus_no} · ${n} yolcu${govde.tasi ? ' (aynı yöndeki diğer uçuştan taşındı)' : ''}`, ip });
  return { eklenen: n };
});

rota('PUT', '/api/ucuslar/:id/yolcular/:kayit', ({ p, govde, kullanici, ip }) => {
  const u = ucusGetir(p.id);
  const r = V.run('UPDATE ucus_yolculari SET pnr = ? WHERE ucus_id = ? AND tur_kayit_id = ?', pnrBicimle(govde.pnr), u.id, id(p.kayit));
  if (!r.changes) throw new Hata('Yolcu bu uçuşta değil', 404);
  V.islemKaydet({ kullanici, islem: 'Yolcu PNR güncellendi', varlik: 'ucus', varlikId: u.id, ozet: u.ucus_no, ip });
  return { tamam: true };
});

rota('DELETE', '/api/ucuslar/:id/yolcular/:kayit', ({ p, kullanici, ip }) => {
  const u = ucusGetir(p.id);
  const r = V.run('DELETE FROM ucus_yolculari WHERE ucus_id = ? AND tur_kayit_id = ?', u.id, id(p.kayit));
  if (!r.changes) throw new Hata('Yolcu bu uçuşta değil', 404);
  V.islemKaydet({ kullanici, islem: 'Yolcu uçuştan çıkarıldı', varlik: 'ucus', varlikId: u.id, ozet: u.ucus_no, ip });
  return { tamam: true };
});

// ---------- Uçuş listesi (Excel / PDF için veri) ----------
// Pasaport numarası yalnızca istenirse (pasaport=1) çözülür ve bu durum işlem geçmişine yazılır.
rota('GET', '/api/turlar/:id/ucus-listesi', ({ p, q, kullanici, ip }) => {
  const t = turGetir(p.id);
  const ucuslar = q.ucus ? [ucusGetir(q.ucus)].filter((u) => u.tur_id === t.id) : V.all('SELECT id FROM ucuslar WHERE tur_id = ? ORDER BY yon DESC, tarih, kalkis_saati', t.id).map((u) => ucusGetir(u.id));
  if (!ucuslar.length) throw new Hata('Bu tur için uçuş tanımlı değil');
  const pasaport = q.pasaport === '1';
  const bolumler = ucuslar.map((u) => ({
    yon: YON_ADI[u.yon], havayolu: u.havayolu, ucus_no: u.ucus_no, pnr: u.pnr, kalkis_yeri: u.kalkis_yeri, varis_yeri: u.varis_yeri,
    tarih: u.tarih, kalkis_saati: u.kalkis_saati, varis_saati: u.varis_saati,
    yolcular: adaGoreSirala(V.all(`SELECT uy.pnr, y.* FROM ucus_yolculari uy JOIN tur_kayitlari k ON k.id = uy.tur_kayit_id JOIN yolcular y ON y.id = k.yolcu_id
        WHERE uy.ucus_id = ? AND k.durum != 'iptal'`, u.id))
      .map((y) => ({
        soyad: y.soyad, ad: y.ad, cinsiyet: y.cinsiyet, dogum_tarihi: y.dogum_tarihi, uyruk: y.uyruk,
        pasaport_no: y.pasaport_no_sifreli ? (pasaport ? Y.pasaportCoz(y) : Y.ozetBilgi(y).pasaport_maske) : null,
        pasaport_bitis: y.pasaport_bitis, pnr: y.pnr || u.pnr,
      })),
  }));
  if (q.amac === 'disa') {
    V.islemKaydet({ kullanici, islem: 'Uçuş listesi dışa aktarıldı', varlik: 'tur', varlikId: t.id,
      ozet: `${t.ad} · ${ucuslar.map((u) => u.ucus_no).join(', ')} · ${q.bicim === 'pdf' ? 'PDF' : 'Excel'}${pasaport ? ' · tam pasaport numaralarıyla' : ''}`, ip });
  } else if (pasaport) {
    throw new Hata('Tam pasaport numaraları yalnızca dışa aktarma için verilir');
  }
  return { tur: { ad: t.ad, kod: t.kod }, acente: V.ayarlar().acente_adi, olusturma: simdi(), pasaport_tam: pasaport, bolumler };
});

module.exports = { ucusNoBicimle };
