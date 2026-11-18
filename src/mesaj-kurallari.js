// ============================================================
//  OTOMATİK MESAJ KURALLARI
//  Zamanı gelen mesajları TASLAK olarak hazırlar; kendiliğinden göndermez.
//  Gerçek WhatsApp/SMS entegrasyonu (resmî, izinli API) kurulana kadar personel taslağı
//  kendi WhatsApp'ında açıp gönderir ve "gönderildi" olarak işaretler.
//
//  Kurallar (her tur kaydı için bir kez; aynı mesaj ikinci kez oluşmaz):
//   - evrak_hatirlatma  : evrak son teslim tarihinden 7 gün önce, zorunlu evrakı eksikse
//   - hareket_hatirlatma: yola çıkıştan 2 gün önce
//   - donus_tesekkur    : dönüşten 1 gün sonra
//   - donus_anket       : dönüşten 3 gün sonra (anket bağlantısı + tarafsız Google yorum daveti)
//   Dönüşten 7 gün sonra mesaj YOKTUR.
//  Mesaj izni olmayan, iptal edilmiş veya anonimleştirilmiş yolcuya taslak hazırlanmaz.
// ============================================================
const V = require('./db');
const { simdi, gunEkle, bugun } = require('./yardimci');

const SAAT = '10:00:00';
// Sistem ilk kurulduğunda geçmiş turlar için toplu mesaj üretmemek için geriye bakış sınırları (gün)
const GERIYE = { donus_tesekkur: 5, donus_anket: 7, hareket_hatirlatma: 1, evrak_hatirlatma: 14 };

const trTarih = (t) => (t ? t.split('-').reverse().join('.') : '');
const siteAdresi = () => (process.env.SITE_ADRESI || 'http://localhost:3000').replace(/\/$/, '');

/** Şablondaki yer tutucuları doldurur. Google adresi yoksa o cümle çıkarılır. */
function metinOlustur(sablon, d) {
  const a = V.ayarlar();
  let s = sablon;
  if (!a.google_yorum_adresi) s = s.split('\n').filter((satir) => !satir.includes('{google}')).join('\n');
  const deger = {
    ad: d.ad_soyad, tur: d.tur_ad, tarih: trTarih(d.tarih), acente: a.acente_adi,
    eksikler: d.eksikler || '', bulusma: [d.bulusma_yeri, d.bulusma_saati].filter(Boolean).join(', saat ') || 'acenteden bildirilecek',
    anket: d.anket || '', google: a.google_yorum_adresi || '',
  };
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in deger ? deger[k] : m)).trim();
}

function kanalSec(y) {
  if (y.telefon) return 'whatsapp';
  if (y.eposta) return 'eposta';
  return null;
}

function anketKodu(kayitId) {
  let a = V.get('SELECT kod FROM anketler WHERE tur_kayit_id = ?', kayitId);
  if (!a) {
    V.ekle('anketler', { tur_kayit_id: kayitId, kod: V.rastgeleKod(10) });
    a = V.get('SELECT kod FROM anketler WHERE tur_kayit_id = ?', kayitId);
  }
  return a.kod;
}

/** Tek bir mesaj taslağı oluşturur (anahtar varsa hiçbir şey yapmaz). Oluşursa true döner. */
function taslakOlustur({ anahtar, sablon_kodu, kayit, metin, planlanan, olusturan = 'sistem' }) {
  const kanal = kanalSec(kayit);
  if (!kanal) return false;
  const r = V.run(`INSERT OR IGNORE INTO mesajlar (anahtar, sablon_kodu, yolcu_id, tur_kayit_id, kanal, metin, planlanan, durum, olusturan, olusturma)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'taslak', ?, ?)`, anahtar, sablon_kodu, kayit.yolcu_id, kayit.id, kanal, metin, planlanan, olusturan, simdi());
  return r.changes > 0;
}

/**
 * Kuralları çalıştırır. `an` testlerde zamanı belirlemek içindir.
 * Dönen: { olusan, atlanan_izinsiz } ve her kural için sayılar
 */
function kurallariCalistir({ an = new Date(), yalnizcaOnizleme = false, ileriGun = 0 } = {}) {
  const B = bugun(an);
  const simdiMetin = simdi(an);
  const sablonlar = Object.fromEntries(V.all('SELECT * FROM mesaj_sablonlari WHERE aktif = 1').map((s) => [s.kod, s]));
  const kayitlar = V.all(`SELECT k.id, k.tur_id, y.id AS yolcu_id, y.ad || ' ' || y.soyad AS ad_soyad, y.telefon, y.eposta, y.iletisim_izni, y.anonim_tarihi,
      t.ad AS tur_ad, t.baslangic, t.bitis, t.evrak_son_teslim, t.bulusma_yeri, t.bulusma_saati, t.durum AS tur_durum
    FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id JOIN turlar t ON t.id = k.tur_id
    WHERE k.durum != 'iptal' AND t.durum != 'iptal' AND y.anonim_tarihi IS NULL
      AND t.bitis >= ? AND t.baslangic <= ?`, gunEkle(B, -10), gunEkle(B, 180 + ileriGun)); // evrak son teslimi turdan aylar önce olabilir
  const sonuc = { olusan: 0, atlanan_izinsiz: 0, onizleme: [] };
  const sinir = gunEkle(B, ileriGun);

  for (const k of kayitlar) {
    const adaylar = [];
    // Evrak hatırlatması
    if (k.evrak_son_teslim && sablonlar.evrak_hatirlatma) {
      const eksik = V.all(`SELECT et.ad FROM evraklar e JOIN evrak_turleri et ON et.kod = e.evrak_kodu
        WHERE e.tur_kayit_id = ? AND et.aktif = 1 AND et.zorunlu = 1 AND e.durum IN ('eksik', 'red') ORDER BY et.sira`, k.id);
      if (eksik.length) adaylar.push({ kod: 'evrak_hatirlatma', gun: gunEkle(k.evrak_son_teslim, -7), anahtar: `evrak:${k.id}:${k.evrak_son_teslim}`,
        veri: { tarih: k.evrak_son_teslim, eksikler: eksik.map((e) => e.ad.split(' (')[0].toLocaleLowerCase('tr-TR')).join(', ') } });
    }
    adaylar.push({ kod: 'hareket_hatirlatma', gun: gunEkle(k.baslangic, -2), anahtar: `hareket:${k.id}:${k.baslangic}`, veri: { tarih: k.baslangic } });
    adaylar.push({ kod: 'donus_tesekkur', gun: gunEkle(k.bitis, 1), anahtar: `tesekkur:${k.id}`, veri: { tarih: k.bitis } });
    adaylar.push({ kod: 'donus_anket', gun: gunEkle(k.bitis, 3), anahtar: `anket:${k.id}`, veri: { tarih: k.bitis } });

    for (const a of adaylar) {
      const s = sablonlar[a.kod];
      if (!s) continue;
      if (a.gun > sinir) continue;                                   // zamanı gelmedi
      if (a.gun < gunEkle(B, -GERIYE[a.kod])) continue;              // çok eski (geriye dönük toplu üretim yok)
      if (a.kod === 'hareket_hatirlatma' && k.baslangic < B) continue;
      if (a.kod === 'evrak_hatirlatma' && k.baslangic <= B) continue;
      if (V.get('SELECT 1 FROM mesajlar WHERE anahtar = ?', a.anahtar)) continue;
      if (!k.iletisim_izni) { sonuc.atlanan_izinsiz++; continue; }
      const planlanan = `${a.gun} ${SAAT}`;
      // Zamanı henüz gelmemiş olanlar yalnızca "yaklaşanlar" önizlemesinde görünür
      if (planlanan > simdiMetin) { sonuc.onizleme.push({ sablon: s.ad, sablon_kodu: a.kod, ad_soyad: k.ad_soyad, tur_ad: k.tur_ad, planlanan, kanal: kanalSec(k) }); continue; }
      if (yalnizcaOnizleme) continue;
      const veri = { ...k, ...a.veri };
      if (a.kod === 'donus_anket') veri.anket = `${siteAdresi()}/anket/${anketKodu(k.id)}`;
      if (taslakOlustur({ anahtar: a.anahtar, sablon_kodu: a.kod, kayit: k, metin: metinOlustur(s.metin, veri), planlanan })) sonuc.olusan++;
    }
  }
  return sonuc;
}

function zamanlayiciBaslat(gunluk = console) {
  const calis = () => {
    try {
      const r = kurallariCalistir();
      if (r.olusan) V.islemKaydet({ islem: 'Otomatik mesaj taslakları hazırlandı', varlik: 'mesaj', ozet: `${r.olusan} taslak` });
    } catch (e) { gunluk.error('Mesaj kuralları çalıştırılamadı:', e.message); }
  };
  setTimeout(calis, 5_000).unref();
  setInterval(calis, 30 * 60_000).unref();
}

module.exports = { kurallariCalistir, metinOlustur, taslakOlustur, anketKodu, kanalSec, zamanlayiciBaslat, siteAdresi };
