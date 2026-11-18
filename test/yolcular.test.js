require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const { istemci, sunucuBaslat } = require('./_ortam');

let S, V, yon, per;
const ADMIN = { kullanici_adi: 'admin', sifre: 'TestSifre12345' };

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

const YENI = { ad: 'Test', soyad: 'Yolcuoğlu', cinsiyet: 'E', dogum_tarihi: '1960-05-04', uyruk: 'tur', telefon: '0500 000 99 01', pasaport_no: 'tp 1234567', pasaport_bitis: '2030-01-01', iletisim_izni: true, kvkk_onay: true };
let yeniId;

test('yeni yolcu kaydedilir; telefon ve pasaport tek biçime getirilir, pasaport şifreli saklanır', async () => {
  const r = await per('/api/yolcular', { yontem: 'POST', govde: YENI });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  yeniId = r.veri.id;
  assert.match(r.veri.kayit_no, /^YLC-\d{2}-\d{4}$/);
  const y = V.get('SELECT * FROM yolcular WHERE id = ?', yeniId);
  assert.equal(y.telefon, '0500 000 99 01');
  assert.equal(y.uyruk, 'TUR');
  assert.ok(!y.pasaport_no_sifreli.includes('TP1234567'));
  assert.equal(require('../src/yolcu').pasaportCoz(y), 'TP1234567');
  assert.ok(y.iletisim_izin_tarihi && y.kvkk_onay_tarihi);
});

test('geçersiz bilgiler reddedilir', async () => {
  const kotu = [
    { ...YENI, ad: '' }, { ...YENI, soyad: ' ' }, { ...YENI, telefon: '12345' }, { ...YENI, eposta: 'olmaz' },
    { ...YENI, dogum_tarihi: '2999-01-01' }, { ...YENI, dogum_tarihi: '2020-02-30' }, { ...YENI, pasaport_no: 'AB-12' }, { ...YENI, cinsiyet: 'X' }, { ...YENI, uyruk: 'TR' },
  ];
  for (const g of kotu) assert.equal((await per('/api/yolcular', { yontem: 'POST', govde: { ...g, pasaport_no: g.pasaport_no === YENI.pasaport_no ? '' : g.pasaport_no } })).durum, 400, JSON.stringify(g));
});

test('aynı pasaportla ikinci kayıt KESİN olarak engellenir (onay verilse bile)', async () => {
  const r = await per('/api/yolcular', { yontem: 'POST', govde: { ad: 'Başka', soyad: 'Kişi', pasaport_no: 'TP1234567', mukerrer_onay: true } });
  assert.equal(r.durum, 409);
  assert.equal(r.veri.kesin, true);
  assert.equal(r.veri.adaylar[0].id, yeniId);
  assert.match(r.veri.hata, /zaten|kayıtlı/);
});

test('benzer kişi (aynı ad + doğum tarihi) uyarı verir; personel onayıyla kaydedilebilir', async () => {
  const g = { ad: 'TEST', soyad: 'yolcuoğlu', dogum_tarihi: '1960-05-04' };
  const r1 = await per('/api/yolcular', { yontem: 'POST', govde: g });
  assert.equal(r1.durum, 409); assert.equal(r1.veri.kesin, false);
  const k = await per('/api/yolcular/mukerrer-kontrol', { yontem: 'POST', govde: g });
  assert.equal(k.veri.adaylar.length, 1);
  assert.equal(k.veri.adaylar[0].pasaport_maske, 'TP1****67');
  const r2 = await per('/api/yolcular', { yontem: 'POST', govde: { ...g, mukerrer_onay: true } });
  assert.equal(r2.durum, 200);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Yolcu kaydedildi' AND ozet LIKE '%mükerrer%'"));
});

test('liste ve kartta pasaport MASKELİ döner; ham veya şifreli değer yanıtta yoktur', async () => {
  const l = await per('/api/yolcular?ara=Yolcuoğlu');
  assert.ok(l.veri.toplam >= 2);
  const metin = JSON.stringify(l.veri) + JSON.stringify((await per(`/api/yolcular/${yeniId}`)).veri);
  assert.ok(!metin.includes('TP1234567'));
  assert.ok(!metin.includes('pasaport_no_sifreli') && !metin.includes('pasaport_ozet'));
  assert.ok(metin.includes('TP1****67'));
});

test('arama: Türkçe karakterli ad, telefon parçası, kayıt no ve tam pasaport no ile bulunur', async () => {
  const say = async (a) => (await per(`/api/yolcular?ara=${encodeURIComponent(a)}`)).veri.satirlar.some((y) => y.id === yeniId);
  assert.ok(await say('YOLCUOĞLU'));
  assert.ok(await say('test yolcu'));
  assert.ok(await say('000 99 01'));
  assert.ok(await say(V.get('SELECT kayit_no FROM yolcular WHERE id = ?', yeniId).kayit_no));
  assert.ok(await say('TP1234567'));
  assert.ok(!(await say('TP12345')), 'pasaportun bir parçasıyla arama yapılamaz');
});

test('pasaportun tamamını açmak kayıt altına alınır; kart görüntüleme de kaydedilir', async () => {
  const r = await per(`/api/yolcular/${yeniId}/pasaport`, { yontem: 'POST' });
  assert.equal(r.veri.pasaport_no, 'TP1234567');
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Pasaport numarası açıkça görüntülendi' AND yolcu_id = ? AND kullanici_adi = 'per'", yeniId));
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Yolcu kartı görüntülendi' AND yolcu_id = ?", yeniId));
});

test('güncelleme: değişen alan ADLARI kaydedilir, değerleri işlem geçmişine yazılmaz; pasaport değişince özet de değişir', async () => {
  const once = V.get('SELECT pasaport_ozet FROM yolcular WHERE id = ?', yeniId).pasaport_ozet;
  const r = await per(`/api/yolcular/${yeniId}`, { yontem: 'PUT', govde: { telefon: '05000009902', pasaport_no: 'TP7654321' } });
  assert.equal(r.durum, 200);
  assert.notEqual(V.get('SELECT pasaport_ozet FROM yolcular WHERE id = ?', yeniId).pasaport_ozet, once);
  const kayit = V.get("SELECT ozet FROM islem_gecmisi WHERE islem = 'Yolcu bilgileri güncellendi' AND yolcu_id = ? ORDER BY id DESC", yeniId);
  assert.match(kayit.ozet, /telefon/); assert.match(kayit.ozet, /pasaport no/);
  assert.ok(!kayit.ozet.includes('7654321') && !kayit.ozet.includes('99 02'));
  // Başkasının pasaportuna değiştirilemez
  const demoPas = require('../src/yolcu').pasaportCoz(V.get('SELECT * FROM yolcular WHERE demo = 1 LIMIT 1'));
  assert.equal((await per(`/api/yolcular/${yeniId}`, { yontem: 'PUT', govde: { pasaport_no: demoPas } })).durum, 409);
});

test('yolcu kartı geçmiş turları, ödeme özetini ve görüşmeleri getirir', async () => {
  const cokTurlu = V.get('SELECT yolcu_id FROM tur_kayitlari GROUP BY yolcu_id HAVING COUNT(*) > 1 LIMIT 1').yolcu_id;
  const v = (await per(`/api/yolcular/${cokTurlu}`)).veri;
  assert.ok(v.turlar.length >= 2);
  assert.ok(v.turlar.some((k) => k.zaman === 'gecmis') && v.turlar.some((k) => k.zaman !== 'gecmis'));
  for (const k of v.turlar) assert.equal(k.odeme.kalan, Math.round((k.odeme.fiyat - k.odeme.odenen) * 100) / 100);
  assert.equal(v.islemler, null, 'personel yolcunun işlem geçmişini görmez');
  assert.ok(Array.isArray((await yon(`/api/yolcular/${cokTurlu}`)).veri.islemler), 'yönetici görür');
});

test('görüşme ve talep kaydı; talep durumu güncellenir; başka yolcunun turu bağlanamaz', async () => {
  const g = await per(`/api/yolcular/${yeniId}/gorusmeler`, { yontem: 'POST', govde: { kanal: 'telefon', konu: 'Oda tercihi', ozet: 'Eşiyle kalmak istiyor', sonraki_takip: '2030-01-01' } });
  assert.equal(g.durum, 200);
  assert.equal((await per(`/api/yolcular/${yeniId}/gorusmeler`, { yontem: 'POST', govde: { kanal: 'guvercin', konu: 'x' } })).durum, 400);
  const baskaKayit = V.get('SELECT id FROM tur_kayitlari WHERE yolcu_id != ? LIMIT 1', yeniId).id;
  assert.equal((await per(`/api/yolcular/${yeniId}/gorusmeler`, { yontem: 'POST', govde: { kanal: 'telefon', konu: 'x', tur_kayit_id: baskaKayit } })).durum, 400);

  const t = await per(`/api/yolcular/${yeniId}/talepler`, { yontem: 'POST', govde: { kategori: 'Sağlık', aciklama: 'Tekerlekli sandalye', oncelik: 'yuksek' } });
  assert.equal(t.durum, 200);
  assert.ok((await per('/api/talepler')).veri.satirlar.some((x) => x.id === t.veri.id));
  assert.equal((await per(`/api/talepler/${t.veri.id}`, { yontem: 'PUT', govde: { durum: 'cozuldu' } })).durum, 200);
  assert.ok(V.get('SELECT kapanis FROM talepler WHERE id = ?', t.veri.id).kapanis);
  assert.ok(!(await per('/api/talepler')).veri.satirlar.some((x) => x.id === t.veri.id));
  assert.ok((await per('/api/talepler?durum=kapali')).veri.satirlar.some((x) => x.id === t.veri.id));
});

test('personel yolcu silemez ve anonimleştiremez; KVKK listesini göremez', async () => {
  assert.equal((await per(`/api/yolcular/${yeniId}`, { yontem: 'DELETE' })).durum, 403);
  assert.equal((await per(`/api/yolcular/${yeniId}/anonimlestir`, { yontem: 'POST', govde: { onay: 'x' } })).durum, 403);
  assert.equal((await per('/api/kvkk/saklama')).durum, 403);
});

test('tura kayıtlı yolcu silinemez; devam eden/gelecek turu olan anonimleştirilemez', async () => {
  const aktif = V.get("SELECT k.yolcu_id FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id WHERE t.kod = 'TR-DEMO-02' LIMIT 1").yolcu_id;
  assert.equal((await yon(`/api/yolcular/${aktif}`, { yontem: 'DELETE' })).durum, 400);
  const kayitNo = V.get('SELECT kayit_no FROM yolcular WHERE id = ?', aktif).kayit_no;
  const r = await yon(`/api/yolcular/${aktif}/anonimlestir`, { yontem: 'POST', govde: { onay: kayitNo } });
  assert.equal(r.durum, 400); assert.match(r.veri.hata, /gelecek bir turu/);
});

test('anonimleştirme: kişisel veriler silinir, mali kayıtlar kalır, sonra düzenlenemez', async () => {
  const gecmisYolcu = V.get(`SELECT k.yolcu_id FROM tur_kayitlari k JOIN turlar t ON t.id = k.tur_id WHERE t.kod = 'TR-DEMO-01'
    AND k.yolcu_id NOT IN (SELECT yolcu_id FROM tur_kayitlari k2 JOIN turlar t2 ON t2.id = k2.tur_id WHERE t2.kod != 'TR-DEMO-01') LIMIT 1`).yolcu_id;
  const y = V.get('SELECT * FROM yolcular WHERE id = ?', gecmisYolcu);
  const tahsilatOnce = V.get('SELECT COUNT(*) AS n, SUM(tutar) AS t FROM tahsilatlar h JOIN tur_kayitlari k ON k.id = h.tur_kayit_id WHERE k.yolcu_id = ?', y.id);
  assert.equal((await yon(`/api/yolcular/${y.id}/anonimlestir`, { yontem: 'POST', govde: { onay: 'yanlis' } })).durum, 400);
  assert.equal((await yon(`/api/yolcular/${y.id}/anonimlestir`, { yontem: 'POST', govde: { onay: y.kayit_no.toLowerCase() } })).durum, 200);
  const s = V.get('SELECT * FROM yolcular WHERE id = ?', y.id);
  assert.equal(s.ad, 'Anonim');
  for (const a of ['telefon', 'eposta', 'dogum_tarihi', 'pasaport_no_sifreli', 'pasaport_ozet', 'acil_ad', 'acil_tel', 'adres']) assert.equal(s[a], null, a);
  assert.ok(s.anonim_tarihi);
  assert.deepEqual(V.get('SELECT COUNT(*) AS n, SUM(tutar) AS t FROM tahsilatlar h JOIN tur_kayitlari k ON k.id = h.tur_kayit_id WHERE k.yolcu_id = ?', y.id), tahsilatOnce);
  assert.equal((await yon(`/api/yolcular/${y.id}`, { yontem: 'PUT', govde: { ad: 'Geri' } })).durum, 400);
  assert.equal((await yon(`/api/yolcular/${y.id}/gorusmeler`, { yontem: 'POST', govde: { kanal: 'telefon', konu: 'x' } })).durum, 400);
  assert.ok(!(await yon(`/api/yolcular?ara=${encodeURIComponent(y.ad)}`)).veri.satirlar.some((x) => x.id === y.id));
  assert.ok((await yon('/api/yolcular?filtre=anonim')).veri.satirlar.some((x) => x.id === y.id));
});

test('yanlışlıkla açılmış (tura kaydı olmayan) yolcu yönetici tarafından silinebilir', async () => {
  const { veri } = await yon('/api/yolcular', { yontem: 'POST', govde: { ad: 'Silinecek', soyad: 'Kayıt' } });
  assert.equal((await yon(`/api/yolcular/${veri.id}`, { yontem: 'DELETE' })).durum, 200);
  assert.equal((await yon(`/api/yolcular/${veri.id}`)).durum, 404);
});
