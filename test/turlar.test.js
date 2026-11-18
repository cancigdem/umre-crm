require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const { istemci, sunucuBaslat } = require('./_ortam');

let S, V, yon, per;
const ADMIN = { kullanici_adi: 'admin', sifre: 'TestSifre12345' };
const gun = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

test.before(async () => {
  S = await sunucuBaslat();
  V = require('../src/db');
  require('../src/demo').demoVerileriYukle();
  yon = istemci(S.taban);
  await yon('/api/giris', { yontem: 'POST', govde: ADMIN });
  const { veri } = await yon('/api/kullanicilar', { yontem: 'POST', govde: { kullanici_adi: 'per', ad_soyad: 'Personel Test', rol: 'personel' } });
  per = istemci(S.taban);
  await per('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'per', sifre: veri.gecici_sifre } });
  await per('/api/sifre', { yontem: 'POST', govde: { mevcut: veri.gecici_sifre, yeni: 'PersonelSifre9', tekrar: 'PersonelSifre9' } });
});
test.after(() => S.kapat());

const TUR = () => ({ ad: 'Test Turu', baslangic: gun(100), bitis: gun(113), kapasite: 3, durum: 'satista', evrak_son_teslim: gun(80), bulusma_saati: '06:30',
  fiyatlar: [{ oda_tipi: 2, fiyat: 120000, para_birimi: 'TRY' }, { oda_tipi: 3, fiyat: 110000, para_birimi: 'TRY' }, { oda_tipi: 4, fiyat: '', para_birimi: 'TRY' }] });
let turId;
const yeniYolcu = async (ad) => (await yon('/api/yolcular', { yontem: 'POST', govde: { ad, soyad: 'Turcu', pasaport_no: `TT${String(Math.random()).slice(2, 9)}`, pasaport_bitis: gun(2000) } })).veri.id;

test('tur oluşturma yalnızca yöneticide; kod üretilir, boş fiyatlı oda tipi satışa kapalıdır', async () => {
  assert.equal((await per('/api/turlar', { yontem: 'POST', govde: TUR() })).durum, 403);
  const r = await yon('/api/turlar', { yontem: 'POST', govde: TUR() });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  turId = r.veri.id;
  const t = V.get('SELECT * FROM turlar WHERE id = ?', turId);
  assert.match(t.kod, /^TR-\d{4}-\d{2}$/);
  assert.deepEqual(V.all('SELECT oda_tipi FROM tur_fiyatlari WHERE tur_id = ? ORDER BY oda_tipi', turId).map((f) => f.oda_tipi), [2, 3]);
});

test('geçersiz tur bilgileri reddedilir', async () => {
  for (const g of [{ ...TUR(), bitis: gun(90) }, { ...TUR(), kapasite: 0 }, { ...TUR(), ad: '' }, { ...TUR(), fiyatlar: [] }, { ...TUR(), evrak_son_teslim: gun(105) },
    { ...TUR(), bulusma_saati: '25:00' }, { ...TUR(), fiyatlar: [{ oda_tipi: 5, fiyat: 1 }] }, { ...TUR(), durum: 'bilinmez' }]) {
    assert.equal((await yon('/api/turlar', { yontem: 'POST', govde: g })).durum, 400, JSON.stringify(g));
  }
});

let kayitId, yolcuA;
test('yolcu tura kaydedilir: liste fiyatı uygulanır, evrak listesi ve vize/Nusuk satırı otomatik açılır', async () => {
  yolcuA = await yeniYolcu('Ali');
  const r = await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: yolcuA, oda_tipi: 2, odeme_turu: 'pesin' } });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  kayitId = r.veri.id;
  const k = V.get('SELECT * FROM tur_kayitlari WHERE id = ?', kayitId);
  assert.equal(k.fiyat, 120000); assert.equal(k.durum, 'on_kayit');
  assert.equal(V.get('SELECT COUNT(*) AS n FROM evraklar WHERE tur_kayit_id = ?', kayitId).n, V.get('SELECT COUNT(*) AS n FROM evrak_turleri WHERE aktif = 1').n);
  assert.ok(V.get('SELECT 1 FROM vize_nusuk WHERE tur_kayit_id = ?', kayitId));
  assert.ok(!V.get('SELECT 1 FROM albaraka_basvurulari WHERE tur_kayit_id = ?', kayitId), 'peşinde finansman kaydı açılmaz');
  // Yolcu bilgisi kopyalanmaz: tur kaydında ad/telefon gibi alan yok
  const sutunlar = V.all('PRAGMA table_info(tur_kayitlari)').map((s) => s.name);
  for (const a of ['ad', 'soyad', 'telefon', 'pasaport_no_sifreli', 'dogum_tarihi']) assert.ok(!sutunlar.includes(a), a);
});

test('aynı yolcu aynı tura ikinci kez ve çakışan tarihli başka tura kaydedilemez', async () => {
  assert.equal((await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: yolcuA, oda_tipi: 2 } })).durum, 409);
  const t2 = (await yon('/api/turlar', { yontem: 'POST', govde: { ...TUR(), ad: 'Çakışan', baslangic: gun(105), bitis: gun(115) } })).veri.id;
  const r = await per(`/api/turlar/${t2}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: yolcuA, oda_tipi: 2 } });
  assert.equal(r.durum, 409); assert.match(r.veri.hata, /başka bir tura/);
  await yon(`/api/turlar/${t2}`, { yontem: 'DELETE' });
});

test('satışta olmayan oda tipi ve personelin özel fiyatı reddedilir; yönetici özel fiyat verebilir ve kaydedilir', async () => {
  const y = await yeniYolcu('Veli');
  assert.equal((await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 4 } })).durum, 400);
  assert.equal((await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 3, fiyat: 1 } })).durum, 403);
  const r = await yon(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 3, fiyat: 100000, odeme_turu: 'albaraka', durum: 'kesin' } });
  assert.equal(r.durum, 200);
  assert.equal(V.get('SELECT fiyat FROM tur_kayitlari WHERE id = ?', r.veri.id).fiyat, 100000);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Yolcu tura kaydedildi' AND ozet LIKE '%özel fiyat%'"));
  const alb = V.get('SELECT * FROM albaraka_basvurulari WHERE tur_kayit_id = ?', r.veri.id);
  assert.equal(alb.durum, 'hazirlaniyor'); assert.equal(alb.veri_kaynagi, 'manuel');
});

test('kontenjan dolunca yeni kayıt alınmaz; kontenjan kayıtlı sayının altına düşürülemez', async () => {
  const y3 = await yeniYolcu('Üçüncü');
  assert.equal((await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y3, oda_tipi: 2 } })).durum, 200);
  const y4 = await yeniYolcu('Dördüncü');
  const r = await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y4, oda_tipi: 2 } });
  assert.equal(r.durum, 409); assert.match(r.veri.hata, /kontenjan/i);
  assert.equal((await yon(`/api/turlar/${turId}`, { yontem: 'PUT', govde: { kapasite: 2 } })).durum, 400);
  assert.equal((await yon(`/api/turlar/${turId}`, { yontem: 'PUT', govde: { kapasite: 10 } })).durum, 200);
});

test('anonimleştirilmiş yolcu tura kaydedilemez', async () => {
  const anonim = V.get('SELECT id FROM yolcular WHERE anonim_tarihi IS NULL AND id NOT IN (SELECT yolcu_id FROM tur_kayitlari) LIMIT 1');
  V.run("UPDATE yolcular SET anonim_tarihi = '2026-01-01' WHERE id = ?", anonim.id);
  assert.equal((await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: anonim.id, oda_tipi: 2 } })).durum, 400);
});

test('tur kaydı güncellenir: oda tipi değişince liste fiyatı gelir; odaya yerleşik yolcunun oda tipi değişmez', async () => {
  let r = await per(`/api/tur-kayitlari/${kayitId}`, { yontem: 'PUT', govde: { oda_tipi: 3, durum: 'kesin', beraber_tercih: 'Eşiyle' } });
  assert.equal(r.durum, 200);
  assert.equal(V.get('SELECT fiyat FROM tur_kayitlari WHERE id = ?', kayitId).fiyat, 110000);
  assert.equal((await per(`/api/tur-kayitlari/${kayitId}`, { yontem: 'PUT', govde: { fiyat: 5 } })).durum, 403);
  // Odaya yerleştirilmiş demo yolcu
  const yerlesik = V.get("SELECT o.tur_kayit_id AS id, k.oda_tipi FROM oda_yerlesimleri o JOIN tur_kayitlari k ON k.id = o.tur_kayit_id JOIN turlar t ON t.id = k.tur_id WHERE t.kod = 'TR-DEMO-02' LIMIT 1");
  const baskaTip = [2, 3, 4].find((x) => x !== yerlesik.oda_tipi);
  r = await per(`/api/tur-kayitlari/${yerlesik.id}`, { yontem: 'PUT', govde: { oda_tipi: baskaTip } });
  assert.equal(r.durum, 400); assert.match(r.veri.hata, /odaya yerleştirilmiş/);
});

test('ödeme türü: Albaraka seçilince elle takip kaydı açılır; süreç başladıysa başka türe geçilemez', async () => {
  let r = await per(`/api/tur-kayitlari/${kayitId}`, { yontem: 'PUT', govde: { odeme_turu: 'albaraka' } });
  assert.equal(r.durum, 200);
  assert.ok(V.get('SELECT 1 FROM albaraka_basvurulari WHERE tur_kayit_id = ?', kayitId));
  r = await per(`/api/tur-kayitlari/${kayitId}`, { yontem: 'PUT', govde: { odeme_turu: 'pesin' } });
  assert.equal(r.durum, 200);
  assert.ok(!V.get('SELECT 1 FROM albaraka_basvurulari WHERE tur_kayit_id = ?', kayitId), 'başlamamış süreç kaldırılır');
  await per(`/api/tur-kayitlari/${kayitId}`, { yontem: 'PUT', govde: { odeme_turu: 'albaraka' } });
  V.run("UPDATE albaraka_basvurulari SET durum = 'basvuru' WHERE tur_kayit_id = ?", kayitId);
  r = await per(`/api/tur-kayitlari/${kayitId}`, { yontem: 'PUT', govde: { odeme_turu: 'pesin' } });
  assert.equal(r.durum, 400); assert.match(r.veri.hata, /Albaraka süreci başlamış/);
});

let kafileId;
test('rehber, kafile ve toplu kafile ataması', async () => {
  const rehber = (await per('/api/rehberler', { yontem: 'POST', govde: { ad_soyad: 'Test Rehber', telefon: '0500 000 77 77', diller: 'Arapça' } })).veri.id;
  assert.equal((await per('/api/rehberler', { yontem: 'POST', govde: { ad_soyad: '' } })).durum, 400);
  const r = await per(`/api/turlar/${turId}/kafileler`, { yontem: 'POST', govde: { ad: 'A Kafilesi', rehber_id: rehber } });
  assert.equal(r.durum, 200); kafileId = r.veri.id;
  assert.equal((await per(`/api/turlar/${turId}/kafileler`, { yontem: 'POST', govde: { ad: 'A Kafilesi' } })).durum, 400, 'aynı ad');
  const kayitlar = V.all("SELECT id FROM tur_kayitlari WHERE tur_id = ? AND durum != 'iptal'", turId).map((k) => k.id);
  const t = await per(`/api/turlar/${turId}/kafile-ata`, { yontem: 'POST', govde: { kafile_id: kafileId, kayit_idler: kayitlar } });
  assert.equal(t.veri.guncellenen, kayitlar.length);
  // Başka turun kafilesi atanamaz; başka turun kaydı toplu atamada etkilenmez
  const baskaKafile = V.get('SELECT id FROM kafileler WHERE tur_id != ? LIMIT 1', turId).id;
  assert.equal((await per(`/api/tur-kayitlari/${kayitId}`, { yontem: 'PUT', govde: { kafile_id: baskaKafile } })).durum, 400);
  const baskaKayit = V.get('SELECT id, kafile_id FROM tur_kayitlari WHERE tur_id != ? LIMIT 1', turId);
  await per(`/api/turlar/${turId}/kafile-ata`, { yontem: 'POST', govde: { kafile_id: kafileId, kayit_idler: [baskaKayit.id] } });
  assert.equal(V.get('SELECT kafile_id FROM tur_kayitlari WHERE id = ?', baskaKayit.id).kafile_id, baskaKayit.kafile_id);
  // Pasif rehber atanamaz
  await per(`/api/rehberler/${rehber}`, { yontem: 'PUT', govde: { ad_soyad: 'Test Rehber', aktif: false } });
  assert.equal((await per(`/api/turlar/${turId}/kafileler`, { yontem: 'POST', govde: { ad: 'B', rehber_id: rehber } })).durum, 400);
});

test('otobüs/transfer: tur tarihleri dışında olamaz; kafile silinince yolcular ve transfer kafilesiz kalır (silinmez)', async () => {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', turId);
  assert.equal((await per(`/api/turlar/${turId}/transferler`, { yontem: 'POST', govde: { guzergah: 'Cidde → Mekke', tarih: gun(50) } })).durum, 400);
  assert.equal((await per(`/api/turlar/${turId}/transferler`, { yontem: 'POST', govde: { guzergah: 'Cidde → Mekke', tarih: t.baslangic, saat: '9:00' } })).durum, 400);
  const r = await per(`/api/turlar/${turId}/transferler`, { yontem: 'POST', govde: { guzergah: 'Cidde → Mekke', tarih: t.baslangic, saat: '14:30', kafile_id: kafileId, kapasite: 45, arac_plaka: 'demo-1' } });
  assert.equal(r.durum, 200);
  assert.equal(V.get('SELECT arac_plaka FROM transferler WHERE id = ?', r.veri.id).arac_plaka, 'DEMO-1');
  await per(`/api/kafileler/${kafileId}`, { yontem: 'DELETE' });
  assert.equal(V.get('SELECT kafile_id FROM transferler WHERE id = ?', r.veri.id).kafile_id, null);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM tur_kayitlari WHERE tur_id = ? AND kafile_id IS NOT NULL', turId).n, 0);
  assert.equal(V.get("SELECT COUNT(*) AS n FROM tur_kayitlari WHERE tur_id = ? AND durum != 'iptal'", turId).n, 3);
});

test('kayıt iptali: nedeni zorunlu; oda ve uçuş listelerinden çıkar, ödemeler kalır; yeniden etkinleştirilebilir', async () => {
  const k = V.get(`SELECT k.id FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id WHERE t.kod = 'TR-DEMO-02'
    AND EXISTS (SELECT 1 FROM oda_yerlesimleri o WHERE o.tur_kayit_id = k.id) AND EXISTS (SELECT 1 FROM tahsilatlar h WHERE h.tur_kayit_id = k.id) LIMIT 1`);
  assert.equal((await per(`/api/tur-kayitlari/${k.id}/iptal`, { yontem: 'POST', govde: {} })).durum, 400);
  const tahsilat = V.get('SELECT COUNT(*) AS n FROM tahsilatlar WHERE tur_kayit_id = ?', k.id).n;
  const r = await per(`/api/tur-kayitlari/${k.id}/iptal`, { yontem: 'POST', govde: { neden: 'Sağlık sorunu' } });
  assert.equal(r.durum, 200); assert.match(r.veri.uyari, /iade/);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM oda_yerlesimleri WHERE tur_kayit_id = ?', k.id).n, 0);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM ucus_yolculari WHERE tur_kayit_id = ?', k.id).n, 0);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM tahsilatlar WHERE tur_kayit_id = ?', k.id).n, tahsilat);
  assert.equal((await per(`/api/tur-kayitlari/${k.id}`, { yontem: 'PUT', govde: { notlar: 'x' } })).durum, 400, 'iptal kayıt düzenlenmez');
  assert.equal((await per(`/api/tur-kayitlari/${k.id}/etkinlestir`, { yontem: 'POST' })).durum, 200);
  assert.equal(V.get('SELECT durum FROM tur_kayitlari WHERE id = ?', k.id).durum, 'on_kayit');
});

test('operasyon görünümü yolcuları maskesiz pasaport olmadan, ödeme özeti ve uyarılarla getirir', async () => {
  const v = (await per(`/api/turlar/${turId}/operasyon`)).veri;
  assert.equal(v.kayitlar.length, 3);
  const metin = JSON.stringify(v);
  assert.ok(!metin.includes('pasaport_no_sifreli') && !/TT\d{7}/.test(metin), 'pasaport numarası listede dönmez');
  for (const k of v.kayitlar) assert.equal(k.kalan, Math.round((k.fiyat - k.odenen) * 100) / 100);
  assert.equal(v.kayit_acik, true);
});

test('tur tarihleri, tanımlı konaklama dışına kaydırılamaz; yolcusu olan tur silinemez, iptal için onay istenir', async () => {
  const demo = V.get("SELECT * FROM turlar WHERE kod = 'TR-DEMO-02'");
  const r = await yon(`/api/turlar/${demo.id}`, { yontem: 'PUT', govde: { baslangic: gun(200), bitis: gun(210) } });
  assert.equal(r.durum, 400); assert.match(r.veri.hata, /konaklama|uçuş/);
  assert.equal((await yon(`/api/turlar/${demo.id}`, { yontem: 'DELETE' })).durum, 400);
  const iptal = await yon(`/api/turlar/${turId}`, { yontem: 'PUT', govde: { durum: 'iptal' } });
  assert.equal(iptal.durum, 409); assert.equal(iptal.veri.onay_gerekli, true);
  assert.equal((await yon(`/api/turlar/${turId}`, { yontem: 'PUT', govde: { durum: 'iptal', iptal_onay: true } })).durum, 200);
  const y = await yeniYolcu('Geç');
  assert.equal((await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 2 } })).durum, 400, 'iptal turuna kayıt alınmaz');
});

test('fiyat değişikliği mevcut kayıtların fiyatını değiştirmez', async () => {
  const demo = V.get("SELECT * FROM turlar WHERE kod = 'TR-DEMO-03'");
  const once = V.all('SELECT id, fiyat FROM tur_kayitlari WHERE tur_id = ?', demo.id);
  assert.equal((await yon(`/api/turlar/${demo.id}`, { yontem: 'PUT', govde: { fiyatlar: [{ oda_tipi: 3, fiyat: 1, para_birimi: 'TRY' }, { oda_tipi: 4, fiyat: 1, para_birimi: 'TRY' }] } })).durum, 200);
  assert.deepEqual(V.all('SELECT id, fiyat FROM tur_kayitlari WHERE tur_id = ?', demo.id), once);
});
