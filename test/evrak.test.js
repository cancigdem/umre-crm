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
test('kurulum: 20 gün sonra hareket eden tur', async () => {
  turId = (await yon('/api/turlar', { yontem: 'POST', govde: { ad: 'Evrak Testi', baslangic: gun(20), bitis: gun(30), kapasite: 10, durum: 'satista', evrak_son_teslim: gun(5), fiyatlar: [{ oda_tipi: 2, fiyat: 1000, para_birimi: 'TRY' }] } })).veri.id;
  for (const [ad, pas] of [['Tam', 'EV1000001'], ['Eksik', null]]) {
    const y = (await yon('/api/yolcular', { yontem: 'POST', govde: { ad, soyad: 'Evrakçı', telefon: '05000001111', pasaport_no: pas, pasaport_bitis: pas ? gun(2000) : null } })).veri.id;
    k[ad] = (await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 2 } })).veri.id;
  }
});

test('evrak tablosu: her yolcu için tüm aktif evrak türleri ve vize/Nusuk satırı', async () => {
  const v = (await per(`/api/turlar/${turId}/evrak`)).veri;
  assert.equal(v.kayitlar.length, 2);
  const tam = v.kayitlar.find((x) => x.id === k.Tam);
  assert.deepEqual(Object.keys(tam.evrak).sort(), v.turler.map((t) => t.kod).sort());
  assert.ok(Object.values(tam.evrak).every((e) => e.durum === 'eksik'));
  assert.equal(tam.vize.vize_durum, 'bekliyor'); assert.equal(tam.vize.nusuk_durum, 'bekliyor');
  assert.equal(v.kayitlar.find((x) => x.id === k.Eksik).pasaport_uyari, 'Pasaport no yok');
});

test('evrak durumu: teslim → kontrol tarihleri dolar; red için neden zorunlu; eksik tarihleri temizler', async () => {
  const e = V.get("SELECT id FROM evraklar WHERE tur_kayit_id = ? AND evrak_kodu = 'fotograf'", k.Tam).id;
  assert.equal((await per(`/api/evraklar/${e}`, { yontem: 'PUT', govde: { durum: 'teslim' } })).durum, 200);
  let r = V.get('SELECT * FROM evraklar WHERE id = ?', e);
  assert.equal(r.teslim_tarihi, gun(0)); assert.equal(r.kontrol_tarihi, null);
  await per(`/api/evraklar/${e}`, { yontem: 'PUT', govde: { durum: 'kontrol' } });
  r = V.get('SELECT * FROM evraklar WHERE id = ?', e);
  assert.equal(r.kontrol_tarihi, gun(0));
  assert.equal((await per(`/api/evraklar/${e}`, { yontem: 'PUT', govde: { durum: 'red' } })).durum, 400);
  assert.equal((await per(`/api/evraklar/${e}`, { yontem: 'PUT', govde: { durum: 'red', aciklama: 'Arka plan beyaz değil' } })).durum, 200);
  assert.equal((await per(`/api/evraklar/${e}`, { yontem: 'PUT', govde: { durum: 'onayli' } })).durum, 400);
  await per(`/api/evraklar/${e}`, { yontem: 'PUT', govde: { durum: 'eksik' } });
  r = V.get('SELECT * FROM evraklar WHERE id = ?', e);
  assert.equal(r.teslim_tarihi, null); assert.equal(r.kontrol_tarihi, null);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Evrak durumu güncellendi' AND ozet LIKE '%Reddedildi%'"));
});

test('toplu evrak: seçilenlerin aynı evrakı tek seferde işaretlenir; başka turun kaydı etkilenmez', async () => {
  const baska = V.get('SELECT id FROM tur_kayitlari WHERE tur_id != ? LIMIT 1', turId).id;
  const once = V.get("SELECT durum FROM evraklar WHERE tur_kayit_id = ? AND evrak_kodu = 'kimlik'", baska).durum;
  for (const kod of ['pasaport', 'fotograf', 'kimlik', 'sozlesme', 'asi']) {
    const r = await per(`/api/turlar/${turId}/evrak-toplu`, { yontem: 'POST', govde: { kayit_idler: [k.Tam, baska], evrak_kodu: kod, durum: 'kontrol' } });
    assert.equal(r.veri.guncellenen, 1);
  }
  assert.equal(V.get("SELECT durum FROM evraklar WHERE tur_kayit_id = ? AND evrak_kodu = 'kimlik'", baska).durum, once);
  assert.equal(V.get("SELECT COUNT(*) AS n FROM evraklar WHERE tur_kayit_id = ? AND durum = 'kontrol'", k.Tam).n, 5);
});

test('vize: başvuru/onay tarihleri kurala uyar; vize no şifreli saklanır, maskeli döner, açmak kaydedilir', async () => {
  const p = (g) => per(`/api/tur-kayitlari/${k.Tam}/vize-nusuk`, { yontem: 'PUT', govde: g });
  assert.equal((await p({ vize_durum: 'basvuruldu' })).durum, 400, 'başvuru tarihi gerekli');
  assert.equal((await p({ vize_durum: 'onaylandi', vize_basvuru_tarihi: gun(-5) })).durum, 400, 'onay tarihi gerekli');
  assert.equal((await p({ vize_durum: 'onaylandi', vize_basvuru_tarihi: gun(-5), vize_onay_tarihi: gun(-7) })).durum, 400, 'onay başvurudan önce');
  assert.equal((await p({ vize_durum: 'onaylandi', vize_basvuru_tarihi: gun(-5), vize_onay_tarihi: gun(1) })).durum, 400, 'ileri tarih');
  assert.equal((await p({ vize_durum: 'onaylandi', vize_basvuru_tarihi: gun(-5), vize_onay_tarihi: gun(-1), vize_no: 'v-123 456' })).durum, 200);
  const ham = V.get('SELECT vize_no_sifreli FROM vize_nusuk WHERE tur_kayit_id = ?', k.Tam).vize_no_sifreli;
  assert.ok(ham && !ham.includes('V-123456'));
  const v = (await per(`/api/turlar/${turId}/evrak`)).veri;
  const metin = JSON.stringify(v);
  assert.ok(!metin.includes('V-123456') && !metin.includes('vize_no_sifreli'));
  assert.match(v.kayitlar.find((x) => x.id === k.Tam).vize.vize_no_maske, /\*/);
  assert.equal((await per(`/api/tur-kayitlari/${k.Tam}/vize-no`, { yontem: 'POST' })).veri.vize_no, 'V-123456');
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Vize numarası açıkça görüntülendi'"));
  // Boş vize no gönderilirse mevcut numara korunur
  await p({ vize_no: '' });
  assert.equal(V.get('SELECT vize_no_sifreli FROM vize_nusuk WHERE tur_kayit_id = ?', k.Tam).vize_no_sifreli, ham);
});

test('Nusuk: hatalı ise açıklama zorunlu; kayıtlı olunca tarih dolar; toplu güncelleme', async () => {
  assert.equal((await per(`/api/tur-kayitlari/${k.Eksik}/vize-nusuk`, { yontem: 'PUT', govde: { nusuk_durum: 'hatali' } })).durum, 400);
  assert.equal((await per(`/api/tur-kayitlari/${k.Eksik}/vize-nusuk`, { yontem: 'PUT', govde: { nusuk_durum: 'hatali', aciklama: 'Doğum tarihi yanlış girilmiş' } })).durum, 200);
  const r = await per(`/api/turlar/${turId}/vize-toplu`, { yontem: 'POST', govde: { alan: 'nusuk', durum: 'kayitli', kayit_idler: [k.Tam] } });
  assert.equal(r.veri.guncellenen, 1);
  assert.equal(V.get('SELECT nusuk_tarih FROM vize_nusuk WHERE tur_kayit_id = ?', k.Tam).nusuk_tarih, gun(0));
  assert.equal((await per(`/api/turlar/${turId}/vize-toplu`, { yontem: 'POST', govde: { alan: 'vize', durum: 'basvuruldu', kayit_idler: [k.Eksik] } })).durum, 400, 'tarih yok');
  assert.equal((await per(`/api/turlar/${turId}/vize-toplu`, { yontem: 'POST', govde: { alan: 'vize', durum: 'basvuruldu', basvuru_tarihi: gun(0), kayit_idler: [k.Eksik] } })).durum, 200);
});

test('uyarı merkezi: eksikler önem sırasıyla, ilgili ekran bağlantılarıyla listelenir', async () => {
  const v = (await per(`/api/turlar/${turId}/uyarilar`)).veri;
  assert.equal(v.kalan_gun, 20);
  const bul = (kat, ad, desen) => v.uyarilar.find((u) => u.kategori === kat && (!ad || u.yolcu?.ad_soyad === ad) && desen.test(u.mesaj));
  assert.ok(bul('Konaklama', null, /Mekke/), 'tur geneli: konaklama yok');
  assert.ok(bul('Uçuş', null, /Gidiş/));
  assert.equal(bul('Pasaport', 'Eksik Evrakçı', /girilmemiş/).seviye, 'kritik', '45 gün içinde pasaportsuz yolcu kritik');
  const ev = bul('Evrak', 'Eksik Evrakçı', /Eksik evrak/);
  assert.equal(ev.seviye, 'kritik', 'son teslim (5 gün sonra) geçmedi ama tur 30 gün içinde');
  assert.equal(ev.adres, '#/operasyon/evrak');
  assert.ok(!bul('Evrak', 'Tam Evrakçı', /Eksik evrak/), 'evrakı tam olan için uyarı yok');
  assert.ok(bul('Nusuk', 'Eksik Evrakçı', /hatalı/));
  assert.ok(!bul('Vize', 'Tam Evrakçı', /./), 'vizesi onaylı');
  assert.ok(bul('Vize', 'Eksik Evrakçı', /sonuçlanmadı/));
  assert.ok(bul('Kayıt', 'Tam Evrakçı', /Ön kayıt/));
  assert.ok(bul('İletişim', 'Tam Evrakçı', /Mesaj izni yok/));
  // Sıralama: önce kritikler
  const sira = { kritik: 0, uyari: 1, bilgi: 2 };
  assert.ok(v.uyarilar.every((u, i) => i === 0 || sira[v.uyarilar[i - 1].seviye] <= sira[u.seviye]));
});

test('uyarılar tur yaklaştıkça kritikleşir; tamamlanan turda uyarı üretilmez', async () => {
  const { turUyarilari } = require('../src/rotalar/evrak');
  const t = V.get('SELECT * FROM turlar WHERE id = ?', turId);
  const uzak = turUyarilari({ ...t, baslangic: gun(80), bitis: gun(90) });
  const yakin = turUyarilari(t);
  const ucus = (r) => r.uyarilar.find((u) => u.kategori === 'Uçuş' && !u.yolcu).seviye;
  assert.equal(ucus(uzak), 'uyari'); assert.equal(ucus(yakin), 'kritik');
  const gecmis = turUyarilari(V.get("SELECT * FROM turlar WHERE kod = 'TR-DEMO-01'"));
  assert.equal(gecmis.gecmis, true); assert.equal(gecmis.uyarilar.length, 0);
});

test('evrak türleri: yalnızca yönetici ekler; yeni tür mevcut yolculara eksik olarak eklenir; pasif tür listeden çıkar', async () => {
  assert.equal((await per('/api/evrak-turleri', { yontem: 'POST', govde: { ad: 'Aile cüzdanı' } })).durum, 403);
  const r = await yon('/api/evrak-turleri', { yontem: 'POST', govde: { ad: 'Aile cüzdanı fotokopisi', zorunlu: false } });
  assert.equal(r.durum, 200); assert.equal(r.veri.kod, 'aile_cuzdani_fotokopisi');
  let v = (await per(`/api/turlar/${turId}/evrak`)).veri;
  assert.ok(v.turler.some((t) => t.kod === r.veri.kod));
  assert.equal(v.kayitlar.find((x) => x.id === k.Tam).evrak[r.veri.kod].durum, 'eksik');
  // Zorunlu olmayan evrak eksik uyarısı üretmez
  assert.ok(!(await per(`/api/turlar/${turId}/uyarilar`)).veri.uyarilar.some((u) => u.yolcu?.ad_soyad === 'Tam Evrakçı' && /Aile/.test(u.mesaj)));
  await yon(`/api/evrak-turleri/${r.veri.kod}`, { yontem: 'PUT', govde: { ad: 'Aile cüzdanı fotokopisi', aktif: false, zorunlu: false } });
  v = (await per(`/api/turlar/${turId}/evrak`)).veri;
  assert.ok(!v.turler.some((t) => t.kod === r.veri.kod));
  assert.ok(V.get('SELECT 1 FROM evraklar WHERE evrak_kodu = ?', r.veri.kod), 'kayıtlar silinmez');
});

test('iptal edilmiş kaydın evrakı ve vizesi değiştirilemez', async () => {
  await per(`/api/tur-kayitlari/${k.Eksik}/iptal`, { yontem: 'POST', govde: { neden: 'Test' } });
  const e = V.get("SELECT id FROM evraklar WHERE tur_kayit_id = ? LIMIT 1", k.Eksik).id;
  assert.equal((await per(`/api/evraklar/${e}`, { yontem: 'PUT', govde: { durum: 'kontrol' } })).durum, 400);
  assert.equal((await per(`/api/tur-kayitlari/${k.Eksik}/vize-nusuk`, { yontem: 'PUT', govde: { nusuk_durum: 'kayitli' } })).durum, 400);
  assert.ok(!(await per(`/api/turlar/${turId}/uyarilar`)).veri.uyarilar.some((u) => u.yolcu?.ad_soyad === 'Eksik Evrakçı'), 'iptal kayıt uyarı üretmez');
});
