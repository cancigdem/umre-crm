// ============================================================
//  PANEL: günün özeti ve tur seçici için tur listesi
// ============================================================
const V = require('../db');
const { rota } = require('../yonlendirici');
const { bugun, gunEkle } = require('../yardimci');

const DURUM_ADI = { planlama: 'Planlama', satista: 'Satışta', hazirlik: 'Hazırlık', yolda: 'Yolda', tamamlandi: 'Tamamlandı', iptal: 'İptal' };

rota('GET', '/api/turlar/ozet', () => ({
  turlar: V.all(`SELECT t.id, t.kod, t.ad, t.baslangic, t.bitis, t.durum, t.kapasite,
      (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.tur_id = t.id AND k.durum != 'iptal') AS yolcu
    FROM turlar t WHERE t.durum != 'iptal' ORDER BY (t.bitis < ?) , t.baslangic`, bugun()),
  durumlar: DURUM_ADI,
}));

rota('GET', '/api/panel', () => {
  const B = bugun();
  const aktifKayit = "k.durum != 'iptal'";
  const sayi = (sql, ...p) => V.get(sql, ...p).n;

  const yaklasan = V.all(`SELECT t.id, t.kod, t.ad, t.baslangic, t.bitis, t.durum, t.kapasite,
      (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.tur_id = t.id AND ${aktifKayit}) AS yolcu
    FROM turlar t WHERE t.bitis >= ? AND t.durum != 'iptal' ORDER BY t.baslangic LIMIT 5`, B);

  // Kalan borç: fiyat − (geçerli tahsilat − geçerli iade)
  const borclu = V.get(`SELECT COUNT(*) AS n, COALESCE(SUM(kalan), 0) AS toplam FROM (
      SELECT k.fiyat - COALESCE((SELECT SUM(CASE WHEN h.tur = 'tahsilat' THEN h.tutar ELSE -h.tutar END)
        FROM tahsilatlar h WHERE h.tur_kayit_id = k.id AND h.durum = 'gecerli'), 0) AS kalan
      FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id
      WHERE ${aktifKayit} AND t.bitis >= ? AND k.para_birimi = 'TRY') WHERE kalan > 0`, B);

  const gecikenTaksit = sayi(`SELECT COUNT(DISTINCT p.tur_kayit_id) AS n FROM odeme_plani p
      JOIN tur_kayitlari k ON k.id = p.tur_kayit_id
      WHERE ${aktifKayit} AND p.vade < ?
        AND (SELECT SUM(tutar) FROM odeme_plani p2 WHERE p2.tur_kayit_id = p.tur_kayit_id AND p2.vade < ?)
          > COALESCE((SELECT SUM(CASE WHEN h.tur = 'tahsilat' THEN h.tutar ELSE -h.tutar END) FROM tahsilatlar h
              WHERE h.tur_kayit_id = p.tur_kayit_id AND h.durum = 'gecerli'), 0)`, B, B);

  return {
    sayilar: {
      yolcu: sayi('SELECT COUNT(*) AS n FROM yolcular WHERE anonim_tarihi IS NULL'),
      aktifTur: yaklasan.length,
      yaklasanHareket: sayi("SELECT COUNT(*) AS n FROM turlar WHERE baslangic BETWEEN ? AND ? AND durum != 'iptal'", B, gunEkle(B, 14)),
      acikTalep: sayi("SELECT COUNT(*) AS n FROM talepler WHERE durum IN ('acik', 'islemde')"),
      mesajTaslak: sayi("SELECT COUNT(*) AS n FROM mesajlar WHERE durum = 'taslak' AND planlanan <= ?", require('../yardimci').simdi()),
    },
    uyarilar: {
      eksikEvrak: sayi(`SELECT COUNT(DISTINCT e.tur_kayit_id) AS n FROM evraklar e JOIN tur_kayitlari k ON k.id = e.tur_kayit_id
        JOIN turlar t ON t.id = k.tur_id WHERE e.durum IN ('eksik', 'red') AND ${aktifKayit} AND t.bitis >= ?`, B),
      borclu: borclu.n,
      borcToplam: borclu.toplam,
      gecikenTaksit,
      vizeBekleyen: sayi(`SELECT COUNT(*) AS n FROM vize_nusuk v JOIN tur_kayitlari k ON k.id = v.tur_kayit_id JOIN turlar t ON t.id = k.tur_id
        WHERE v.vize_durum != 'onaylandi' AND ${aktifKayit} AND t.baslangic BETWEEN ? AND ?`, B, gunEkle(B, 30)),
      pasaportSuresi: sayi(`SELECT COUNT(*) AS n FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id JOIN turlar t ON t.id = k.tur_id
        WHERE ${aktifKayit} AND t.bitis >= ? AND (y.pasaport_bitis IS NULL OR y.pasaport_bitis < date(t.bitis, '+6 months'))`, B),
      ucussuz: sayi(`SELECT COUNT(*) AS n FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id
        WHERE ${aktifKayit} AND t.baslangic BETWEEN ? AND ?
          AND (NOT EXISTS (SELECT 1 FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE uy.tur_kayit_id = k.id AND u.yon = 'gidis')
            OR NOT EXISTS (SELECT 1 FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE uy.tur_kayit_id = k.id AND u.yon = 'donus'))`, B, gunEkle(B, 30)),
      odasiz: sayi(`SELECT COUNT(*) AS n FROM tur_kayitlari k JOIN konaklamalar ko ON ko.tur_id = k.tur_id JOIN turlar t ON t.id = k.tur_id
        WHERE ${aktifKayit} AND t.baslangic BETWEEN ? AND ?
          AND NOT EXISTS (SELECT 1 FROM oda_yerlesimleri o WHERE o.konaklama_id = ko.id AND o.tur_kayit_id = k.id)`, B, gunEkle(B, 30)),
    },
    yaklasan,
    durumlar: DURUM_ADI,
  };
});
