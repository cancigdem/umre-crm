// MRZ çözümleyici testleri (tarayıcı modülü Node'da doğrudan çalıştırılır)
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { pathToFileURL } = require('url');

let M;
test.before(async () => { M = await import(pathToFileURL(path.join(__dirname, '../public/js/mrz.js')).href); });

// ICAO 9303 belgesindeki resmi örnek
const ICAO = ['P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<', 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'];
const BUGUN = new Date('2026-11-16T12:00:00Z');

/** Test için kontrol haneleri doğru, sahte bir Türk pasaportu MRZ'si üretir */
function uret({ soyad, ad, no, dogum, cins, bitis }) {
  const k = (s) => String(M.kontrolHanesi(s));
  const s1 = `P<TUR${soyad}<<${ad.replace(/ /g, '<')}`.padEnd(44, '<');
  const no9 = no.padEnd(9, '<');
  const kisisel = '<'.repeat(14);
  const govde = no9 + k(no9) + 'TUR' + dogum + k(dogum) + cins + bitis + k(bitis) + kisisel + '<';
  const bilesik = no9 + k(no9) + dogum + k(dogum) + bitis + k(bitis) + kisisel + '<';
  return [s1, govde + k(bilesik)];
}

test('kontrol hanesi ICAO örneklerini doğru hesaplar', () => {
  assert.equal(M.kontrolHanesi('L898902C3'), 6);
  assert.equal(M.kontrolHanesi('740812'), 2);
  assert.equal(M.kontrolHanesi('120415'), 9);
  assert.equal(M.kontrolHanesi('AB2134<<<'), 5);
});

test('ICAO örnek pasaportu eksiksiz çözülür', () => {
  const r = M.mrzCoz(...ICAO, { bugun: BUGUN });
  assert.equal(r.gecerli, true);
  assert.deepEqual(r.alanlar, { soyad: 'Eriksson', ad: 'Anna Maria', pasaport_no: 'L898902C3', pasaport_ulke: 'UTO', uyruk: 'UTO', dogum_tarihi: '1974-08-12', pasaport_bitis: '2012-04-15', cinsiyet: 'K' });
  assert.ok(r.uyarilar.some((u) => /süresi dolmuş/.test(u)));
});

test('Türk pasaportu: ad, soyad, cinsiyet, tarihler ve uyruk forma uygun biçimde gelir', () => {
  const [a, b] = uret({ soyad: 'YILDIRIM', ad: 'AYSE NUR', no: 'U12345678', dogum: '580304', cins: 'F', bitis: '310115' });
  const r = M.mrzCoz(a, b, { bugun: BUGUN });
  assert.equal(r.gecerli, true, JSON.stringify(r));
  assert.equal(r.alanlar.soyad, 'Yildirim');
  assert.equal(r.alanlar.ad, 'Ayse Nur');
  assert.equal(r.alanlar.pasaport_no, 'U12345678');
  assert.equal(r.alanlar.dogum_tarihi, '1958-03-04');
  assert.equal(r.alanlar.pasaport_bitis, '2031-01-15');
  assert.equal(r.alanlar.cinsiyet, 'K');
  assert.equal(r.alanlar.uyruk, 'TUR');
  assert.deepEqual(r.uyarilar, []);
});

test('2000 sonrası doğumlu ve yüzyıl dönümü doğru hesaplanır', () => {
  const [a, b] = uret({ soyad: 'KAYA', ad: 'ALI', no: 'U00000001', dogum: '050607', cins: 'M', bitis: '280101' });
  const r = M.mrzCoz(a, b, { bugun: BUGUN });
  assert.equal(r.alanlar.dogum_tarihi, '2005-06-07');
  assert.equal(r.alanlar.cinsiyet, 'E');
});

test('yazı tanıma hataları düzeltilir: tarihteki O→0, ad içindeki 0→O, boşluk ve « işaretleri', () => {
  const [a, b] = uret({ soyad: 'OZTURK', ad: 'OMER', no: 'U98765432', dogum: '601010', cins: 'M', bitis: '300505' });
  const bozukA = a.replace('OZTURK', '0ZTURK').replace(/<<<</, '« <<').toLowerCase();
  const bozukB = b.slice(0, 13) + 'b0lOlO'.toUpperCase() + b.slice(19);
  const r = M.mrzCoz(bozukA, bozukB, { bugun: BUGUN });
  assert.equal(r.alanlar.soyad, 'Ozturk');
  // "B" rakama 8 olarak çevrilir → 1980 olur; kontrol hanesi tutmadığı için personele işaretlenir, sessizce kabul edilmez
  assert.equal(r.alanlar.dogum_tarihi, '1980-10-10');
  assert.equal(r.kontroller.dogum, false);
  assert.equal(r.gecerli, false);
  const r2 = M.mrzCoz(a.replace('OZTURK', '0ZTURK'), b.slice(0, 13) + '6O1O1O' + b.slice(19), { bugun: BUGUN });
  assert.ok(r2.duzeltmeler.length > 0);
  assert.equal(r2.alanlar.dogum_tarihi, '1960-10-10');
  assert.equal(r2.gecerli, true);
});

test('pasaport numarasında hata TAHMİNLE düzeltilmez; kontrol hanesi tutmazsa işaretlenir', () => {
  const [a, b] = uret({ soyad: 'CELIK', ad: 'IBRAHIM', no: 'U10203040', dogum: '700101', cins: 'M', bitis: '320202' });
  const r = M.mrzCoz(a, 'U1O203040' + b.slice(9), { bugun: BUGUN });
  assert.equal(r.alanlar.pasaport_no, 'U1O203040', 'okunan değer olduğu gibi gösterilir');
  assert.equal(r.kontroller.belge_no, false);
  assert.equal(r.gecerli, false);
  // Şans eseri kontrol hanesini tutturacak tek karakter değişikliği de yapılmaz
  const s2 = 'DM1000X00' + uret({ soyad: 'K', ad: 'F', no: 'DM1000000', dogum: '670725', cins: 'F', bitis: '300101' })[1].slice(9);
  assert.equal(M.mrzCoz(a, s2, { bugun: BUGUN }).alanlar.pasaport_no, 'DM1000X00');
});

test('tarihteki harf→rakam dönüşümü (kesin kural) uygulanır ve kullanıcıya gösterilir', () => {
  const [a, b] = uret({ soyad: 'CELIK', ad: 'IBRAHIM', no: 'U10203040', dogum: '700101', cins: 'M', bitis: '320202' });
  const r = M.mrzCoz(a, b.slice(0, 13) + '7OO1O1' + b.slice(19), { bugun: BUGUN });
  assert.equal(r.alanlar.dogum_tarihi, '1970-01-01');
  assert.equal(r.gecerli, true);
  assert.ok(r.duzeltmeler.some((d) => /Doğum tarihi/.test(d)));
});

test('düzeltilemeyen hata kontrol hanesiyle yakalanır; geçersiz sayılır', () => {
  const [a, b] = uret({ soyad: 'SAHIN', ad: 'HATICE', no: 'U55555555', dogum: '650303', cins: 'F', bitis: '290909' });
  const bozuk = b.slice(0, 13) + '650304' + b.slice(19);  // doğum günü yanlış okunmuş
  const r = M.mrzCoz(a, bozuk, { bugun: BUGUN });
  assert.equal(r.kontroller.dogum, false);
  assert.equal(r.alanlar.dogum_tarihi, '1965-03-04', 'tarih rakamları tahminle değiştirilmez');
  assert.equal(r.gecerli, false);
  assert.ok(r.uyarilar.some((u) => /kontrol haneleri tutmadı/.test(u)));
});

test('sondaki dolgu "<" yerine K veya C okunsa da ad doğru alınır; ad içindeki K korunur', () => {
  const [a, b] = uret({ soyad: 'KOC', ad: 'KEMAL', no: 'U11112222', dogum: '550505', cins: 'M', bitis: '300303' });
  const bozuk = a.replace(/<{10}$/, 'KKCK<KK<KK');
  const r = M.mrzCoz(bozuk, b, { bugun: BUGUN });
  assert.equal(r.alanlar.soyad, 'Koc');
  assert.equal(r.alanlar.ad, 'Kemal');
});

test('6 aydan az geçerlilik uyarısı verilir; eksik uzunluk bildirilir', () => {
  const [a, b] = uret({ soyad: 'AKSU', ad: 'SEVGI', no: 'U22223333', dogum: '700707', cins: 'F', bitis: '270101' });
  const r = M.mrzCoz(a, b, { bugun: BUGUN });
  assert.ok(r.uyarilar.some((u) => /6 aydan az/.test(u)));
  const k = M.mrzCoz(a, b.slice(0, 40), { bugun: BUGUN });
  assert.ok(k.uyarilar.some((u) => /40 karakter/.test(u)));
});

test('serbest yazı tanıma metninden MRZ satır çifti bulunur', () => {
  const metin = `TURKIYE CUMHURIYETI\nPASAPORT  PASSPORT\nsome noise 123\n${ICAO[0].replace(/<</g, '< <')}\n${ICAO[1]}\n`;
  const [s1, s2] = M.mrzSatirlariniBul(metin);
  assert.equal(s1, ICAO[0]); assert.equal(s2, ICAO[1]);
  assert.equal(M.mrzSatirlariniBul('kısa\nmetin'), null);
});

test('ad satırının dolgusu K/C/L olarak okunsa da ad temiz alınır', () => {
  const r = M.mrzCoz('P<TURKURT<<FATMA<K<<<<<K<<<<K<CLLKLLCLCLLLLC', ICAO[1], { bugun: BUGUN });
  assert.equal(r.alanlar.soyad, 'Kurt');
  assert.equal(r.alanlar.ad, 'Fatma');
  const iki = M.mrzCoz('P<TURKAYA<<AYSE<NUR<<<<<<<<<<<<<<<<<<<<<<<<<', ICAO[1], { bugun: BUGUN });
  assert.equal(iki.alanlar.ad, 'Ayse Nur');
});

test('birden çok bozuk okuma alan alan birleştirilerek doğru sonuca ulaşılır', () => {
  const [a, b] = uret({ soyad: 'KURT', ad: 'FATMA', no: 'DM1000000', dogum: '670725', cins: 'F', bitis: '300101' });
  // 1. okuma: doğum tarihi bozuk (araya rakam girmiş), ad satırı dolgusu bozuk
  const o1 = M.mrzCoz('P<TURKURT<<FATMA<K<<<<<K<<<<K<CLLKLLCLCLLLLC', b.slice(0, 13) + '6670725<F' + b.slice(22), { bugun: BUGUN });
  // 2. okuma: pasaport no bozuk; doğum ve bitiş doğru (1. okumada kayma yüzünden bitiş de bozuk)
  const o2 = M.mrzCoz(a, 'DM1000X00' + b.slice(9), { bugun: BUGUN });
  assert.equal(o1.gecerli, false); assert.equal(o2.gecerli, false);
  const r = M.mrzBirlestir([o1, o2], { bugun: BUGUN });
  assert.equal(o2.kontroller.belge_no, false, 'bozuk numara tahminle düzeltilmemeli');
  assert.equal(r.gecerli, true, JSON.stringify(r));
  assert.deepEqual([r.alanlar.ad, r.alanlar.soyad, r.alanlar.pasaport_no, r.alanlar.dogum_tarihi, r.alanlar.pasaport_bitis, r.alanlar.cinsiyet], ['Fatma', 'Kurt', 'DM1000000', '1967-07-25', '2030-01-01', 'K']);
});

test('birleştirmede şans eseri kontrol hanesini tutan tek okuma, çoğunluğu yenemez', () => {
  const [a, b] = uret({ soyad: 'KAYA', ad: 'ALI', no: 'U12345678', dogum: '600101', cins: 'M', bitis: '300101' });
  const dogru = M.mrzCoz(a, b, { bugun: BUGUN });
  // Kontrol hanesini tutturan ama yanlış bir numara (iki karakter farklı) üret
  let yanlis = null;
  for (const c of 'ABCDEFGHJKLMNPRSTVWXY') { const n = 'U1234' + c + '6' + '7' + '8'; if (M.kontrolHanesi(n) === M.kontrolHanesi('U12345678') && n !== 'U12345678') { yanlis = n; break; } }
  assert.ok(yanlis);
  const sans = M.mrzCoz(a, yanlis + b.slice(9), { bugun: BUGUN });
  assert.equal(sans.kontroller.belge_no, true);
  const r = M.mrzBirlestir([sans, dogru, dogru], { bugun: BUGUN });
  assert.equal(r.alanlar.pasaport_no, 'U12345678');
});

test('tanınmayan uyruk / ülke kodu forma aktarılmaz, uyarı verilir', () => {
  const [a, b] = uret({ soyad: 'KURT', ad: 'FATMA', no: 'U12345678', dogum: '600101', cins: 'F', bitis: '300101' });
  const kayik = b.slice(0, 10) + 'B' + b.slice(10, 43);   // ikinci satır bir karakter kaymış
  const r = M.mrzCoz(a, kayik, { bugun: BUGUN });
  assert.equal(r.alanlar.uyruk, null);
  assert.ok(r.uyarilar.some((u) => /kaymış/.test(u)));
  assert.equal(r.gecerli, false);
  assert.equal(M.mrzCoz(...ICAO, { bugun: BUGUN }).alanlar.uyruk, 'UTO', 'ICAO örnek ülkesi geçerli sayılır');
  assert.ok(M.ulkeGecerli('TUR') && M.ulkeGecerli('DEU') && !M.ulkeGecerli('BTU'));
});
