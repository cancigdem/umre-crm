// ============================================================
//  VERİTABANI BAĞLANTISI VE ORTAK İŞLEMLER
//  Node.js'in kendi SQLite'ı kullanılır (ek kurulum yok).
// ============================================================
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { semayiKur } = require('./sema');
const { simdi } = require('./yardimci');

const VERI_KLASORU = path.resolve(process.env.VERI_KLASORU || path.join(__dirname, '..', 'data'));
fs.mkdirSync(VERI_KLASORU, { recursive: true, mode: 0o700 });
const DB_YOLU = path.join(VERI_KLASORU, 'umre-crm.db');

const db = new DatabaseSync(DB_YOLU);
try { fs.chmodSync(DB_YOLU, 0o600); } catch {}
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
semayiKur(db);

// ---------- Kısa yardımcılar ----------
const temiz = (v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
const all = (sql, ...p) => db.prepare(sql).all(...p.map(temiz));
const get = (sql, ...p) => db.prepare(sql).get(...p.map(temiz));
const run = (sql, ...p) => db.prepare(sql).run(...p.map(temiz));

const AD_DESENI = /^[a-z_]+$/;
function ekle(tablo, nesne) {
  const k = Object.keys(nesne);
  if (!AD_DESENI.test(tablo) || !k.every((x) => AD_DESENI.test(x))) throw new Error('Geçersiz tablo/alan adı');
  const r = run(`INSERT INTO ${tablo} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`, ...k.map((x) => nesne[x]));
  return Number(r.lastInsertRowid);
}
function guncelle(tablo, id, nesne) {
  const k = Object.keys(nesne);
  if (!k.length) return;
  if (!AD_DESENI.test(tablo) || !k.every((x) => AD_DESENI.test(x))) throw new Error('Geçersiz tablo/alan adı');
  run(`UPDATE ${tablo} SET ${k.map((x) => `${x} = ?`).join(', ')} WHERE id = ?`, ...k.map((x) => nesne[x]), id);
}
/** Birden çok yazma işlemini tek bütün olarak yapar: biri hata verirse hiçbiri kalmaz */
function islem(fn) {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
}

// ---------- Ayarlar ----------
const VARSAYILAN_AYARLAR = {
  acente_adi: 'Örnek Turizm (Demo)',
  google_yorum_adresi: '',
  kvkk_saklama_ay: '24',
};
for (const [k, v] of Object.entries(VARSAYILAN_AYARLAR)) run('INSERT OR IGNORE INTO ayarlar (anahtar, deger) VALUES (?, ?)', k, v);
const ayarlar = () => Object.fromEntries(all('SELECT anahtar, deger FROM ayarlar').map((r) => [r.anahtar, r.deger]));
const ayarYaz = (anahtar, deger) =>
  run('INSERT INTO ayarlar (anahtar, deger) VALUES (?, ?) ON CONFLICT(anahtar) DO UPDATE SET deger = excluded.deger', anahtar, String(deger ?? ''));

// ---------- Sabit tanımlar ----------
const EVRAK_TURLERI = [
  ['pasaport', 'Pasaport (dönüşten sonra en az 6 ay geçerli)', 1, 1],
  ['fotograf', 'Biyometrik fotoğraf', 1, 2],
  ['kimlik', 'Kimlik kartı fotokopisi', 1, 3],
  ['sozlesme', 'İmzalı tur sözleşmesi', 1, 4],
  ['asi', 'Menenjit aşı kartı', 1, 5],
];
for (const [kod, ad, zorunlu, sira] of EVRAK_TURLERI) run('INSERT OR IGNORE INTO evrak_turleri (kod, ad, zorunlu, sira) VALUES (?, ?, ?, ?)', kod, ad, zorunlu, sira);

// Mesaj şablonları. {ad}, {tur}, {tarih}, {acente}, {anket}, {google} yer tutucularıdır.
// Dönüşten sonra yalnızca 1. gün (teşekkür) ve 3. gün (anket + yorum daveti) mesajı vardır.
// Google yorum daveti puandan bağımsız olarak herkese aynı metinle gönderilir (tarafsız davet).
const SABLONLAR = [
  ['evrak_hatirlatma', 'Eksik evrak hatırlatması',
    'Sayın {ad}, {tur} için eksik belgeleriniz: {eksikler}. Son teslim tarihi {tarih}. Belgelerinizi ofisimize iletebilirsiniz. — {acente}'],
  ['hareket_hatirlatma', 'Hareket (yola çıkış) hatırlatması',
    'Sayın {ad}, {tur} kafilemiz {tarih} tarihinde yola çıkıyor. Buluşma: {bulusma}. Pasaportunuzu, aşı kartınızı ve ilaçlarınızı yanınıza almayı unutmayınız. — {acente}'],
  ['donus_tesekkur', 'Dönüş sonrası teşekkür (1. gün)',
    'Sayın {ad}, umre yolculuğunda bizi tercih ettiğiniz için teşekkür ederiz. Allah ibadetlerinizi kabul etsin. — {acente}'],
  ['donus_anket', 'Memnuniyet anketi ve yorum daveti (3. gün)',
    'Sayın {ad}, hizmetimizi geliştirmek için kısa anketimizi doldurmanızı rica ederiz: {anket}\nDilerseniz deneyiminizi — olumlu ya da olumsuz — Google üzerinden de paylaşabilirsiniz: {google} — {acente}'],
];
for (const [kod, ad, metin] of SABLONLAR) run('INSERT OR IGNORE INTO mesaj_sablonlari (kod, ad, metin) VALUES (?, ?, ?)', kod, ad, metin);

// ---------- Numara üreticiler ----------
function siradakiNo(tablo, alan, onEk) {
  const yil = String(new Date().getFullYear()).slice(2);
  const bas = `${onEk}-${yil}-`;
  const r = get(`SELECT MAX(CAST(substr(${alan}, ${bas.length + 1}) AS INTEGER)) AS n FROM ${tablo} WHERE ${alan} LIKE ?`, `${bas}%`);
  return `${bas}${String((r.n || 0) + 1).padStart(4, '0')}`;
}
const yeniYolcuNo = () => siradakiNo('yolcular', 'kayit_no', 'YLC');
const yeniMakbuzNo = () => siradakiNo('tahsilatlar', 'makbuz_no', 'TAH');
const rastgeleKod = (n = 8) => crypto.randomBytes(n).toString('base64url').replace(/[-_]/g, 'X').slice(0, n).toUpperCase();

// ---------- İşlem geçmişi ----------
function islemKaydet({ kullanici, islem: ad, varlik = null, varlikId = null, yolcuId = null, ozet = null, ip = null }) {
  ekle('islem_gecmisi', {
    zaman: simdi(),
    kullanici_id: kullanici?.id ?? null,
    kullanici_adi: kullanici?.kullanici_adi || 'sistem',
    islem: ad, varlik, varlik_id: varlikId, yolcu_id: yolcuId, ozet, ip,
  });
}

module.exports = {
  db, all, get, run, ekle, guncelle, islem, VERI_KLASORU, DB_YOLU,
  ayarlar, ayarYaz, yeniYolcuNo, yeniMakbuzNo, rastgeleKod, islemKaydet,
};
