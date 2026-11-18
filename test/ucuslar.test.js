require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const { istemci, sunucuBaslat } = require('./_ortam');

let S, V, per, yon;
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

let turId; const k = {};
const UCUS = (ek = {}) => ({ yon: 'gidis', havayolu: 'Türk Hava Yolları', ucus_no: 'tk3691', pnr: 'abc12d', kalkis_yeri: 'ist', varis_yeri: 'jed', tarih: gun(150), kalkis_saati: '09:40', varis_saati: '13:35', ...ek });

test('kurulum', async () => {
  turId = (await yon('/api/turlar', { yontem: 'POST', govde: { ad: 'Uçuş Testi', baslangic: gun(150), bitis: gun(160), kapasite: 10, durum: 'satista', fiyatlar: [{ oda_tipi: 2, fiyat: 1, para_birimi: 'TRY' }] } })).veri.id;
  for (const [i, ad] of ['Ali', 'Veli', 'Ayşe'].entries()) {
    const y = (await yon('/api/yolcular', { yontem: 'POST', govde: { ad, soyad: 'Uçar', cinsiyet: ad === 'Ayşe' ? 'K' : 'E', dogum_tarihi: '1965-02-03', uyruk: 'TUR', pasaport_no: `UC${i}123456`, pasaport_bitis: gun(3000) } })).veri.id;
    assert.ok(y, `${ad} kaydedilemedi`);
    k[ad] = (await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 2 } })).veri.id;
  }
});

test('uçuşlar tablosunda kapı (gate) alanı yoktur', () => {
  const s = V.all('PRAGMA table_info(ucuslar)').map((r) => r.name).concat(V.all('PRAGMA table_info(ucus_yolculari)').map((r) => r.name));
  assert.ok(!s.some((x) => /kapi|gate/i.test(x)), s.join(','));
  for (const a of ['havayolu', 'ucus_no', 'pnr', 'tarih', 'kalkis_saati', 'varis_saati', 'yon']) assert.ok(s.includes(a), a);
});

let gidis, donus;
test('gidiş uçuşu eklenir; uçuş no, PNR ve havalimanı kodları tek biçime getirilir; tüm yolcular atanabilir', async () => {
  const r = await per(`/api/turlar/${turId}/ucuslar`, { yontem: 'POST', govde: { ...UCUS(), tumunu_ata: true } });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  gidis = r.veri.id;
  assert.equal(r.veri.eklenen, 3);
  const u = V.get('SELECT * FROM ucuslar WHERE id = ?', gidis);
  assert.equal(u.ucus_no, 'TK 3691'); assert.equal(u.pnr, 'ABC12D'); assert.equal(u.kalkis_yeri, 'IST'); assert.equal(u.varis_yeri, 'JED');
});

test('geçersiz uçuş bilgileri reddedilir', async () => {
  for (const g of [UCUS({ yon: 'aktarma' }), UCUS({ ucus_no: '3691' }), UCUS({ ucus_no: 'TK 36912' }), UCUS({ havayolu: '' }), UCUS({ kalkis_yeri: 'ISTA' }),
    UCUS({ varis_yeri: 'IST' }), UCUS({ tarih: gun(200) }), UCUS({ kalkis_saati: '25:00' }), UCUS({ pnr: 'AB' }), UCUS({ ucus_no: 'TK 3691' })]) {
    assert.equal((await per(`/api/turlar/${turId}/ucuslar`, { yontem: 'POST', govde: g })).durum, 400, JSON.stringify(g));
  }
});

test('dönüş uçuşu ayrı kayıttır; yolcu atama, yolcuya özel PNR, çıkarma', async () => {
  const r = await per(`/api/turlar/${turId}/ucuslar`, { yontem: 'POST', govde: UCUS({ yon: 'donus', ucus_no: 'TK3692', kalkis_yeri: 'MED', varis_yeri: 'IST', tarih: gun(160), pnr: '' }) });
  donus = r.veri.id;
  assert.equal(r.veri.eklenen, 0, 'tumunu_ata verilmedi');
  assert.equal((await per(`/api/ucuslar/${donus}/yolcular`, { yontem: 'POST', govde: { kayit_idler: [k.Ali, k.Veli], pnr: 'xyz789' } })).veri.eklenen, 2);
  assert.equal(V.get('SELECT pnr FROM ucus_yolculari WHERE ucus_id = ? AND tur_kayit_id = ?', donus, k.Ali).pnr, 'XYZ789');
  assert.equal((await per(`/api/ucuslar/${donus}/yolcular/${k.Veli}`, { yontem: 'PUT', govde: { pnr: 'veli01' } })).durum, 200);
  assert.equal((await per(`/api/ucuslar/${donus}/yolcular/${k.Veli}`, { yontem: 'DELETE' })).durum, 200);
  assert.equal((await per(`/api/ucuslar/${donus}/yolcular/${k.Veli}`, { yontem: 'DELETE' })).durum, 404);
  const v = (await per(`/api/turlar/${turId}/ucuslar`)).veri;
  const ali = v.kayitlar.find((x) => x.id === k.Ali), veli = v.kayitlar.find((x) => x.id === k.Veli);
  assert.equal(ali.gidis[0].ucus_id, gidis); assert.equal(ali.donus[0].ucus_id, donus);
  assert.deepEqual(veli.donus, []);
});

test('aynı yönde başka uçuşa taşıma ve aktarmalı (iki uçuş) ekleme', async () => {
  const ikinci = (await per(`/api/turlar/${turId}/ucuslar`, { yontem: 'POST', govde: UCUS({ ucus_no: 'SV 123', havayolu: 'Saudia', kalkis_yeri: 'IST', varis_yeri: 'MED' }) })).veri.id;
  await per(`/api/ucuslar/${ikinci}/yolcular`, { yontem: 'POST', govde: { kayit_idler: [k.Ayşe], tasi: true } });
  assert.deepEqual(V.all("SELECT ucus_id FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE tur_kayit_id = ? AND u.yon = 'gidis'", k.Ayşe).map((r) => r.ucus_id), [ikinci]);
  await per(`/api/ucuslar/${gidis}/yolcular`, { yontem: 'POST', govde: { kayit_idler: [k.Ayşe] } });
  assert.equal(V.get("SELECT COUNT(*) AS n FROM ucus_yolculari uy JOIN ucuslar u ON u.id = uy.ucus_id WHERE tur_kayit_id = ? AND u.yon = 'gidis'", k.Ayşe).n, 2, 'aktarmalı');
});

test('başka turun veya iptal kaydın yolcusu uçuşa eklenemez; iptal edilen kayıt uçuştan düşer', async () => {
  const baska = V.get('SELECT id FROM tur_kayitlari WHERE tur_id != ? LIMIT 1', turId).id;
  assert.equal((await per(`/api/ucuslar/${gidis}/yolcular`, { yontem: 'POST', govde: { kayit_idler: [baska] } })).durum, 400);
  await per(`/api/tur-kayitlari/${k.Veli}/iptal`, { yontem: 'POST', govde: { neden: 'Test' } });
  assert.equal(V.get('SELECT COUNT(*) AS n FROM ucus_yolculari WHERE tur_kayit_id = ?', k.Veli).n, 0);
  assert.equal((await per(`/api/ucuslar/${gidis}/yolcular`, { yontem: 'POST', govde: { kayit_idler: [k.Veli] } })).durum, 400);
});

test('uçuş listesi: pasaport varsayılan maskeli; tam numara yalnızca dışa aktarmada ve kayıt altında', async () => {
  let l = (await per(`/api/turlar/${turId}/ucus-listesi?ucus=${gidis}`)).veri;
  const ali = l.bolumler[0].yolcular.find((y) => y.ad === 'Ali');
  assert.match(ali.pasaport_no, /\*/);
  assert.equal(ali.pnr, 'ABC12D', 'yolcuya özel PNR yoksa grup PNR');
  assert.equal((await per(`/api/turlar/${turId}/ucus-listesi?ucus=${gidis}&pasaport=1`)).durum, 400, 'dışa aktarma dışında tam numara verilmez');
  l = (await per(`/api/turlar/${turId}/ucus-listesi?ucus=${gidis}&pasaport=1&amac=disa&bicim=xlsx`)).veri;
  assert.equal(l.pasaport_tam, true);
  assert.ok(l.bolumler[0].yolcular.every((y) => /^UC\d{7}$/.test(y.pasaport_no)), JSON.stringify(l.bolumler[0].yolcular));
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Uçuş listesi dışa aktarıldı' AND ozet LIKE '%tam pasaport%' AND kullanici_adi = 'per'"));
  const hepsi = (await per(`/api/turlar/${turId}/ucus-listesi`)).veri;
  assert.deepEqual(hepsi.bolumler.map((b) => b.yon), ['Gidiş', 'Gidiş', 'Dönüş']);
  assert.ok(!JSON.stringify(hepsi).match(/"(kapi|gate)/i));
  const donusListe = hepsi.bolumler.find((b) => b.yon === 'Dönüş');
  assert.equal(donusListe.yolcular.find((y) => y.ad === 'Ali').pnr, 'XYZ789');
});

test('yolcusu olan uçuşun yönü değiştirilemez; silmek için onay gerekir', async () => {
  assert.equal((await per(`/api/ucuslar/${gidis}`, { yontem: 'PUT', govde: UCUS({ yon: 'donus' }) })).durum, 400);
  assert.equal((await per(`/api/ucuslar/${gidis}`, { yontem: 'PUT', govde: UCUS({ kalkis_saati: '10:00' }) })).durum, 200);
  const r = await per(`/api/ucuslar/${gidis}`, { yontem: 'DELETE' });
  assert.equal(r.durum, 409); assert.equal(r.veri.onay_gerekli, true);
  assert.equal((await per(`/api/ucuslar/${gidis}?onay=1`, { yontem: 'DELETE' })).durum, 200);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM ucus_yolculari WHERE ucus_id = ?', gidis).n, 0);
});

test('panel: 30 gün içinde uçuşu eksik yolcu sayısı hesaplanır', async () => {
  const p = (await per('/api/panel')).veri;
  assert.equal(typeof p.uyarilar.ucussuz, 'number');
});

test('listeler Türkçe alfabeye göre sıralanır (Ç C\'den, Ş S\'den sonra gelir)', async () => {
  const demo = V.get("SELECT id FROM turlar WHERE kod = 'TR-DEMO-02'").id;
  const l = (await per(`/api/turlar/${demo}/ucus-listesi`)).veri.bolumler[0].yolcular.map((y) => y.soyad);
  const tr = new Intl.Collator('tr', { sensitivity: 'base' });
  assert.deepEqual(l, [...l].sort(tr.compare));
  const ilkS = l.findIndex((s) => s.startsWith('S') || s.startsWith('Ş'));
  if (l.some((s) => s.startsWith('Ş')) && l.some((s) => s.startsWith('Y'))) assert.ok(l.findIndex((s) => s.startsWith('Ş')) < l.findIndex((s) => s.startsWith('Y')), 'Ş, Y\'den önce');
  assert.ok(ilkS >= 0);
});
