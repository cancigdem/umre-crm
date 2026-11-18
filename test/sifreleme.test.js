require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../src/sifreleme');

test('alan şifreleme: çözülür, her seferinde farklı şifreli metin üretir', () => {
  const a = S.sifrele('U12345678', 'yolcular.pasaport_no');
  const b = S.sifrele('U12345678', 'yolcular.pasaport_no');
  assert.notEqual(a, b);
  assert.ok(!a.includes('U12345678'));
  assert.equal(S.coz(a, 'yolcular.pasaport_no'), 'U12345678');
});

test('alan şifreleme: başka sütuna kopyalanan değer çözülmez', () => {
  const a = S.sifrele('U12345678', 'yolcular.pasaport_no');
  assert.throws(() => S.coz(a, 'vize_nusuk.vize_no'));
});

test('alan şifreleme: değiştirilmiş şifreli metin reddedilir', () => {
  const a = S.sifrele('U12345678', 'x');
  const [s, v] = a.split(':');
  const b = Buffer.from(v, 'base64url'); b[b.length - 1] ^= 1;
  assert.throws(() => S.coz(`${s}:${b.toString('base64url')}`, 'x'));
});

test('arama özeti: aynı girdi aynı özet, farklı bağlam farklı özet, düz metin içermez', () => {
  assert.equal(S.ozet('U1', 'a'), S.ozet('U1', 'a'));
  assert.notEqual(S.ozet('U1', 'a'), S.ozet('U1', 'b'));
  assert.notEqual(S.ozet('U1', 'a'), S.ozet('U2', 'a'));
  assert.match(S.ozet('U1', 'a'), /^[a-f0-9]{64}$/);
});

test('boş değerler şifrelenmez', () => {
  assert.equal(S.sifrele('', 'x'), null);
  assert.equal(S.sifrele(null, 'x'), null);
  assert.equal(S.ozet(undefined, 'x'), null);
});

test('dosya şifreleme: geri açılır, bozulursa ve başka dosyada reddedilir', () => {
  const ham = Buffer.from('SQLite format 3\u0000 deneme verisi');
  const enc = S.dosyaSifrele(ham);
  assert.deepEqual(S.dosyaCoz(enc), ham);
  enc[enc.length - 3] ^= 0xff;
  assert.throws(() => S.dosyaCoz(enc), /açılamadı/);
  assert.throws(() => S.dosyaCoz(Buffer.from('rastgele dosya içeriği ............................')), /yedeği değil/);
});
