// ============================================================
//  ALAN ŞİFRELEME
//  Pasaport no gibi hassas alanlar veritabanına AES-256-GCM ile şifreli yazılır.
//  Ana anahtar veritabanında DEĞİL, ortam değişkeninde (VERI_ANAHTARI) veya
//  geliştirmede proje içindeki anahtar/veri.key dosyasında durur (data/ klasörü dışında,
//  böylece veritabanı yedeği tek başına ele geçse bile açılamaz).
//
//  Ana anahtardan HKDF ile üç ayrı anahtar türetilir:
//   - alan  : alan şifreleme (AES-256-GCM)
//   - ozet  : arama/mükerrer kontrol özeti (HMAC-SHA256, "kör dizin")
//   - yedek : yedek dosyası şifreleme
// ============================================================
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ANAHTAR_DOSYASI = path.join(__dirname, '..', 'anahtar', 'veri.key');
const SURUM = 'v1';

function anaAnahtariYukle() {
  const ortam = (process.env.VERI_ANAHTARI || '').trim();
  if (ortam) {
    const b = Buffer.from(ortam, 'base64');
    if (b.length !== 32) throw new Error('VERI_ANAHTARI 32 baytlık base64 olmalı. Üretmek için: npm run anahtar-uret');
    return b;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Canlı ortamda VERI_ANAHTARI zorunludur. Üretmek için: npm run anahtar-uret');
  }
  if (fs.existsSync(ANAHTAR_DOSYASI)) {
    const b = Buffer.from(fs.readFileSync(ANAHTAR_DOSYASI, 'utf8').trim(), 'base64');
    if (b.length !== 32) throw new Error(`${ANAHTAR_DOSYASI} bozuk`);
    return b;
  }
  const yeni = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(ANAHTAR_DOSYASI), { recursive: true, mode: 0o700 });
  fs.writeFileSync(ANAHTAR_DOSYASI, yeni.toString('base64') + '\n', { mode: 0o600, flag: 'wx' });
  console.log(`\n  Geliştirme için yeni veri anahtarı oluşturuldu: anahtar/veri.key\n  Bu dosya kaybolursa şifreli alanlar ve yedekler açılamaz.\n`);
  return yeni;
}

let anahtarlar = null;
function anahtar(tur) {
  if (!anahtarlar) {
    const ana = anaAnahtariYukle();
    const tur = (bilgi) => Buffer.from(crypto.hkdfSync('sha256', ana, Buffer.alloc(0), `umre-crm:${bilgi}`, 32));
    anahtarlar = { alan: tur('alan'), ozet: tur('ozet'), yedek: tur('yedek') };
  }
  return anahtarlar[tur];
}

/**
 * Bir alanı şifreler. `baglam` (ör. "yolcular.pasaport_no") ek doğrulama verisi olarak kullanılır:
 * şifreli değer başka bir sütuna kopyalanırsa çözülemez.
 */
function sifrele(deger, baglam) {
  if (deger === null || deger === undefined || deger === '') return null;
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', anahtar('alan'), iv);
  c.setAAD(Buffer.from(baglam));
  const sifreli = Buffer.concat([c.update(String(deger), 'utf8'), c.final()]);
  return `${SURUM}:${Buffer.concat([iv, c.getAuthTag(), sifreli]).toString('base64url')}`;
}

function coz(deger, baglam) {
  if (!deger) return null;
  const [surum, veri] = String(deger).split(':');
  if (surum !== SURUM || !veri) throw new Error('Tanınmayan şifreli veri biçimi');
  const b = Buffer.from(veri, 'base64url');
  const d = crypto.createDecipheriv('aes-256-gcm', anahtar('alan'), b.subarray(0, 12));
  d.setAAD(Buffer.from(baglam));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

/** Şifreyi çözmeden eşleştirme yapmak için anahtarlı özet (aynı girdi → aynı özet) */
function ozet(deger, baglam) {
  if (deger === null || deger === undefined || deger === '') return null;
  return crypto.createHmac('sha256', anahtar('ozet')).update(`${baglam}\u0000${deger}`).digest('hex');
}

// ---------- Dosya / yedek şifreleme ----------
const YEDEK_BASLIK = Buffer.from('UMRECRM-YEDEK-1\n');

function dosyaSifrele(veri) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', anahtar('yedek'), iv);
  c.setAAD(YEDEK_BASLIK);
  const sifreli = Buffer.concat([c.update(veri), c.final()]);
  return Buffer.concat([YEDEK_BASLIK, iv, c.getAuthTag(), sifreli]);
}

function dosyaCoz(veri) {
  const n = YEDEK_BASLIK.length;
  if (veri.length < n + 28 || !veri.subarray(0, n).equals(YEDEK_BASLIK)) throw new Error('Bu dosya bir Umre CRM yedeği değil');
  const d = crypto.createDecipheriv('aes-256-gcm', anahtar('yedek'), veri.subarray(n, n + 12));
  d.setAAD(YEDEK_BASLIK);
  d.setAuthTag(veri.subarray(n + 12, n + 28));
  try {
    return Buffer.concat([d.update(veri.subarray(n + 28)), d.final()]);
  } catch {
    throw new Error('Yedek açılamadı: anahtar yanlış veya dosya bozulmuş');
  }
}

module.exports = { sifrele, coz, ozet, dosyaSifrele, dosyaCoz, ANAHTAR_DOSYASI };
