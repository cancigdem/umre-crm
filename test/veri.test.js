require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const os = require('os');
const V = require('../src/db');
const Y = require('../src/yedek');
const { coz, ozet, sifrele } = require('../src/sifreleme');
const { demoVerileriYukle } = require('../src/demo');

test.before(() => assert.equal(demoVerileriYukle(), true));

const sutunlar = (t) => V.all(`PRAGMA table_info(${t})`).map((s) => s.name);

test('şemada oda numarası ve kapı (gate) alanı YOKTUR', () => {
  const tum = V.all("SELECT name FROM sqlite_master WHERE type = 'table'").flatMap((t) => sutunlar(t.name).map((s) => `${t.name}.${s}`));
  for (const s of tum) {
    assert.doesNotMatch(s, /oda_no|oda_numara|mekke_no|medine_no|room/i, s);
    assert.doesNotMatch(s, /\.(kapi|gate|kapi_no|gate_no)$/i, s);
  }
});

test('demo verileri sahtedir: pasaportlar DM ile başlar, e-postalar ornek.example, telefonlar 0500 000', () => {
  const y = V.all('SELECT * FROM yolcular');
  assert.ok(y.length >= 30);
  for (const r of y) {
    assert.equal(r.demo, 1);
    assert.match(coz(r.pasaport_no_sifreli, 'yolcular.pasaport_no'), /^DM\d{7}$/);
    if (r.eposta) assert.match(r.eposta, /@ornek\.example$/);
    if (r.telefon) assert.match(r.telefon, /^0500 000 /);
  }
  assert.equal(demoVerileriYukle(), false, 'ikinci kez yüklenmemeli');
});

test('pasaport no veritabanında düz metin olarak durmaz', () => {
  const ham = fs.readFileSync(V.DB_YOLU);
  V.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  const tum = Buffer.concat([ham, fs.readFileSync(V.DB_YOLU)]);
  const ornek = coz(V.get('SELECT pasaport_no_sifreli FROM yolcular LIMIT 1').pasaport_no_sifreli, 'yolcular.pasaport_no');
  assert.ok(!tum.includes(Buffer.from(ornek)));
});

test('aynı pasaport ikinci kez kaydedilemez (mükerrer kayıt engeli)', () => {
  const p = coz(V.get('SELECT pasaport_no_sifreli FROM yolcular LIMIT 1').pasaport_no_sifreli, 'yolcular.pasaport_no');
  assert.throws(() => V.ekle('yolcular', { kayit_no: 'YLC-99-9999', ad: 'Test', soyad: 'Mükerrer', pasaport_no_sifreli: sifrele(p, 'yolcular.pasaport_no'), pasaport_ozet: ozet(p, 'yolcular.pasaport_no'), olusturma: 'x' }), /UNIQUE/);
});

test('bir yolcu aynı tura iki kez kaydedilemez; geçmiş turlar ayrı kayıt olarak durur', () => {
  const k = V.get('SELECT yolcu_id, tur_id FROM tur_kayitlari LIMIT 1');
  assert.throws(() => V.ekle('tur_kayitlari', { yolcu_id: k.yolcu_id, tur_id: k.tur_id, oda_tipi: 2, fiyat: 1, kayit_tarihi: 'x' }), /UNIQUE/);
  const cokTurlu = V.get('SELECT yolcu_id, COUNT(*) AS n FROM tur_kayitlari GROUP BY yolcu_id HAVING n > 1 LIMIT 1');
  assert.ok(cokTurlu, 'demo verisinde birden çok tura katılmış yolcu olmalı');
});

test('odalama: kapasite aşılamaz, aynı konaklamada iki odaya yerleşilemez, başka turun yolcusu eklenemez', () => {
  const kon = V.get("SELECT k.id, k.tur_id FROM konaklamalar k JOIN turlar t ON t.id = k.tur_id WHERE t.kod = 'TR-DEMO-02' AND k.sehir = 'medine'");
  const kayitlar = V.all("SELECT id, oda_tipi FROM tur_kayitlari WHERE tur_id = ? AND oda_tipi = 2", kon.tur_id);
  assert.ok(kayitlar.length >= 3);
  const oda = V.ekle('oda_gruplari', { konaklama_id: kon.id, tip: 2 });
  const yerlestir = (odaId, kayitId, konId = kon.id) => V.ekle('oda_yerlesimleri', { oda_grubu_id: odaId, konaklama_id: konId, tur_kayit_id: kayitId });
  yerlestir(oda, kayitlar[0].id);
  yerlestir(oda, kayitlar[1].id);
  assert.throws(() => yerlestir(oda, kayitlar[2].id), /kapasitesi dolu/);

  const oda2 = V.ekle('oda_gruplari', { konaklama_id: kon.id, tip: 2 });
  assert.throws(() => yerlestir(oda2, kayitlar[0].id), /UNIQUE/, 'aynı konaklamada ikinci oda');

  const baskaTur = V.get('SELECT id FROM tur_kayitlari WHERE tur_id != ? LIMIT 1', kon.tur_id);
  assert.throws(() => yerlestir(oda2, baskaTur.id), /tura kayıtlı değil/);

  const mekke = V.get("SELECT id FROM konaklamalar WHERE tur_id = ? AND sehir = 'mekke'", kon.tur_id);
  assert.throws(() => yerlestir(oda2, kayitlar[2].id, mekke.id), /konaklamaya ait değil/);

  const dort = V.ekle('oda_gruplari', { konaklama_id: kon.id, tip: 4 });
  yerlestir(dort, kayitlar[2].id); yerlestir(dort, V.all('SELECT id FROM tur_kayitlari WHERE tur_id = ? AND oda_tipi = 4', kon.tur_id)[0].id);
  V.ekle('oda_yerlesimleri', { oda_grubu_id: dort, konaklama_id: kon.id, tur_kayit_id: V.all('SELECT id FROM tur_kayitlari WHERE tur_id = ? AND oda_tipi = 4', kon.tur_id)[1].id });
  assert.throws(() => V.run('UPDATE oda_gruplari SET tip = 2 WHERE id = ?', dort), /kapasiteden fazla/);
});

test('Mekke ve Medine odalaması birbirinden bağımsızdır', () => {
  const t = V.get("SELECT id FROM turlar WHERE kod = 'TR-DEMO-01'");
  const say = (sehir) => V.get('SELECT COUNT(*) AS n FROM oda_yerlesimleri o JOIN konaklamalar k ON k.id = o.konaklama_id WHERE k.tur_id = ? AND k.sehir = ?', t.id, sehir).n;
  assert.ok(say('mekke') > 0); assert.ok(say('medine') > 0);
});

test('uçuş: gidiş ve dönüş ayrı; başka turun yolcusu uçuşa eklenemez', () => {
  const t = V.get("SELECT id FROM turlar WHERE kod = 'TR-DEMO-02'");
  const yonler = V.all('SELECT yon FROM ucuslar WHERE tur_id = ? ORDER BY yon', t.id).map((r) => r.yon);
  assert.deepEqual(yonler, ['donus', 'gidis']);
  const ucus = V.get("SELECT id FROM ucuslar WHERE tur_id = ? AND yon = 'gidis'", t.id);
  const baska = V.get('SELECT id FROM tur_kayitlari WHERE tur_id != ? LIMIT 1', t.id);
  assert.throws(() => V.ekle('ucus_yolculari', { ucus_id: ucus.id, tur_kayit_id: baska.id }), /tura kayıtlı değil/);
});

test('tahsilat silinemez, tutarı değiştirilemez; yalnızca nedenle iptal edilir', () => {
  const h = V.get("SELECT * FROM tahsilatlar WHERE durum = 'gecerli' LIMIT 1");
  assert.throws(() => V.run('DELETE FROM tahsilatlar WHERE id = ?', h.id), /silinemez/);
  assert.throws(() => V.run('UPDATE tahsilatlar SET tutar = 1 WHERE id = ?', h.id), /yalnızca iptal/);
  assert.throws(() => V.run("UPDATE tahsilatlar SET durum = 'iptal' WHERE id = ?", h.id), /yalnızca iptal/, 'nedensiz iptal olmaz');
  V.run("UPDATE tahsilatlar SET durum = 'iptal', iptal_nedeni = 'Test', iptal_eden = 'test', iptal_zamani = 'x' WHERE id = ?", h.id);
  assert.throws(() => V.run("UPDATE tahsilatlar SET durum = 'gecerli' WHERE id = ?", h.id), /yalnızca iptal/, 'iptal geri alınamaz');
});

test('tahsilatı olan tur kaydı silinemez', () => {
  const k = V.get('SELECT tur_kayit_id AS id FROM tahsilatlar LIMIT 1');
  assert.throws(() => V.run('DELETE FROM tur_kayitlari WHERE id = ?', k.id), /FOREIGN KEY/);
});

test('Albaraka kayıtlarının veri kaynağı yalnızca "manuel" olabilir (banka bağlantısı yok)', () => {
  const a = V.get('SELECT * FROM albaraka_basvurulari LIMIT 1');
  assert.equal(a.veri_kaynagi, 'manuel');
  assert.throws(() => V.run("UPDATE albaraka_basvurulari SET veri_kaynagi = 'banka_api' WHERE id = ?", a.id), /CHECK/);
});

test('mesaj şablonlarında dönüşten 7 gün sonra mesajı yoktur; Google daveti puandan bağımsızdır', () => {
  const s = V.all('SELECT kod, metin FROM mesaj_sablonlari');
  assert.deepEqual(s.map((r) => r.kod).sort(), ['donus_anket', 'donus_tesekkur', 'evrak_hatirlatma', 'hareket_hatirlatma']);
  assert.ok(!s.some((r) => /7\.? ?gün/i.test(r.metin)));
  assert.match(s.find((r) => r.kod === 'donus_anket').metin, /olumlu ya da olumsuz/);
});

test('yedek: şifreli alınır, geri açılır ve içerik aynıdır', () => {
  const y = Y.yedekAl('test');
  const hedef = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'umrecrm-geri-')), 'geri.db');
  const bilgi = Y.yedegiAc(path.join(Y.klasor(), y.ad), hedef);
  assert.equal(bilgi.yolcu, V.get('SELECT COUNT(*) AS n FROM yolcular').n);
  const ham = fs.readFileSync(path.join(Y.klasor(), y.ad));
  assert.ok(!ham.includes(Buffer.from('SQLite format')));
  fs.rmSync(path.dirname(hedef), { recursive: true, force: true });
});

test('yedek temizliği yalnızca eski OTOMATİK yedekleri siler', () => {
  const k = Y.klasor();
  for (let i = 1; i <= 9; i++) fs.writeFileSync(path.join(k, `umrecrm-2020-01-0${i}-000000-otomatik.ucrmyedek`), 'x');
  fs.writeFileSync(path.join(k, 'umrecrm-2020-01-01-000000-elle.ucrmyedek'), 'x');
  fs.writeFileSync(path.join(k, 'baska-dosya.txt'), 'x');
  assert.equal(Y.temizle(), 2);
  assert.ok(fs.existsSync(path.join(k, 'umrecrm-2020-01-01-000000-elle.ucrmyedek')));
  assert.ok(fs.existsSync(path.join(k, 'baska-dosya.txt')));
});
