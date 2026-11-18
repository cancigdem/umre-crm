require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const { istemci, sunucuBaslat } = require('./_ortam');

let S, V, M, per, yon, acik;
const ADMIN = { kullanici_adi: 'admin', sifre: 'TestSifre12345' };
const gun = (n, d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

test.before(async () => {
  S = await sunucuBaslat();
  V = require('../src/db');
  M = require('../src/mesaj-kurallari');
  require('../src/demo').demoVerileriYukle();
  yon = istemci(S.taban);
  await yon('/api/giris', { yontem: 'POST', govde: ADMIN });
  const { veri } = await yon('/api/kullanicilar', { yontem: 'POST', govde: { kullanici_adi: 'per', ad_soyad: 'Personel Test', rol: 'personel' } });
  per = istemci(S.taban);
  await per('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'per', sifre: veri.gecici_sifre } });
  await per('/api/sifre', { yontem: 'POST', govde: { mevcut: veri.gecici_sifre, yeni: 'PersonelSifre9', tekrar: 'PersonelSifre9' } });
  acik = istemci(S.taban); // oturumsuz (yolcu)
});
test.after(() => S.kapat());

const gecmisTur = () => V.get("SELECT * FROM turlar WHERE kod = 'TR-DEMO-01'");
const sayi = (kod) => V.get('SELECT COUNT(*) AS n FROM mesajlar WHERE sablon_kodu = ?', kod).n;

test('şablonlarda 7. gün mesajı yoktur; yalnızca 4 otomatik kural vardır', () => {
  assert.deepEqual(V.all('SELECT kod FROM mesaj_sablonlari ORDER BY kod').map((s) => s.kod), ['donus_anket', 'donus_tesekkur', 'evrak_hatirlatma', 'hareket_hatirlatma']);
});

test('dönüşten 1 gün sonra teşekkür taslağı oluşur, anket henüz oluşmaz; mesaj izni olmayana taslak yok', () => {
  const t = gecmisTur(); // dönüş 2 gün önce
  // Bu turdaki bir yolcunun mesaj iznini kaldır: ona taslak hazırlanmamalı
  const izinsiz = V.get('SELECT k.id, k.yolcu_id FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id WHERE k.tur_id = ? AND y.telefon IS NOT NULL LIMIT 1', t.id);
  V.run('UPDATE yolcular SET iletisim_izni = 0 WHERE id = ?', izinsiz.yolcu_id);
  const r = M.kurallariCalistir();
  assert.ok(r.olusan > 0);
  const izinli = V.get("SELECT COUNT(*) AS n FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id WHERE k.tur_id = ? AND y.iletisim_izni = 1 AND (y.telefon IS NOT NULL OR y.eposta IS NOT NULL)", t.id).n;
  assert.equal(V.get("SELECT COUNT(*) AS n FROM mesajlar m JOIN tur_kayitlari k ON k.id = m.tur_kayit_id WHERE k.tur_id = ? AND m.sablon_kodu = 'donus_tesekkur'", t.id).n, izinli);
  assert.equal(sayi('donus_anket'), 0, 'dönüşten 3 gün geçmedi');
  assert.ok(r.atlanan_izinsiz >= 1);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM mesajlar WHERE tur_kayit_id = ?', izinsiz.id).n, 0);
  const m = V.get("SELECT * FROM mesajlar WHERE sablon_kodu = 'donus_tesekkur' LIMIT 1");
  assert.equal(m.durum, 'taslak'); assert.match(m.metin, /teşekkür/i); assert.ok(!/\{\w+\}/.test(m.metin), 'yer tutucu kalmamalı');
  assert.equal(m.planlanan, `${iso(gun(1, new Date(t.bitis)))} 10:00:00`);
});

test('kurallar tekrar çalışınca aynı mesaj ikinci kez oluşmaz', () => {
  const once = V.get('SELECT COUNT(*) AS n FROM mesajlar').n;
  assert.equal(M.kurallariCalistir().olusan, 0);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM mesajlar').n, once);
});

test('dönüşten 3 gün sonra anket + tarafsız Google daveti; 7. günde yeni mesaj yok', () => {
  V.ayarYaz('google_yorum_adresi', 'https://g.page/r/demo-test');
  const t = gecmisTur();
  M.kurallariCalistir({ an: new Date(`${iso(gun(3, new Date(t.bitis)))}T12:00:00`) });
  const a = V.get("SELECT * FROM mesajlar WHERE sablon_kodu = 'donus_anket' LIMIT 1");
  assert.ok(a, 'anket taslağı oluştu');
  assert.match(a.metin, /\/anket\/[A-Z0-9]{10}/);
  assert.match(a.metin, /g\.page\/r\/demo-test/);
  assert.match(a.metin, /olumlu ya da olumsuz/, 'davet tarafsız');
  const once = V.get('SELECT COUNT(*) AS n FROM mesajlar').n;
  const r7 = M.kurallariCalistir({ an: new Date(`${iso(gun(7, new Date(t.bitis)))}T12:00:00`) });
  assert.equal(r7.olusan, 0); assert.equal(V.get('SELECT COUNT(*) AS n FROM mesajlar').n, once);
});

test('Google adresi yoksa yorum daveti cümlesi mesajdan çıkarılır', () => {
  V.ayarYaz('google_yorum_adresi', '');
  const s = V.get("SELECT metin FROM mesaj_sablonlari WHERE kod = 'donus_anket'").metin;
  const m = M.metinOlustur(s, { ad_soyad: 'Ali Test', tur_ad: 'Tur', tarih: '2026-01-01', anket: 'https://x/anket/ABC' });
  assert.ok(!/Google/.test(m)); assert.match(m, /anket\/ABC/);
  V.ayarYaz('google_yorum_adresi', 'https://g.page/r/demo-test');
});

test('hareket hatırlatması yola çıkıştan 2 gün önce; evrak hatırlatması yalnızca zorunlu evrakı eksik olana', () => {
  const t = V.get("SELECT * FROM turlar WHERE kod = 'TR-DEMO-02'"); // 9 gün sonra
  assert.equal(M.kurallariCalistir({ an: new Date(`${iso(gun(-3, new Date(t.baslangic)))}T12:00:00`) }).onizleme.length >= 0, true);
  assert.equal(V.get("SELECT COUNT(*) AS n FROM mesajlar WHERE sablon_kodu = 'hareket_hatirlatma'").n, 0, '3 gün kala henüz yok');
  M.kurallariCalistir({ an: new Date(`${iso(gun(-2, new Date(t.baslangic)))}T11:00:00`) });
  const h = V.get("SELECT * FROM mesajlar WHERE sablon_kodu = 'hareket_hatirlatma' LIMIT 1");
  assert.ok(h); assert.match(h.metin, /İstanbul Havalimanı/);
  // Evrak hatırlatması: son teslim yaklaşan bir test turu
  const turId = V.ekle('turlar', { kod: 'TR-TEST-99', ad: 'Mesaj Testi', baslangic: iso(gun(40)), bitis: iso(gun(50)), kapasite: 5, durum: 'satista', evrak_son_teslim: iso(gun(7)), olusturma: 'x' });
  const ekle = (ad, tam) => {
    const y = V.ekle('yolcular', { kayit_no: `YLC-T-${ad}`, ad, soyad: 'Mesaj', telefon: '0500 000 99 99', iletisim_izni: 1, olusturma: 'x' });
    const k = V.ekle('tur_kayitlari', { yolcu_id: y, tur_id: turId, oda_tipi: 2, fiyat: 1, kayit_tarihi: 'x', durum: 'kesin' });
    for (const e of V.all('SELECT kod FROM evrak_turleri')) V.ekle('evraklar', { tur_kayit_id: k, evrak_kodu: e.kod, durum: tam ? 'kontrol' : 'eksik' });
    return k;
  };
  const eksikK = ekle('Eksik', false), tamK = ekle('Tam', true);
  M.kurallariCalistir();
  const ev = V.get("SELECT * FROM mesajlar WHERE sablon_kodu = 'evrak_hatirlatma' AND tur_kayit_id = ?", eksikK);
  assert.ok(ev); assert.match(ev.metin, /pasaport/);
  assert.ok(!V.get("SELECT 1 FROM mesajlar WHERE sablon_kodu = 'evrak_hatirlatma' AND tur_kayit_id = ?", tamK));
});

test('sistem ilk kurulduğunda çok eski turlar için geriye dönük toplu mesaj üretilmez', () => {
  const eski = V.ekle('turlar', { kod: 'TR-ESKI', ad: 'Eski tur', baslangic: iso(gun(-60)), bitis: iso(gun(-50)), kapasite: 5, durum: 'tamamlandi', olusturma: 'x' });
  const y = V.ekle('yolcular', { kayit_no: 'YLC-ESKI', ad: 'Eski', soyad: 'Yolcu', telefon: '0500 000 88 88', iletisim_izni: 1, olusturma: 'x' });
  const k = V.ekle('tur_kayitlari', { yolcu_id: y, tur_id: eski, oda_tipi: 2, fiyat: 1, kayit_tarihi: 'x', durum: 'kesin' });
  M.kurallariCalistir();
  assert.equal(V.get('SELECT COUNT(*) AS n FROM mesajlar WHERE tur_kayit_id = ?', k).n, 0);
});

test('API: taslak listesi, düzenleme, gönderildi işareti (izin kontrolüyle), iptal', async () => {
  const l = (await per('/api/mesajlar')).veri;
  assert.ok(l.satirlar.length > 0);
  assert.ok(l.satirlar.every((m) => m.durum === 'taslak'));
  const m = l.satirlar[0];
  assert.equal((await per(`/api/mesajlar/${m.id}`, { yontem: 'PUT', govde: { metin: '' } })).durum, 400);
  assert.equal((await per(`/api/mesajlar/${m.id}`, { yontem: 'PUT', govde: { metin: 'Düzenlenmiş metin', kanal: 'sms' } })).durum, 200);
  assert.equal((await per(`/api/mesajlar/${m.id}/gonderildi`, { yontem: 'POST' })).durum, 200);
  const g = V.get('SELECT * FROM mesajlar WHERE id = ?', m.id);
  assert.equal(g.durum, 'gonderildi'); assert.equal(g.gonderim_yolu, 'manuel'); assert.equal(g.gonderen, 'Personel Test'); assert.equal(g.kanal, 'sms');
  assert.equal((await per(`/api/mesajlar/${m.id}/gonderildi`, { yontem: 'POST' })).durum, 400, 'iki kez işaretlenmez');
  assert.equal((await per(`/api/mesajlar/${m.id}`, { yontem: 'PUT', govde: { metin: 'x' } })).durum, 400, 'gönderilen düzenlenmez');
  // İzni sonradan kaldırılan yolcunun taslağı gönderildi işaretlenemez
  const m2 = (await per('/api/mesajlar')).veri.satirlar[0];
  V.run('UPDATE yolcular SET iletisim_izni = 0 WHERE id = ?', m2.yolcu_id);
  const r = await per(`/api/mesajlar/${m2.id}/gonderildi`, { yontem: 'POST' });
  assert.equal(r.durum, 400); assert.match(r.veri.hata, /izni yok/);
  assert.equal((await per(`/api/mesajlar/${m2.id}/iptal`, { yontem: 'POST' })).durum, 200);
  assert.equal((await per('/api/mesaj-durumu')).veri.entegrasyon.whatsapp, false, 'entegrasyon yok olarak bildirilir');
});

test('tur duyurusu: yalnızca izinli yolculara, yer tutucular doldurularak taslak hazırlanır', async () => {
  const t = V.get("SELECT * FROM turlar WHERE kod = 'TR-DEMO-03'");
  const r = (await per(`/api/turlar/${t.id}/duyuru`, { yontem: 'POST', govde: { metin: 'Sayın {ad}, {tur} için toplantı var. — {acente}' } })).veri;
  const izinli = V.get("SELECT COUNT(*) AS n FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id WHERE k.tur_id = ? AND k.durum != 'iptal' AND y.iletisim_izni = 1 AND (y.telefon IS NOT NULL OR y.eposta IS NOT NULL)", t.id).n;
  assert.equal(r.olusan, izinli);
  const m = V.get("SELECT metin FROM mesajlar WHERE olusturan = 'per' ORDER BY id DESC LIMIT 1").metin;
  assert.match(m, /Demo Umre · 20 Gün/); assert.ok(!/\{/.test(m));
});

test('şablon düzenleme: yalnızca yönetici; bilinmeyen yer tutucu ve taraflı yorum daveti reddedilir', async () => {
  assert.equal((await per('/api/mesaj-sablonlari/donus_tesekkur', { yontem: 'PUT', govde: { metin: 'x' } })).durum, 403);
  assert.equal((await yon('/api/mesaj-sablonlari/donus_tesekkur', { yontem: 'PUT', govde: { metin: 'Merhaba {isim}' } })).durum, 400);
  assert.equal((await yon('/api/mesaj-sablonlari/donus_anket', { yontem: 'PUT', govde: { metin: 'Anket yok' } })).durum, 400, '{anket} zorunlu');
  assert.equal((await yon('/api/mesaj-sablonlari/donus_anket', { yontem: 'PUT', govde: { metin: 'Memnun kaldıysanız 5 yıldız verin: {google} {anket}' } })).durum, 400, 'taraflı davet');
  assert.equal((await yon('/api/mesaj-sablonlari/donus_tesekkur', { yontem: 'PUT', govde: { metin: 'Sayın {ad}, teşekkürler. — {acente}' } })).durum, 200);
});

test('anket sayfası: oturumsuz açılır, yalnızca ad ve tur görünür, bir kez yanıtlanır; düşük puan takibe düşer', async () => {
  const a = V.get('SELECT * FROM anketler LIMIT 1');
  const r = await acik(`/api/anket/${a.kod}`);
  assert.equal(r.durum, 200);
  assert.deepEqual(Object.keys(r.veri).sort(), ['acente', 'ad', 'google', 'tur', 'yanitlandi']);
  assert.equal(r.veri.google, null, 'yanıttan önce Google bağlantısı verilmez');
  assert.equal((await acik(`/api/anket/${a.kod}`, { yontem: 'POST', govde: { puan: 7 } })).durum, 400);
  const y = await acik(`/api/anket/${a.kod}`, { yontem: 'POST', govde: { puan: 2, yorum: 'Otel uzaktı', oneri: 'Daha yakın otel' } });
  assert.equal(y.durum, 200);
  assert.equal(y.veri.google, 'https://g.page/r/demo-test', 'düşük puanda da Google daveti gösterilir (tarafsız)');
  assert.equal((await acik(`/api/anket/${a.kod}`, { yontem: 'POST', govde: { puan: 5 } })).durum, 409, 'ikinci kez yanıtlanamaz');
  const s = V.get('SELECT * FROM anketler WHERE id = ?', a.id);
  assert.equal(s.puan, 2); assert.equal(s.takip_durumu, 'aranacak');
  const o = (await per('/api/anketler')).veri;
  assert.equal(o.ozet.aranacak, 1); assert.equal(o.ozet.ortalama, 2);
  assert.equal((await per(`/api/anketler/${a.id}`, { yontem: 'PUT', govde: { takip_durumu: 'arandi' } })).durum, 200);
});

test('anket güvenliği: geçersiz kod 404; anonimleştirilmiş yolcunun anketi açılmaz; istek sınırı vardır; sayfa HTML olarak sunulur', async () => {
  assert.equal((await acik('/api/anket/KISA')).durum, 404);
  assert.equal((await acik('/api/anket/AAAAAAAAAA')).durum, 404);
  const a = V.get('SELECT a.kod, k.yolcu_id FROM anketler a JOIN tur_kayitlari k ON k.id = a.tur_kayit_id WHERE a.puan IS NULL LIMIT 1');
  V.run("UPDATE yolcular SET anonim_tarihi = '2026-01-01' WHERE id = ?", a.yolcu_id);
  assert.equal((await acik(`/api/anket/${a.kod}`)).durum, 404);
  const sayfa = await fetch(`${S.taban}/anket/${a.kod}`);
  assert.equal(sayfa.status, 200); assert.match(await sayfa.text(), /Memnuniyet Anketi/);
  let son;
  for (let i = 0; i < 35; i++) son = await acik('/api/anket/BBBBBBBBBB');
  assert.equal(son.durum, 429);
});

test('WhatsApp / SMS / e-posta bağlantıları doğru numaraya ve kodlanmış metinle oluşur', async () => {
  const path = require('path'); const { pathToFileURL } = require('url');
  const m = await import(pathToFileURL(path.join(__dirname, '../public/js/sayfalar/mesajlar.js')).href);
  assert.equal(m.uluslararasi('0532 123 45 67'), '905321234567');
  assert.equal(m.uluslararasi('5321234567'), '905321234567');
  assert.equal(m.uluslararasi('+44 20 7946 0958'), '442079460958');
  const w = m.gonderimAdresi({ kanal: 'whatsapp', telefon: '0532 123 45 67', metin: 'Sayın Ayşe, & teşekkürler' });
  assert.equal(w.url, `https://wa.me/905321234567?text=${encodeURIComponent('Sayın Ayşe, & teşekkürler')}`);
  assert.match(m.gonderimAdresi({ kanal: 'sms', telefon: '05321234567', metin: 'x' }).url, /^sms:\+905321234567\?&body=x$/);
  assert.match(m.gonderimAdresi({ kanal: 'eposta', eposta: 'a@ornek.example', metin: 'x' }).url, /^mailto:a%40ornek\.example\?subject=/);
  assert.equal(m.gonderimAdresi({ kanal: 'whatsapp', telefon: null, metin: 'x' }), null);
});
