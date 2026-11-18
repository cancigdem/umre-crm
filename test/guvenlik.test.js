require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const { istemci, sunucuBaslat } = require('./_ortam');

let S, V;
test.before(async () => { S = await sunucuBaslat(); V = require('../src/db'); });
test.after(() => S.kapat());

const ADMIN = { kullanici_adi: 'admin', sifre: 'TestSifre12345' };

test('oturumsuz API istekleri reddedilir', async () => {
  const i = istemci(S.taban);
  for (const yol of ['/api/ben', '/api/panel', '/api/kullanicilar', '/api/islem-gecmisi', '/api/yedekler']) {
    assert.equal((await i(yol)).durum, 401, yol);
  }
});

test('güvenlik başlıkları her yanıtta var', async () => {
  const r = await istemci(S.taban)('/');
  assert.equal(r.durum, 200);
  assert.match(r.basliklar.get('content-security-policy'), /script-src 'self'/);
  assert.match(r.basliklar.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal(r.basliklar.get('x-content-type-options'), 'nosniff');
  assert.equal(r.basliklar.get('x-frame-options'), 'DENY');
  assert.equal(r.basliklar.get('referrer-policy'), 'no-referrer');
});

test('klasör dışına çıkma (path traversal) engellenir', async () => {
  for (const yol of ['/..%2fserver.js', '/..%2f..%2fdata%2fumre-crm.db', '/%2e%2e/anahtar/veri.key']) {
    const r = await fetch(S.taban + yol);
    const metin = await r.text();
    assert.ok(!metin.includes('require(') && !metin.includes('SQLite format'), yol);
  }
});

test('hatalı giriş 401 döner ve kaydedilir; kullanıcı adının var olup olmadığı belli olmaz', async () => {
  const i = istemci(S.taban);
  const a = await i('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'admin', sifre: 'yanlis-sifre-1' } });
  const b = await i('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'olmayan', sifre: 'yanlis-sifre-1' } });
  assert.equal(a.durum, 401); assert.equal(b.durum, 401);
  assert.equal(a.veri.hata, b.veri.hata);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Hatalı giriş denemesi'"));
});

test('5 hatalı denemeden sonra giriş geçici olarak kilitlenir', async () => {
  const i = istemci(S.taban);
  const g = { kullanici_adi: 'kilit-deneme', sifre: 'yanlis-sifre-1' };
  for (let n = 0; n < 5; n++) assert.equal((await i('/api/giris', { yontem: 'POST', govde: g })).durum, 401);
  assert.equal((await i('/api/giris', { yontem: 'POST', govde: g })).durum, 429);
});

test('doğru giriş: çerez HttpOnly + SameSite=Strict, veritabanında yalnızca özet tutulur', async () => {
  const i = istemci(S.taban);
  const r = await i('/api/giris', { yontem: 'POST', govde: ADMIN });
  assert.equal(r.durum, 200);
  assert.match(r.setCookie, /HttpOnly/); assert.match(r.setCookie, /SameSite=Strict/);
  const token = r.setCookie.split(';')[0].split('=')[1];
  assert.equal(V.get('SELECT COUNT(*) AS n FROM oturumlar WHERE token_ozet = ?', token).n, 0, 'ham belirteç saklanmamalı');
  assert.equal((await i('/api/ben')).veri.kullanici.rol, 'yonetici');
  assert.equal((await i('/api/panel')).durum, 200);
});

test('başka siteden gelen yazma isteği ve JSON olmayan gövde reddedilir', async () => {
  const i = istemci(S.taban);
  await i('/api/giris', { yontem: 'POST', govde: ADMIN });
  const r = await i('/api/profil', { yontem: 'PUT', govde: { ad_soyad: 'Saldırgan' }, basliklar: { Origin: 'https://kotu-site.example' } });
  assert.equal(r.durum, 403);
  const f = await i('/api/profil', { yontem: 'PUT', ham: 'ad_soyad=x', basliklar: { 'Content-Type': 'application/x-www-form-urlencoded' } });
  assert.equal(f.durum, 415);
});

test('personel: yeni hesap geçici şifreyle açılır, şifre değişmeden çalışamaz, yönetim ekranlarına giremez', async () => {
  const y = istemci(S.taban);
  await y('/api/giris', { yontem: 'POST', govde: ADMIN });
  const olustur = await y('/api/kullanicilar', { yontem: 'POST', govde: { kullanici_adi: 'personel1', ad_soyad: 'Personel Bir', rol: 'personel' } });
  assert.equal(olustur.durum, 200);
  const gecici = olustur.veri.gecici_sifre;

  const p = istemci(S.taban);
  assert.equal((await p('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'personel1', sifre: gecici } })).durum, 200);
  const engel = await p('/api/panel');
  assert.equal(engel.durum, 403); assert.equal(engel.veri.kod, 'SIFRE_DEGISMELI');

  const zayif = await p('/api/sifre', { yontem: 'POST', govde: { mevcut: gecici, yeni: 'kisa', tekrar: 'kisa' } });
  assert.equal(zayif.durum, 400);
  const harfsiz = await p('/api/sifre', { yontem: 'POST', govde: { mevcut: gecici, yeni: '12345678901', tekrar: '12345678901' } });
  assert.equal(harfsiz.durum, 400);
  assert.equal((await p('/api/sifre', { yontem: 'POST', govde: { mevcut: gecici, yeni: 'PersonelSifre9', tekrar: 'PersonelSifre9' } })).durum, 200);

  assert.equal((await p('/api/panel')).durum, 200);
  for (const yol of ['/api/kullanicilar', '/api/islem-gecmisi', '/api/yedekler', '/api/ayarlar']) assert.equal((await p(yol)).durum, 403, yol);
  assert.equal((await p('/api/yedekler', { yontem: 'POST' })).durum, 403);
});

test('çıkış yapılınca oturum geçersiz olur', async () => {
  const i = istemci(S.taban);
  await i('/api/giris', { yontem: 'POST', govde: ADMIN });
  const eskiCerez = (await fetch(S.taban + '/api/giris', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: S.taban }, body: JSON.stringify(ADMIN) })).headers.get('set-cookie').split(';')[0];
  await fetch(S.taban + '/api/cikis', { method: 'POST', headers: { Cookie: eskiCerez, Origin: S.taban } });
  assert.equal((await fetch(S.taban + '/api/ben', { headers: { Cookie: eskiCerez } })).status, 401);
  assert.equal((await i('/api/ben')).durum, 200, 'diğer oturum etkilenmemeli');
});

test('pasif yapılan kullanıcının oturumu hemen kapanır', async () => {
  const y = istemci(S.taban);
  await y('/api/giris', { yontem: 'POST', govde: ADMIN });
  const { veri } = await y('/api/kullanicilar', { yontem: 'POST', govde: { kullanici_adi: 'personel2', ad_soyad: 'Personel İki', rol: 'personel' } });
  const p = istemci(S.taban);
  await p('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'personel2', sifre: veri.gecici_sifre } });
  assert.equal((await p('/api/ben')).durum, 200);
  await y(`/api/kullanicilar/${veri.id}`, { yontem: 'PUT', govde: { aktif: false } });
  assert.equal((await p('/api/ben')).durum, 401);
  assert.equal((await p('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'personel2', sifre: veri.gecici_sifre } })).durum, 401);
});

test('son aktif yönetici pasif yapılamaz veya personele düşürülemez; kendi hesabını değiştiremez', async () => {
  const y = istemci(S.taban);
  await y('/api/giris', { yontem: 'POST', govde: ADMIN });
  const ben = (await y('/api/ben')).veri.kullanici;
  assert.equal((await y(`/api/kullanicilar/${ben.id}`, { yontem: 'PUT', govde: { aktif: false } })).durum, 400);
  assert.equal((await y(`/api/kullanicilar/${ben.id}`, { yontem: 'PUT', govde: { rol: 'personel' } })).durum, 400);
});

test('hareketsiz kalan oturum süresi dolunca kapanır', async () => {
  const i = istemci(S.taban);
  await i('/api/giris', { yontem: 'POST', govde: ADMIN });
  V.run('UPDATE oturumlar SET son_erisim = son_erisim - ?', 3 * 3600_000);
  assert.equal((await i('/api/ben')).durum, 401);
});

test('işlem geçmişi kaydedilir ve değiştirilemez / silinemez', async () => {
  const n = V.get('SELECT COUNT(*) AS n FROM islem_gecmisi').n;
  assert.ok(n > 0);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Giriş yapıldı'"));
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Kullanıcı oluşturuldu'"));
  assert.throws(() => V.run("UPDATE islem_gecmisi SET islem = 'x'"), /değiştirilemez/);
  assert.throws(() => V.run('DELETE FROM islem_gecmisi'), /silinemez/);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM islem_gecmisi').n, n);
});

test('yönetici şifreli yedek alabilir; yedek dosyasında düz veri yoktur', async () => {
  const y = istemci(S.taban);
  await y('/api/giris', { yontem: 'POST', govde: ADMIN });
  const r = await y('/api/yedekler', { yontem: 'POST' });
  assert.equal(r.durum, 200);
  const fs = require('fs'); const path = require('path');
  const icerik = fs.readFileSync(path.join(process.env.YEDEK_KLASORU, r.veri.ad));
  assert.ok(!icerik.includes(Buffer.from('SQLite format')));
  assert.ok(!icerik.includes(Buffer.from('admin')));
  assert.equal((await y('/api/yedekler')).veri.yedekler.length, 1);
});
