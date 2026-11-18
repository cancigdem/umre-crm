require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
const { istemci, sunucuBaslat } = require('./_ortam');

let S, V, per;
const ADMIN = { kullanici_adi: 'admin', sifre: 'TestSifre12345' };

test.before(async () => {
  S = await sunucuBaslat();
  V = require('../src/db');
  require('../src/demo').demoVerileriYukle();
  const yon = istemci(S.taban);
  await yon('/api/giris', { yontem: 'POST', govde: ADMIN });
  const { veri } = await yon('/api/kullanicilar', { yontem: 'POST', govde: { kullanici_adi: 'per', ad_soyad: 'Personel Test', rol: 'personel' } });
  per = istemci(S.taban);
  await per('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'per', sifre: veri.gecici_sifre } });
  await per('/api/sifre', { yontem: 'POST', govde: { mevcut: veri.gecici_sifre, yeni: 'PersonelSifre9', tekrar: 'PersonelSifre9' } });
});
test.after(() => S.kapat());

const demo = () => V.get("SELECT * FROM turlar WHERE kod = 'TR-DEMO-02'");

test('tur raporu: sayılar veritabanıyla tutarlı; iptal edilen yolcu listede yok', async () => {
  const t = demo();
  const iptal = V.get("SELECT id FROM tur_kayitlari WHERE tur_id = ? AND odeme_turu = 'pesin' LIMIT 1", t.id).id;
  await per(`/api/tur-kayitlari/${iptal}/iptal`, { yontem: 'POST', govde: { neden: 'Rapor testi' } });
  const r = (await per(`/api/turlar/${t.id}/rapor`)).veri;
  const aktif = V.get("SELECT COUNT(*) AS n FROM tur_kayitlari WHERE tur_id = ? AND durum != 'iptal'", t.id).n;
  assert.equal(r.ozet.yolcu, aktif); assert.equal(r.yolcular.length, aktif); assert.equal(r.ozet.iptal, 1);
  assert.equal(r.ozet.kadin + r.ozet.erkek, aktif);
  assert.equal(r.ozet.oda_tipi[2] + r.ozet.oda_tipi[3] + r.ozet.oda_tipi[4], aktif);
  assert.equal(Object.values(r.ozet.odeme_turu).reduce((a, b) => a + b, 0), aktif);
  assert.equal(r.ucuslar.length, 2); assert.equal(r.konaklamalar.length, 2);
});

test('finans raporu Finans ekranıyla aynı rakamları verir', async () => {
  const t = demo();
  const r = (await per(`/api/turlar/${t.id}/rapor`)).veri;
  const f = (await per(`/api/finans?tur=${t.id}`)).veri.ozet.TRY;
  assert.equal(r.finans.TRY.toplam, f.toplam); assert.equal(r.finans.TRY.odenen, f.odenen); assert.equal(r.finans.TRY.kalan, f.kalan); assert.equal(r.finans.TRY.geciken, f.geciken);
  const yontemToplam = Object.values(r.yontem_dagilimi).reduce((a, b) => a + b, 0);
  const iptalOdenen = V.get("SELECT COALESCE(SUM(h.tutar), 0) AS t FROM tahsilatlar h JOIN tur_kayitlari k ON k.id = h.tur_kayit_id WHERE k.tur_id = ? AND k.durum = 'iptal' AND h.durum = 'gecerli'", t.id).t;
  assert.equal(Math.round(yontemToplam), Math.round(f.odenen + iptalOdenen), 'yöntem dağılımı tüm geçerli tahsilatları içerir');
});

test('raporlarda pasaport numarası ve şifreli alan bulunmaz', async () => {
  const t = demo();
  const metin = JSON.stringify((await per(`/api/turlar/${t.id}/rapor`)).veri);
  assert.ok(!/pasaport_no|sifreli|DM\d{7}/.test(metin));
});

test('dışa aktarma işlem geçmişine yazılır; görüntüleme yazılmaz', async () => {
  const t = demo();
  const once = V.get("SELECT COUNT(*) AS n FROM islem_gecmisi WHERE islem = 'Tur raporu dışa aktarıldı'").n;
  await per(`/api/turlar/${t.id}/rapor`);
  assert.equal(V.get("SELECT COUNT(*) AS n FROM islem_gecmisi WHERE islem = 'Tur raporu dışa aktarıldı'").n, once);
  await per(`/api/turlar/${t.id}/rapor?amac=disa&bicim=pdf&rapor=finans`);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Tur raporu dışa aktarıldı' AND ozet LIKE '%finans%PDF%' AND kullanici_adi = 'per'"));
});

test('genel özet: tarih aralığındaki turlar ve toplamlar; geçersiz aralık reddedilir', async () => {
  const yil = new Date().getFullYear();
  const g = (await per(`/api/raporlar/genel?bas=${yil - 1}-01-01&bit=${yil + 1}-12-31`)).veri;
  assert.equal(g.turlar.length, 3);
  assert.equal(g.yolcu, g.turlar.reduce((s, t) => s + t.yolcu, 0));
  assert.equal(Math.round(g.toplam.TRY.toplam), Math.round(g.turlar.reduce((s, t) => s + (t.finans.TRY?.toplam || 0), 0)));
  assert.equal((await per(`/api/raporlar/genel?bas=${yil}-12-31&bit=${yil}-01-01`)).durum, 400);
});

test('rapor tanımları: her bölümde satır ve sütun genişliği sayısı başlıklarla uyumlu', async () => {
  const { RAPORLAR } = await import(pathToFileURL(path.join(__dirname, '../public/js/sayfalar/raporlar.js')).href);
  const r = (await per(`/api/turlar/${demo().id}/rapor`)).veri;
  for (const [k, x] of Object.entries(RAPORLAR)) {
    for (const b of x.bolumler(r)) {
      if (b.genislikler) assert.equal(b.genislikler.length, b.basliklar.length, `${k}: ${b.baslik} genişlik`);
      for (const s of b.satirlar) assert.equal(s.length, b.basliklar.length, `${k}: ${b.baslik} satır`);
    }
  }
  assert.deepEqual(Object.keys(RAPORLAR), ['ozet', 'yolcu', 'finans', 'evrak', 'memnuniyet', 'transfer']);
});
