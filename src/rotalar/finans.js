// ============================================================
//  FİNANS VE ALBARAKA
//  - Kalan borç YALNIZCA geçerli tahsilat ve iadelerden hesaplanır.
//  - Taksit planı vade/hatırlatma içindir; borcu düşürmez.
//  - Tahsilat silinmez; yönetici nedeniyle iptal eder (veritabanı tetikleyicisi de korur).
//  - İade ayrı kayıttır (yalnızca yönetici).
//  - Albaraka: BANKA BAĞLANTISI YOKTUR. Durumlar personelce elle girilir; banka onayı borcu düşürmez,
//    şirket hesabına geçen tutar "albaraka" yöntemiyle tahsilat olarak kaydedilince düşer.
// ============================================================
const V = require('../db');
const { Hata, rota, YONETICI, id } = require('../yonlendirici');
const { metin, tarihMi, bugun, simdi, adaGoreSirala } = require('../yardimci');

const YONTEMLER = { nakit: 'Nakit', havale: 'Havale / EFT', kart: 'Kredi kartı', albaraka: 'Albaraka (banka ödemesi)', diger: 'Diğer' };
const PARA = ['TRY', 'USD', 'EUR', 'SAR'];
const ALB_SIRA = ['hazirlaniyor', 'belge_teslim', 'basvuru', 'degerlendirme', 'onaylandi', 'odeme_bekleniyor', 'tamamlandi'];
const ALB_ADI = { hazirlaniyor: 'Belge hazırlanıyor', belge_teslim: 'Belge teslim edildi', basvuru: 'Bankaya başvuruldu', degerlendirme: 'Bankada değerlendirmede', onaylandi: 'Banka onayladı', odeme_bekleniyor: 'Ödeme bekleniyor', tamamlandi: 'Tamamlandı', red: 'Reddedildi / vazgeçildi' };
const yuvarla = (n) => Math.round(Number(n) * 100) / 100;

function kayitGetir(kid) {
  const k = V.get(`SELECT k.*, t.ad AS tur_ad, t.kod AS tur_kod, t.baslangic, t.bitis, y.ad, y.soyad, y.kayit_no, y.telefon, y.id AS yolcu_id
    FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id JOIN yolcular y ON y.id = k.yolcu_id WHERE k.id = ?`, id(kid));
  if (!k) throw new Hata('Tur kaydı bulunamadı', 404);
  return k;
}

/** Ödeme özeti ve taksit planının karşılanma durumu (ödemeler vade sırasıyla taksitlere dağıtılır) */
function finansOzeti(k) {
  const r = V.get(`SELECT COALESCE(SUM(CASE WHEN tur = 'tahsilat' THEN tutar END), 0) AS tahsil, COALESCE(SUM(CASE WHEN tur = 'iade' THEN tutar END), 0) AS iade
    FROM tahsilatlar WHERE tur_kayit_id = ? AND durum = 'gecerli'`, k.id);
  const odenen = yuvarla(r.tahsil - r.iade);
  const kalan = yuvarla(k.fiyat - odenen);
  const B = bugun();
  let havuz = odenen;
  const plan = V.all('SELECT * FROM odeme_plani WHERE tur_kayit_id = ? ORDER BY vade, sira', k.id).map((p) => {
    const karsilanan = yuvarla(Math.max(0, Math.min(p.tutar, havuz)));
    havuz = yuvarla(havuz - karsilanan);
    const durum = karsilanan >= p.tutar ? 'odendi' : p.vade < B ? 'gecikti' : karsilanan > 0 ? 'kismi' : 'bekliyor';
    return { ...p, karsilanan, kalan: yuvarla(p.tutar - karsilanan), durum };
  });
  const geciken = yuvarla(plan.filter((p) => p.durum === 'gecikti').reduce((s, p) => s + p.kalan, 0));
  const sonraki = plan.find((p) => p.durum !== 'odendi') || null;
  return {
    fiyat: k.fiyat, para_birimi: k.para_birimi, tahsil: yuvarla(r.tahsil), iade: yuvarla(r.iade), odenen, kalan,
    durum: k.durum === 'iptal' ? (odenen > 0 ? 'iade_bekliyor' : 'iptal') : kalan <= 0 ? (kalan < 0 ? 'fazla' : 'odendi') : odenen > 0 ? 'kismi' : 'bekliyor',
    plan, geciken, sonraki_vade: sonraki ? { vade: sonraki.vade, tutar: sonraki.kalan } : null,
  };
}

// ---------- Liste ve özet ----------
rota('GET', '/api/finans', ({ q }) => {
  const kosul = ['1 = 1'], deger = [];
  if (q.tur) { kosul.push('k.tur_id = ?'); deger.push(Number(q.tur)); }
  else if (q.donem !== 'tum') { kosul.push('t.bitis >= ?'); deger.push(bugun()); }
  const satirlar = adaGoreSirala(V.all(`SELECT k.*, t.ad AS tur_ad, t.baslangic, y.ad, y.soyad, y.kayit_no, y.id AS yolcu_id,
      (SELECT durum FROM albaraka_basvurulari a WHERE a.tur_kayit_id = k.id) AS albaraka_durum
    FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id JOIN yolcular y ON y.id = k.yolcu_id WHERE ${kosul.join(' AND ')}`, ...deger))
    .map((k) => {
      const o = finansOzeti(k);
      return { id: k.id, yolcu_id: k.yolcu_id, ad_soyad: `${k.ad} ${k.soyad}`, kayit_no: k.kayit_no, tur_ad: k.tur_ad, tur_id: k.tur_id, baslangic: k.baslangic,
        kayit_durum: k.durum, odeme_turu: k.odeme_turu, albaraka_durum: k.albaraka_durum,
        fiyat: o.fiyat, para_birimi: o.para_birimi, odenen: o.odenen, kalan: o.kalan, durum: o.durum, geciken: o.geciken, sonraki_vade: o.sonraki_vade };
    })
    .filter((k) => k.kayit_durum !== 'iptal' || k.odenen !== 0);
  // Para birimine göre toplamlar (farklı para birimleri toplanmaz)
  const ozet = {};
  for (const k of satirlar.filter((x) => x.kayit_durum !== 'iptal')) {
    const o = (ozet[k.para_birimi] ??= { toplam: 0, odenen: 0, kalan: 0, geciken: 0, borclu: 0 });
    o.toplam = yuvarla(o.toplam + k.fiyat); o.odenen = yuvarla(o.odenen + k.odenen); o.kalan = yuvarla(o.kalan + Math.max(0, k.kalan));
    o.geciken = yuvarla(o.geciken + k.geciken); if (k.kalan > 0) o.borclu++;
  }
  return { satirlar, ozet, yontemler: YONTEMLER, albaraka_durumlari: ALB_ADI };
});

// ---------- Ödeme kartı ----------
rota('GET', '/api/tur-kayitlari/:id/finans', ({ p }) => {
  const k = kayitGetir(p.id);
  const alb = V.get('SELECT * FROM albaraka_basvurulari WHERE tur_kayit_id = ?', k.id);
  return {
    kayit: { id: k.id, yolcu_id: k.yolcu_id, ad_soyad: `${k.ad} ${k.soyad}`, kayit_no: k.kayit_no, telefon: k.telefon, tur_id: k.tur_id, tur_ad: k.tur_ad, tur_kod: k.tur_kod,
      baslangic: k.baslangic, bitis: k.bitis, oda_tipi: k.oda_tipi, odeme_turu: k.odeme_turu, durum: k.durum, iptal_nedeni: k.iptal_nedeni },
    ozet: finansOzeti(k),
    tahsilatlar: V.all('SELECT * FROM tahsilatlar WHERE tur_kayit_id = ? ORDER BY tarih DESC, id DESC', k.id),
    // Albaraka bilgisi yalnızca Albaraka ödeme türünde veya geçmişte süreç açılmışsa döner (peşinde gereksiz alan gösterilmez)
    albaraka: alb ? { ...alb, gecmis: V.all("SELECT zaman, kullanici_adi, ozet FROM islem_gecmisi WHERE varlik = 'albaraka' AND varlik_id = ? ORDER BY id DESC LIMIT 20", alb.id) } : null,
    yontemler: YONTEMLER, albaraka_durumlari: ALB_ADI, albaraka_sira: ALB_SIRA,
  };
});

// ---------- Tahsilat ----------
function tahsilatAlanlari(g, k, tur) {
  const yontem = g.yontem;
  if (!YONTEMLER[yontem]) throw new Hata('Ödeme yöntemi seçin');
  if (!tarihMi(g.tarih) || g.tarih > bugun()) throw new Hata('Tahsilat tarihi geçerli olmalı ve ileri bir tarih olamaz');
  const islemPb = g.islem_para_birimi || k.para_birimi;
  if (!PARA.includes(islemPb)) throw new Hata('Geçersiz para birimi');
  let tutar, islemTutari = null, kur = null;
  if (islemPb === k.para_birimi) {
    tutar = yuvarla(g.tutar);
  } else {
    // Döviz: alınan tutar ve kur ayrı saklanır; borçtan düşen tutar = alınan × kur
    islemTutari = yuvarla(g.islem_tutari);
    kur = Number(g.kur);
    if (!(islemTutari > 0)) throw new Hata('Alınan döviz tutarını girin');
    if (!(kur > 0) || kur > 100000) throw new Hata('Kur geçersiz');
    tutar = yuvarla(islemTutari * kur);
  }
  if (!(tutar > 0) || tutar > 100_000_000) throw new Hata('Tutar sıfırdan büyük olmalı');
  return { tur, tutar, islem_tutari: islemTutari, islem_para_birimi: islemTutari ? islemPb : null, kur, tarih: g.tarih, yontem, aciklama: metin(g.aciklama, 300) };
}

function tahsilatEkle(k, alanlar, istekNo, kullanici) {
  return V.islem(() => {
    if (istekNo) {
      const once = V.get('SELECT id, makbuz_no FROM tahsilatlar WHERE istek_no = ?', istekNo);
      if (once) return { ...once, tekrar: true }; // çift tıklama: aynı kayıt tekrar oluşmaz
    }
    const makbuz = V.yeniMakbuzNo();
    const tid = V.ekle('tahsilatlar', { tur_kayit_id: k.id, makbuz_no: makbuz, ...alanlar, kaydeden: kullanici.kullanici_adi, kayit_zamani: simdi(), istek_no: istekNo || null });
    return { id: tid, makbuz_no: makbuz };
  });
}
const istekNoAl = (g) => (g.istek_no && /^[A-Za-z0-9-]{8,64}$/.test(g.istek_no) ? g.istek_no : null);

rota('POST', '/api/tur-kayitlari/:id/tahsilatlar', ({ p, govde, kullanici, ip }) => {
  const k = kayitGetir(p.id);
  if (k.durum === 'iptal') throw new Hata('İptal edilmiş kayda tahsilat girilmez (gerekirse iade yapılır)');
  const a = tahsilatAlanlari(govde, k, 'tahsilat');
  if (a.yontem === 'albaraka') {
    const alb = V.get('SELECT durum FROM albaraka_basvurulari WHERE tur_kayit_id = ?', k.id);
    if (k.odeme_turu !== 'albaraka' || !alb) throw new Hata('Bu kayıtta Albaraka finansmanı yok');
    if (!['onaylandi', 'odeme_bekleniyor', 'tamamlandi'].includes(alb.durum)) throw new Hata('Albaraka ödemesi, banka onayı girilmeden tahsilat olarak kaydedilemez');
  }
  const o = finansOzeti(k);
  if (a.tutar > o.kalan + 0.009) throw new Hata(`Tahsilat kalan borçtan (${o.kalan} ${k.para_birimi}) fazla olamaz`);
  const r = tahsilatEkle(k, a, istekNoAl(govde), kullanici);
  if (!r.tekrar) {
    V.islemKaydet({ kullanici, islem: 'Tahsilat kaydedildi', varlik: 'tahsilat', varlikId: r.id, yolcuId: k.yolcu_id,
      ozet: `${r.makbuz_no} · ${a.tutar} ${k.para_birimi}${a.islem_tutari ? ` (${a.islem_tutari} ${a.islem_para_birimi} × ${a.kur})` : ''} · ${YONTEMLER[a.yontem]}`, ip });
  }
  return { ...r, ozet: finansOzeti(k) };
});

rota('POST', '/api/tur-kayitlari/:id/iade', ({ p, govde, kullanici, ip }) => {
  const k = kayitGetir(p.id);
  const a = tahsilatAlanlari(govde, k, 'iade');
  if (a.yontem === 'albaraka') throw new Hata('İade yöntemi olarak Albaraka seçilemez');
  const o = finansOzeti(k);
  if (a.tutar > o.odenen + 0.009) throw new Hata(`İade, ödenen tutardan (${o.odenen} ${k.para_birimi}) fazla olamaz`);
  if (!a.aciklama) throw new Hata('İade nedeni gerekli');
  const r = tahsilatEkle(k, a, istekNoAl(govde), kullanici);
  if (!r.tekrar) V.islemKaydet({ kullanici, islem: 'İade kaydedildi', varlik: 'tahsilat', varlikId: r.id, yolcuId: k.yolcu_id, ozet: `${r.makbuz_no} · ${a.tutar} ${k.para_birimi} · ${a.aciklama}`, ip });
  return { ...r, ozet: finansOzeti(k) };
}, { roller: YONETICI });

rota('POST', '/api/tahsilatlar/:id/iptal', ({ p, govde, kullanici, ip }) => {
  const h = V.get('SELECT * FROM tahsilatlar WHERE id = ?', id(p.id));
  if (!h) throw new Hata('Kayıt bulunamadı', 404);
  if (h.durum === 'iptal') throw new Hata('Bu kayıt zaten iptal edilmiş');
  const neden = metin(govde.neden, 300);
  if (!neden) throw new Hata('İptal nedeni gerekli');
  const k = kayitGetir(h.tur_kayit_id);
  // İadeyi iptal etmek ödeneni artırır; tahsilatı iptal etmek ödeneni azaltır. Ödenen eksiye düşemez.
  const o = finansOzeti(k);
  if (h.tur === 'tahsilat' && o.odenen - h.tutar < -0.009) throw new Hata('Önce bu tahsilata bağlı iadeyi iptal edin');
  V.run("UPDATE tahsilatlar SET durum = 'iptal', iptal_nedeni = ?, iptal_eden = ?, iptal_zamani = ? WHERE id = ?", neden, kullanici.kullanici_adi, simdi(), h.id);
  V.islemKaydet({ kullanici, islem: `${h.tur === 'iade' ? 'İade' : 'Tahsilat'} iptal edildi`, varlik: 'tahsilat', varlikId: h.id, yolcuId: k.yolcu_id, ozet: `${h.makbuz_no} · ${h.tutar} ${k.para_birimi} · ${neden}`, ip });
  return { tamam: true, ozet: finansOzeti(k) };
}, { roller: YONETICI });

// Makbuz bilgisi (bilgi amaçlıdır; resmî mali belge / e-Arşiv fatura değildir)
rota('GET', '/api/tahsilatlar/:id/makbuz', ({ p, kullanici, ip }) => {
  const h = V.get('SELECT * FROM tahsilatlar WHERE id = ?', id(p.id));
  if (!h) throw new Hata('Kayıt bulunamadı', 404);
  const k = kayitGetir(h.tur_kayit_id);
  V.islemKaydet({ kullanici, islem: 'Makbuz görüntülendi', varlik: 'tahsilat', varlikId: h.id, yolcuId: k.yolcu_id, ozet: h.makbuz_no, ip });
  return { tahsilat: h, yontem_adi: YONTEMLER[h.yontem], kayit: { ad_soyad: `${k.ad} ${k.soyad}`, kayit_no: k.kayit_no, tur_ad: k.tur_ad, tur_kod: k.tur_kod, para_birimi: k.para_birimi },
    ozet: finansOzeti(k), acente: V.ayarlar().acente_adi };
});

// ---------- Taksit planı ----------
rota('PUT', '/api/tur-kayitlari/:id/odeme-plani', ({ p, govde, kullanici, ip }) => {
  const k = kayitGetir(p.id);
  if (k.durum === 'iptal') throw new Hata('İptal edilmiş kaydın planı değiştirilemez');
  if (k.odeme_turu !== 'taksit') throw new Hata('Ödeme planı yalnızca taksitli ödemede kullanılır');
  const liste = Array.isArray(govde.taksitler) ? govde.taksitler : [];
  if (!liste.length || liste.length > 24) throw new Hata('1–24 taksit girin');
  const taksitler = liste.map((t, i) => {
    if (!tarihMi(t.vade)) throw new Hata(`${i + 1}. taksitin vade tarihi geçersiz`);
    const tutar = yuvarla(t.tutar);
    if (!(tutar > 0)) throw new Hata(`${i + 1}. taksitin tutarı geçersiz`);
    if (t.vade > k.bitis) throw new Hata('Vade tarihleri tur bitişinden sonra olamaz');
    return { vade: t.vade, tutar, aciklama: metin(t.aciklama, 60) };
  }).sort((a, b) => (a.vade < b.vade ? -1 : 1));
  const toplam = yuvarla(taksitler.reduce((s, t) => s + t.tutar, 0));
  if (Math.abs(toplam - k.fiyat) > 0.009) throw new Hata(`Taksitlerin toplamı (${toplam}) tur fiyatına (${k.fiyat} ${k.para_birimi}) eşit olmalı`);
  V.islem(() => {
    V.run('DELETE FROM odeme_plani WHERE tur_kayit_id = ?', k.id);
    taksitler.forEach((t, i) => V.ekle('odeme_plani', { tur_kayit_id: k.id, sira: i + 1, ...t }));
  });
  V.islemKaydet({ kullanici, islem: 'Ödeme planı kaydedildi', varlik: 'tur_kaydi', varlikId: k.id, yolcuId: k.yolcu_id, ozet: `${taksitler.length} taksit · ${toplam} ${k.para_birimi}`, ip });
  return { ozet: finansOzeti(k) };
});

// ---------- Albaraka (elle takip) ----------
rota('PUT', '/api/tur-kayitlari/:id/albaraka', ({ p, govde, kullanici, ip }) => {
  const k = kayitGetir(p.id);
  if (k.odeme_turu !== 'albaraka') throw new Hata('Bu kayıtta ödeme şekli Albaraka değil');
  const alb = V.get('SELECT * FROM albaraka_basvurulari WHERE tur_kayit_id = ?', k.id);
  if (!alb) throw new Hata('Albaraka kaydı bulunamadı', 404);
  const durum = govde.durum;
  if (!ALB_ADI[durum]) throw new Hata('Geçersiz durum');
  const d = { durum, aciklama: metin(govde.aciklama, 500), guncelleyen: kullanici.kullanici_adi, guncelleme: simdi() };
  for (const a of ['basvuru_tarihi', 'onay_tarihi']) {
    d[a] = metin(govde[a], 10);
    if (d[a] && (!tarihMi(d[a]) || d[a] > bugun())) throw new Hata('Tarihler geçerli olmalı ve ileri tarih olamaz');
  }
  d.onaylanan_tutar = govde.onaylanan_tutar === '' || govde.onaylanan_tutar == null ? null : yuvarla(govde.onaylanan_tutar);
  if (d.onaylanan_tutar !== null && !(d.onaylanan_tutar > 0)) throw new Hata('Onaylanan tutar geçersiz');
  const sira = ALB_SIRA.indexOf(durum);
  if (sira >= ALB_SIRA.indexOf('basvuru') && !d.basvuru_tarihi) throw new Hata('Başvuru tarihini girin');
  if (sira >= ALB_SIRA.indexOf('onaylandi') && (!d.onay_tarihi || !d.onaylanan_tutar)) throw new Hata('Banka onayı için onay tarihi ve onaylanan tutarı girin');
  if (d.onay_tarihi && d.basvuru_tarihi && d.onay_tarihi < d.basvuru_tarihi) throw new Hata('Onay tarihi başvurudan önce olamaz');
  if (durum === 'tamamlandi' && finansOzeti(k).kalan > 0.009) throw new Hata('Kalan borç varken “Tamamlandı” seçilemez. Hesaba geçen tutarı önce tahsilat olarak kaydedin.');
  V.guncelle('albaraka_basvurulari', alb.id, d);
  V.islemKaydet({ kullanici, islem: 'Albaraka durumu güncellendi (elle)', varlik: 'albaraka', varlikId: alb.id, yolcuId: k.yolcu_id,
    ozet: `${ALB_ADI[alb.durum]} → ${ALB_ADI[durum]}${d.onaylanan_tutar ? ` · onay ${d.onaylanan_tutar} ${k.para_birimi}` : ''}`, ip });
  return { tamam: true };
});

module.exports = { finansOzeti, YONTEMLER, ALB_ADI };
