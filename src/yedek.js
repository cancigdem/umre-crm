// ============================================================
//  ŞİFRELİ YEDEKLEME
//  1) Veritabanının tutarlı kopyası alınır (VACUUM INTO)
//  2) Kopya açılıp bütünlük denetimi yapılır (PRAGMA integrity_check)
//  3) AES-256-GCM ile şifrelenir, şifreli dosya tekrar çözülerek doğrulanır
//  4) Şifresiz geçici kopya silinir
//  Yedek dosyası VERI_ANAHTARI olmadan açılamaz.
//  Geri yükleme: sunucuyu durdurup  npm run geri-yukle -- <dosya>
// ============================================================
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const V = require('./db');
const { SEMA_SURUMU } = require('./sema');
const { dosyaSifrele, dosyaCoz } = require('./sifreleme');

const UZANTI = '.ucrmyedek';
const DESEN = /^umrecrm-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})(?:-([a-z0-9-]+))?\.ucrmyedek$/;
const klasor = () => path.resolve(process.env.YEDEK_KLASORU || path.join(V.VERI_KLASORU, 'yedek'));
const sayiAyar = (ad, v) => { const n = Number(process.env[ad]); return n > 0 ? n : v; };
const EN_AZ_KALAN = 7;

const iki = (n) => String(n).padStart(2, '0');
const damga = (d = new Date()) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}-${iki(d.getHours())}${iki(d.getMinutes())}${iki(d.getSeconds())}`;
const adZamani = (ad) => { const m = DESEN.exec(ad); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : null; };

function butunlukDenetle(dosya) {
  const d = new DatabaseSync(dosya, { readOnly: true });
  try {
    const sonuc = d.prepare('PRAGMA integrity_check').get();
    if (Object.values(sonuc)[0] !== 'ok') throw new Error('Bütünlük denetimi başarısız');
    const surum = d.prepare('PRAGMA user_version').get().user_version;
    const yolcu = d.prepare('SELECT COUNT(*) AS n FROM yolcular').get().n;
    return { surum, yolcu };
  } finally { d.close(); }
}

function yedekAl(etiket = 'otomatik') {
  const k = klasor();
  fs.mkdirSync(k, { recursive: true, mode: 0o700 });
  const temizEtiket = String(etiket).toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 30);
  const ad = `umrecrm-${damga()}-${temizEtiket}${UZANTI}`;
  const gecici = path.join(k, `.gecici-${crypto.randomBytes(6).toString('hex')}.db`);
  try {
    V.db.exec(`VACUUM INTO '${gecici.replace(/'/g, "''")}'`);
    fs.chmodSync(gecici, 0o600);
    const bilgi = butunlukDenetle(gecici);
    const ham = fs.readFileSync(gecici);
    const sifreli = dosyaSifrele(ham);
    // Şifreli içerik gerçekten geri açılabiliyor mu?
    if (!crypto.createHash('sha256').update(dosyaCoz(sifreli)).digest().equals(crypto.createHash('sha256').update(ham).digest())) {
      throw new Error('Şifreli yedek doğrulanamadı');
    }
    fs.writeFileSync(path.join(k, ad), sifreli, { mode: 0o600, flag: 'wx' });
    return { ad, boyut: sifreli.length, ...bilgi };
  } finally {
    fs.rmSync(gecici, { force: true });
  }
}

function liste() {
  const k = klasor();
  if (!fs.existsSync(k)) return [];
  return fs.readdirSync(k).filter((f) => DESEN.test(f)).sort().reverse().map((ad) => {
    const z = adZamani(ad);
    return { ad, zaman: `${z.getFullYear()}-${iki(z.getMonth() + 1)}-${iki(z.getDate())} ${iki(z.getHours())}:${iki(z.getMinutes())}`, boyut: fs.statSync(path.join(k, ad)).size, etiket: DESEN.exec(ad)[7] || '' };
  });
}

/** Saklama süresi dolan OTOMATİK yedekleri siler; en yeni 7 yedek her zaman kalır. Elle alınanlara dokunmaz. */
function temizle() {
  const sinir = Date.now() - sayiAyar('YEDEK_SAKLA_GUN', 30) * 86400_000;
  const silinecek = liste().filter((y) => y.etiket === 'otomatik').slice(EN_AZ_KALAN).filter((y) => adZamani(y.ad).getTime() < sinir);
  for (const y of silinecek) fs.rmSync(path.join(klasor(), y.ad), { force: true });
  return silinecek.length;
}

/** Yedeği çözer ve doğrular; geri yükleme betiği kullanır. Dönen dosya şifresiz geçici veritabanıdır. */
function yedegiAc(dosya, hedef) {
  const ham = dosyaCoz(fs.readFileSync(dosya));
  fs.writeFileSync(hedef, ham, { mode: 0o600 });
  const bilgi = butunlukDenetle(hedef);
  if (bilgi.surum > SEMA_SURUMU) throw new Error(`Yedek daha yeni bir sürüme ait (şema ${bilgi.surum}); önce uygulamayı güncelleyin`);
  return bilgi;
}

function durum() {
  const l = liste();
  return { klasor: klasor(), otomatik: process.env.OTOMATIK_YEDEK !== '0', aralikSaat: sayiAyar('YEDEK_ARALIK_SAAT', 24), saklaGun: sayiAyar('YEDEK_SAKLA_GUN', 30), son: l[0] || null, yedekler: l.slice(0, 50) };
}

function zamanlayiciBaslat(gunluk = console) {
  if (process.env.OTOMATIK_YEDEK === '0') return;
  const kontrol = () => {
    try {
      const son = liste().find((y) => y.etiket === 'otomatik');
      if (son && Date.now() - adZamani(son.ad).getTime() < sayiAyar('YEDEK_ARALIK_SAAT', 24) * 3600_000) return;
      const y = yedekAl('otomatik');
      V.islemKaydet({ islem: 'Otomatik yedek alındı', varlik: 'yedek', ozet: y.ad });
      temizle();
    } catch (e) {
      gunluk.error('Otomatik yedek alınamadı:', e.message);
      try { V.islemKaydet({ islem: 'Otomatik yedek BAŞARISIZ', varlik: 'yedek', ozet: e.message }); } catch {}
    }
  };
  setTimeout(kontrol, 10_000).unref();
  setInterval(kontrol, 3600_000).unref();
}

module.exports = { yedekAl, liste, temizle, yedegiAc, durum, zamanlayiciBaslat, klasor };
