require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');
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

let turId, mekkeOtel, medineOtel, mekke, medine;
const kayitlar = {};

test('kurulum: test turu ve yolcuları', async () => {
  turId = (await yon('/api/turlar', { yontem: 'POST', govde: { ad: 'Odalama Testi', baslangic: gun(120), bitis: gun(130), kapasite: 20, durum: 'satista', fiyatlar: [2, 3, 4].map((t) => ({ oda_tipi: t, fiyat: 100000, para_birimi: 'TRY' })) } })).veri.id;
  const liste = [['Ayşe', 'K', 2], ['Fatma', 'K', 2], ['Ali', 'E', 3], ['Veli', 'E', 3], ['Can', 'E', 3], ['Zeynep', 'K', 4], ['Emine', 'K', 4]];
  for (const [ad, c, tip] of liste) {
    const y = (await yon('/api/yolcular', { yontem: 'POST', govde: { ad, soyad: 'Odatest', cinsiyet: c, dogum_tarihi: `19${60 + liste.findIndex((x) => x[0] === ad)}-01-01` } })).veri.id;
    kayitlar[ad] = (await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: tip } })).veri.id;
  }
  assert.equal(Object.keys(kayitlar).length, 7);
});

test('oteller: şehir zorunlu, aynı şehirde aynı ad tekrar eklenemez', async () => {
  mekkeOtel = (await per('/api/oteller', { yontem: 'POST', govde: { ad: 'Test Mekke Oteli', sehir: 'mekke', harem_mesafe: '300 m' } })).veri.id;
  medineOtel = (await per('/api/oteller', { yontem: 'POST', govde: { ad: 'Test Medine Oteli', sehir: 'medine' } })).veri.id;
  assert.equal((await per('/api/oteller', { yontem: 'POST', govde: { ad: 'Test Mekke Oteli', sehir: 'mekke' } })).durum, 400);
  assert.equal((await per('/api/oteller', { yontem: 'POST', govde: { ad: 'X', sehir: 'cidde' } })).durum, 400);
  // Şehri farklı otelde aynı ad olabilir
  assert.equal((await per('/api/oteller', { yontem: 'POST', govde: { ad: 'Test Mekke Oteli', sehir: 'medine' } })).durum, 200);
});

test('konaklama: Mekke ve Medine ayrı; otel şehri uymalı, tarihler tur içinde ve çakışmasız olmalı', async () => {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', turId);
  const r = (g) => per(`/api/turlar/${turId}/konaklamalar`, { yontem: 'POST', govde: g });
  assert.equal((await r({ sehir: 'medine', otel_id: mekkeOtel, giris: t.baslangic, cikis: gun(126) })).durum, 400, 'Mekke oteli Medine konaklamasına seçilemez');
  assert.equal((await r({ sehir: 'mekke', otel_id: mekkeOtel, giris: gun(110), cikis: gun(126) })).durum, 400, 'tur dışında');
  assert.equal((await r({ sehir: 'mekke', otel_id: mekkeOtel, giris: gun(126), cikis: gun(126) })).durum, 400, 'çıkış girişten sonra olmalı');
  const m = await r({ sehir: 'mekke', otel_id: mekkeOtel, giris: t.baslangic, cikis: gun(126) });
  assert.equal(m.durum, 200); mekke = m.veri.id;
  assert.equal((await r({ sehir: 'medine', otel_id: medineOtel, giris: gun(125), cikis: t.bitis })).durum, 400, 'Mekke ile çakışıyor');
  const d = await r({ sehir: 'medine', otel_id: medineOtel, giris: gun(126), cikis: t.bitis });
  assert.equal(d.durum, 200, 'çıkış günü bir sonrakinin giriş günü olabilir'); medine = d.veri.id;
});

test('oda oluşturma: seçilen kişiler birlikte yerleşir; kapasiteden fazla kişi seçilemez', async () => {
  const r = await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 2, kayit_idler: [kayitlar.Ayşe, kayitlar.Fatma] } });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  assert.equal((await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 2, kayit_idler: [kayitlar.Ali, kayitlar.Veli, kayitlar.Can] } })).durum, 400);
  assert.equal((await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 5, kayit_idler: [kayitlar.Ali] } })).durum, 400);
  assert.equal((await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 3, kayit_idler: [] } })).durum, 400);
});

test('aynı otelde bir yolcu ikinci odaya yerleştirilemez; Medine odalaması ayrıdır', async () => {
  const r = await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 2, kayit_idler: [kayitlar.Ayşe] } });
  assert.equal(r.durum, 400); assert.match(r.veri.hata, /zaten bir odada/);
  assert.equal((await per(`/api/konaklamalar/${medine}/odalar`, { yontem: 'POST', govde: { tip: 2, kayit_idler: [kayitlar.Ayşe] } })).durum, 200, 'Medine bağımsız');
});

test('başka turun veya iptal edilmiş kaydın yolcusu yerleştirilemez', async () => {
  const baska = V.get('SELECT id FROM tur_kayitlari WHERE tur_id != ? LIMIT 1', turId).id;
  assert.equal((await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 2, kayit_idler: [baska] } })).durum, 400);
  const y = (await yon('/api/yolcular', { yontem: 'POST', govde: { ad: 'İptal', soyad: 'Odatest' } })).veri.id;
  const k = (await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 2 } })).veri.id;
  await per(`/api/tur-kayitlari/${k}/iptal`, { yontem: 'POST', govde: { neden: 'Test' } });
  const r = await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 2, kayit_idler: [k] } });
  assert.equal(r.durum, 400); assert.match(r.veri.hata, /iptal/);
});

test('uyarılar: farklı oda tipi tercihi ve kadın-erkek karışık oda onay ister; onayla oluşturulur', async () => {
  let r = await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 4, kayit_idler: [kayitlar.Ali, kayitlar.Zeynep] } });
  assert.equal(r.durum, 409); assert.equal(r.veri.onay_gerekli, true);
  assert.ok(r.veri.uyarilar.some((u) => /oda tipi farklı/.test(u)));
  assert.ok(r.veri.uyarilar.some((u) => /Kadın ve erkek/.test(u)));
  r = await per(`/api/konaklamalar/${mekke}/odalar`, { yontem: 'POST', govde: { tip: 4, kayit_idler: [kayitlar.Ali, kayitlar.Zeynep], uyari_onay: true } });
  assert.equal(r.durum, 200);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Oda oluşturuldu' AND ozet LIKE '%uyarı onaylandı%'"));
});

test('mevcut odaya ekleme, odadan çıkarma; kapasite dolunca eklenemez; oda tipi kişi sayısının altına düşürülemez', async () => {
  const oda = V.get('SELECT oda_grubu_id AS id FROM oda_yerlesimleri WHERE konaklama_id = ? AND tur_kayit_id = ?', mekke, kayitlar.Zeynep).id;
  const ek = await per(`/api/odalar/${oda}/yolcular`, { yontem: 'POST', govde: { tur_kayit_id: kayitlar.Emine } });
  assert.equal(ek.durum, 200, JSON.stringify(ek.veri));
  // Veli 3 kişilik oda tercih etmişti: 4 kişilik odaya eklemek yeni bir uyarı doğurur, onay ister
  const veli = await per(`/api/odalar/${oda}/yolcular`, { yontem: 'POST', govde: { tur_kayit_id: kayitlar.Veli } });
  assert.equal(veli.durum, 409); assert.ok(veli.veri.uyarilar.some((u) => /Veli/.test(u)));
  assert.equal((await per(`/api/odalar/${oda}/yolcular`, { yontem: 'POST', govde: { tur_kayit_id: kayitlar.Veli, uyari_onay: true } })).durum, 200);
  assert.equal((await per(`/api/odalar/${oda}/yolcular`, { yontem: 'POST', govde: { tur_kayit_id: kayitlar.Can, uyari_onay: true } })).durum, 400, 'oda dolu');
  assert.equal((await per(`/api/odalar/${oda}`, { yontem: 'PUT', govde: { tip: 2 } })).durum, 400);
  assert.equal((await per(`/api/odalar/${oda}/yolcular/${kayitlar.Veli}`, { yontem: 'DELETE' })).durum, 200);
  assert.equal((await per(`/api/odalar/${oda}/yolcular/${kayitlar.Veli}`, { yontem: 'DELETE' })).durum, 404);
  const v = (await per(`/api/konaklamalar/${mekke}/odalama`)).veri;
  assert.ok(v.yerlesmemis.some((y) => y.id === kayitlar.Veli));
  assert.equal(v.odalar.find((o) => o.id === oda).kisiler.length, 3);
});

test('odalama verisinde ve listede oda numarası yoktur; liste otel, tur, oda tipi ve aynı odadakileri içerir', async () => {
  const v = (await per(`/api/konaklamalar/${mekke}/odalama`)).veri;
  const sutunlar = Object.keys(v.odalar[0]);
  assert.ok(!sutunlar.some((s) => /^(oda_)?no$|numara|number|kapi|gate/i.test(s)), sutunlar.join(','));
  const l = (await per(`/api/turlar/${turId}/odalama-listesi`)).veri;
  assert.equal(l.tur.ad, 'Odalama Testi');
  assert.deepEqual(l.bolumler.map((b) => b.sehir), ['Mekke', 'Medine']);
  const b = l.bolumler[0];
  assert.equal(b.otel, 'Test Mekke Oteli');
  const ikili = b.odalar.find((o) => o.tip === 2);
  assert.deepEqual(ikili.kisiler.map((k) => k.ad_soyad).sort(), ['Ayşe Odatest', 'Fatma Odatest']);
  assert.ok(!JSON.stringify(l).match(/"(oda_no|numara|kapi)"/));
  assert.ok(b.yerlesmemis.includes('Veli Odatest'));
});

test('dışa aktarma işlem geçmişine yazılır (kişisel veri içeren liste)', async () => {
  await per(`/api/turlar/${turId}/odalama-listesi?amac=disa&bicim=pdf&konaklama=${mekke}`);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Odalama listesi dışa aktarıldı' AND kullanici_adi = 'per' AND ozet LIKE '%PDF%'"));
});

test('Mekke odalaması Medine\'ye kopyalanır; mevcut odalama varsa onay istenir', async () => {
  let r = await per(`/api/konaklamalar/${medine}/kopyala`, { yontem: 'POST', govde: { kaynak_id: mekke } });
  assert.equal(r.durum, 409, 'Medine\'de Ayşe\'nin odası var');
  r = await per(`/api/konaklamalar/${medine}/kopyala`, { yontem: 'POST', govde: { kaynak_id: mekke, degistir: true } });
  assert.equal(r.durum, 200);
  const odalar = (k) => V.all('SELECT g.tip, (SELECT group_concat(tur_kayit_id) FROM (SELECT tur_kayit_id FROM oda_yerlesimleri WHERE oda_grubu_id = g.id ORDER BY tur_kayit_id)) AS k FROM oda_gruplari g WHERE konaklama_id = ? ORDER BY tip, k', k);
  assert.deepEqual(odalar(medine), odalar(mekke));
  assert.equal((await per(`/api/konaklamalar/${medine}/kopyala`, { yontem: 'POST', govde: { kaynak_id: V.get('SELECT id FROM konaklamalar WHERE tur_id != ? LIMIT 1', turId).id } })).durum, 400, 'başka turdan kopyalanamaz');
});

test('odalaması olan konaklama onaysız silinemez; oda tipi değişen yolcu için tur kaydı kuralı geçerli', async () => {
  const r = await per(`/api/konaklamalar/${medine}`, { yontem: 'DELETE' });
  assert.equal(r.durum, 409); assert.equal(r.veri.onay_gerekli, true);
  assert.equal((await per(`/api/tur-kayitlari/${kayitlar.Ayşe}`, { yontem: 'PUT', govde: { oda_tipi: 3 } })).durum, 400, 'odadaki yolcunun tipi değişmez');
  assert.equal((await per(`/api/konaklamalar/${medine}?onay=1`, { yontem: 'DELETE' })).durum, 200);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM oda_gruplari WHERE konaklama_id = ?', medine).n, 0);
});

test('Excel üretici: geçerli xlsx paketi, birden çok sayfa, formül enjeksiyonu engellenir', async () => {
  const M = await import(pathToFileURL(path.join(__dirname, '../public/js/disa-aktar.js')).href);
  const blob = M.xlsxOlustur([
    { ad: 'Mekke - Otel', ustBilgi: ['Başlık'], basliklar: ['Oda tipi', '1. kişi'], satirlar: [['2 kişilik', 'Ayşe Şahin'], ['3 kişilik', '=HYPERLINK("x")']] },
    { ad: 'Medine - Otel', basliklar: ['A'], satirlar: [['b']] },
  ]);
  const b = Buffer.from(await blob.arrayBuffer());
  assert.equal(b.readUInt32LE(0), 0x04034b50, 'ZIP imzası');
  const metin = b.toString('utf8');
  assert.ok(metin.includes('sheet2.xml') && metin.includes('name="Medine - Otel"'));
  assert.ok(metin.includes('Ayşe Şahin'), 'Türkçe karakterler korunur');
  assert.ok(metin.includes("'=HYPERLINK") && !metin.includes('<t xml:space="preserve">=HYPERLINK'), 'formül metin olarak yazılır');
  assert.equal(M.dosyaAdi('Demo Umre · 14 Gün / Şubat'), 'Demo-Umre-14-Gun-Subat');
});
