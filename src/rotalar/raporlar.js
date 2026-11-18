// ============================================================
//  RAPORLAR
//  Tur bazında tek seferde derlenen rapor verisi (Excel / PDF tarayıcıda üretilir)
//  ve turlar arası genel özet. Raporlarda pasaport numarası YOKTUR (kişisel veri);
//  pasaport gerektiren tek liste, kayıt altında alınan uçuş listesidir.
// ============================================================
const V = require('../db');
const { Hata, rota, id } = require('../yonlendirici');
const { bugun, simdi, tarihMi, adaGoreSirala } = require('../yardimci');
const { finansOzeti, YONTEMLER } = require('./finans');

const yas = (d, ref) => (d ? Math.floor((new Date(ref) - new Date(d)) / (365.25 * 86400_000)) : null);
const yuvarla = (n) => Math.round(n * 100) / 100;

function turRaporu(t) {
  const kayitlar = adaGoreSirala(V.all(`SELECT k.*, y.kayit_no, y.ad, y.soyad, y.cinsiyet, y.dogum_tarihi, y.telefon, y.uyruk, kf.ad AS kafile_ad
    FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id LEFT JOIN kafileler kf ON kf.id = k.kafile_id WHERE k.tur_id = ?`, t.id));
  const aktif = kayitlar.filter((k) => k.durum !== 'iptal');
  const evrakTurleri = V.all('SELECT * FROM evrak_turleri WHERE aktif = 1 ORDER BY sira');
  const ucuslar = V.all('SELECT * FROM ucuslar WHERE tur_id = ? ORDER BY yon DESC, tarih', t.id);
  const konaklamalar = V.all('SELECT k.*, o.ad AS otel_ad FROM konaklamalar k JOIN oteller o ON o.id = k.otel_id WHERE k.tur_id = ? ORDER BY giris', t.id);

  const yolcular = aktif.map((k) => {
    const o = finansOzeti(k);
    const ev = V.all('SELECT evrak_kodu, durum FROM evraklar WHERE tur_kayit_id = ?', k.id);
    const vn = V.get('SELECT vize_durum, nusuk_durum FROM vize_nusuk WHERE tur_kayit_id = ?', k.id) || {};
    const ucus = (yon) => V.all('SELECT u.ucus_no FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE uy.tur_kayit_id = ? AND u.yon = ?', k.id, yon).map((u) => u.ucus_no).join(' + ');
    const oda = (sehir) => {
      const r = V.get(`SELECT g.id, g.tip FROM oda_yerlesimleri y JOIN oda_gruplari g ON g.id = y.oda_grubu_id JOIN konaklamalar ko ON ko.id = y.konaklama_id
        WHERE y.tur_kayit_id = ? AND ko.sehir = ? LIMIT 1`, k.id, sehir);
      if (!r) return '';
      const digerleri = V.all(`SELECT yo.ad || ' ' || yo.soyad AS ad FROM oda_yerlesimleri y JOIN tur_kayitlari tk ON tk.id = y.tur_kayit_id JOIN yolcular yo ON yo.id = tk.yolcu_id
        WHERE y.oda_grubu_id = ? AND y.tur_kayit_id != ?`, r.id, k.id).map((x) => x.ad);
      return `${r.tip} kişilik${digerleri.length ? ` · ${digerleri.join(', ')}` : ''}`;
    };
    return {
      ad_soyad: `${k.ad} ${k.soyad}`, kayit_no: k.kayit_no, telefon: k.telefon, cinsiyet: k.cinsiyet, yas: yas(k.dogum_tarihi, t.baslangic), uyruk: k.uyruk,
      kafile: k.kafile_ad, oda_tipi: k.oda_tipi, kayit_durum: k.durum, odeme_turu: k.odeme_turu, para_birimi: k.para_birimi,
      fiyat: o.fiyat, odenen: o.odenen, kalan: o.kalan, geciken: o.geciken,
      evrak: Object.fromEntries(ev.map((e) => [e.evrak_kodu, e.durum])), vize: vn.vize_durum || 'bekliyor', nusuk: vn.nusuk_durum || 'bekliyor',
      gidis: ucus('gidis'), donus: ucus('donus'), mekke_oda: oda('mekke'), medine_oda: oda('medine'), beraber_tercih: k.beraber_tercih,
    };
  });

  // İstatistikler
  const say = (fn) => aktif.filter(fn).length;
  const yaslar = yolcular.map((y) => y.yas).filter((x) => x != null);
  const finans = {};
  for (const y of yolcular) {
    const f = (finans[y.para_birimi] ??= { toplam: 0, odenen: 0, kalan: 0, geciken: 0 });
    f.toplam = yuvarla(f.toplam + y.fiyat); f.odenen = yuvarla(f.odenen + y.odenen); f.kalan = yuvarla(f.kalan + Math.max(0, y.kalan)); f.geciken = yuvarla(f.geciken + y.geciken);
  }
  const tahsilatlar = V.all(`SELECT h.*, y.ad || ' ' || y.soyad AS ad_soyad, k.para_birimi FROM tahsilatlar h JOIN tur_kayitlari k ON k.id = h.tur_kayit_id
    JOIN yolcular y ON y.id = k.yolcu_id WHERE k.tur_id = ? ORDER BY h.tarih, h.id`, t.id);
  const yontemDagilimi = {};
  for (const h of tahsilatlar.filter((x) => x.durum === 'gecerli')) {
    const a = `${YONTEMLER[h.yontem]} (${h.para_birimi})`;
    yontemDagilimi[a] = yuvarla((yontemDagilimi[a] || 0) + (h.tur === 'iade' ? -h.tutar : h.tutar));
  }
  const anket = V.all('SELECT a.* FROM anketler a JOIN tur_kayitlari k ON k.id = a.tur_kayit_id WHERE k.tur_id = ?', t.id);
  const yanitli = anket.filter((a) => a.puan);

  return {
    tur: t, olusturma: simdi(), acente: V.ayarlar().acente_adi,
    ozet: {
      yolcu: aktif.length, kapasite: t.kapasite, iptal: kayitlar.length - aktif.length, on_kayit: say((k) => k.durum === 'on_kayit'),
      kadin: say((k) => k.cinsiyet === 'K'), erkek: say((k) => k.cinsiyet === 'E'),
      yas_ort: yaslar.length ? Math.round(yaslar.reduce((a, b) => a + b, 0) / yaslar.length) : null, yas_min: yaslar.length ? Math.min(...yaslar) : null, yas_max: yaslar.length ? Math.max(...yaslar) : null,
      yas_65_ustu: yaslar.filter((x) => x >= 65).length,
      oda_tipi: Object.fromEntries([2, 3, 4].map((tip) => [tip, say((k) => k.oda_tipi === tip)])),
      odeme_turu: { pesin: say((k) => k.odeme_turu === 'pesin'), taksit: say((k) => k.odeme_turu === 'taksit'), albaraka: say((k) => k.odeme_turu === 'albaraka') },
    },
    kafileler: V.all(`SELECT kf.ad, r.ad_soyad AS rehber, r.telefon AS rehber_tel, (SELECT COUNT(*) FROM tur_kayitlari k WHERE k.kafile_id = kf.id AND k.durum != 'iptal') AS yolcu
      FROM kafileler kf LEFT JOIN rehberler r ON r.id = kf.rehber_id WHERE kf.tur_id = ? ORDER BY kf.ad`, t.id),
    konaklamalar: konaklamalar.map((k) => ({ ...k, oda: V.get('SELECT COUNT(*) AS n FROM oda_gruplari WHERE konaklama_id = ?', k.id).n, yerlesen: V.get('SELECT COUNT(*) AS n FROM oda_yerlesimleri WHERE konaklama_id = ?', k.id).n })),
    ucuslar: ucuslar.map((u) => ({ ...u, yolcu: V.get(`SELECT COUNT(*) AS n FROM ucus_yolculari uy JOIN tur_kayitlari k ON k.id = uy.tur_kayit_id WHERE uy.ucus_id = ? AND k.durum != 'iptal'`, u.id).n })),
    transferler: V.all('SELECT tr.*, kf.ad AS kafile_ad FROM transferler tr LEFT JOIN kafileler kf ON kf.id = tr.kafile_id WHERE tr.tur_id = ? ORDER BY tr.tarih, tr.saat', t.id),
    yolcular, evrak_turleri: evrakTurleri,
    finans, yontem_dagilimi: yontemDagilimi,
    tahsilatlar: tahsilatlar.map((h) => ({ makbuz_no: h.makbuz_no, tarih: h.tarih, ad_soyad: h.ad_soyad, tur: h.tur, yontem: YONTEMLER[h.yontem], tutar: h.tutar, para_birimi: h.para_birimi,
      islem: h.islem_tutari ? `${h.islem_tutari} ${h.islem_para_birimi} × ${h.kur}` : '', durum: h.durum, iptal_nedeni: h.iptal_nedeni, kaydeden: h.kaydeden })),
    anket: {
      gonderilen: anket.length, yanit: yanitli.length, ortalama: yanitli.length ? Math.round((yanitli.reduce((a, b) => a + b.puan, 0) / yanitli.length) * 10) / 10 : null,
      dagilim: [1, 2, 3, 4, 5].map((p) => yanitli.filter((a) => a.puan === p).length), aranacak: anket.filter((a) => a.takip_durumu === 'aranacak').length,
      yorumlar: yanitli.filter((a) => a.yorum || a.oneri).map((a) => ({ puan: a.puan, yorum: a.yorum, oneri: a.oneri, zaman: a.yanit_zamani })),
    },
  };
}

rota('GET', '/api/turlar/:id/rapor', ({ p, q, kullanici, ip }) => {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', id(p.id));
  if (!t) throw new Hata('Tur bulunamadı', 404);
  if (q.amac === 'disa') {
    V.islemKaydet({ kullanici, islem: 'Tur raporu dışa aktarıldı', varlik: 'tur', varlikId: t.id, ozet: `${t.ad} · ${String(q.rapor || 'tümü').slice(0, 40)} · ${q.bicim === 'pdf' ? 'PDF' : 'Excel'}`, ip });
  }
  return turRaporu(t);
});

// Turlar arası genel özet (tarih aralığına göre)
rota('GET', '/api/raporlar/genel', ({ q }) => {
  const bas = tarihMi(q.bas) ? q.bas : `${bugun().slice(0, 4)}-01-01`;
  const bit = tarihMi(q.bit) ? q.bit : `${bugun().slice(0, 4)}-12-31`;
  if (bit < bas) throw new Hata('Bitiş tarihi başlangıçtan önce olamaz');
  const turlar = V.all("SELECT * FROM turlar WHERE baslangic <= ? AND bitis >= ? AND durum != 'iptal' ORDER BY baslangic", bit, bas).map((t) => {
    const aktif = V.all("SELECT * FROM tur_kayitlari WHERE tur_id = ? AND durum != 'iptal'", t.id);
    const f = {};
    for (const k of aktif) {
      const o = finansOzeti(k);
      const x = (f[k.para_birimi] ??= { toplam: 0, odenen: 0, kalan: 0 });
      x.toplam = yuvarla(x.toplam + o.fiyat); x.odenen = yuvarla(x.odenen + o.odenen); x.kalan = yuvarla(x.kalan + Math.max(0, o.kalan));
    }
    const a = V.get('SELECT COUNT(a.puan) AS n, AVG(a.puan) AS ort FROM anketler a JOIN tur_kayitlari k ON k.id = a.tur_kayit_id WHERE k.tur_id = ?', t.id);
    return { id: t.id, kod: t.kod, ad: t.ad, baslangic: t.baslangic, bitis: t.bitis, durum: t.durum, kapasite: t.kapasite, yolcu: aktif.length,
      finans: f, anket_yanit: a.n, anket_ort: a.ort ? Math.round(a.ort * 10) / 10 : null };
  });
  const toplam = {};
  for (const t of turlar) for (const [pb, x] of Object.entries(t.finans)) {
    const y = (toplam[pb] ??= { toplam: 0, odenen: 0, kalan: 0 });
    y.toplam = yuvarla(y.toplam + x.toplam); y.odenen = yuvarla(y.odenen + x.odenen); y.kalan = yuvarla(y.kalan + x.kalan);
  }
  return { bas, bit, turlar, toplam, yolcu: turlar.reduce((s, t) => s + t.yolcu, 0) };
});

module.exports = { turRaporu };
