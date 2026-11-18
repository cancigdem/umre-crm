// Şifreli yedeği geri yükler. ÖNCE SUNUCUYU DURDURUN.
//   npm run geri-yukle -- <yedek dosyası>
// Mevcut veritabanı silinmez; "data/geri-yukleme-oncesi-<zaman>.db" adıyla saklanır.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const dosya = process.argv[2];
if (!dosya || !fs.existsSync(dosya)) { console.error('Kullanım: npm run geri-yukle -- <yedek dosyası>'); process.exit(1); }

const VERI_KLASORU = path.resolve(process.env.VERI_KLASORU || path.join(__dirname, '..', 'data'));
const DB = path.join(VERI_KLASORU, 'umre-crm.db');
// Yedek modülü db.js'i açar; önce geçici bir klasörde çözüp doğrularız
const gecici = path.join(VERI_KLASORU, `.geri-yukle-${crypto.randomBytes(4).toString('hex')}.db`);
const { dosyaCoz } = require('../src/sifreleme');
const { DatabaseSync } = require('node:sqlite');
const { SEMA_SURUMU } = require('../src/sema');

try {
  fs.writeFileSync(gecici, dosyaCoz(fs.readFileSync(dosya)), { mode: 0o600 });
  const d = new DatabaseSync(gecici, { readOnly: true });
  const ok = Object.values(d.prepare('PRAGMA integrity_check').get())[0] === 'ok';
  const surum = d.prepare('PRAGMA user_version').get().user_version;
  const yolcu = d.prepare('SELECT COUNT(*) AS n FROM yolcular').get().n;
  d.close();
  if (!ok) throw new Error('Yedek bütünlük denetiminden geçmedi');
  if (surum > SEMA_SURUMU) throw new Error('Yedek daha yeni bir uygulama sürümüne ait');
  if (fs.existsSync(DB)) {
    const eski = path.join(VERI_KLASORU, `geri-yukleme-oncesi-${new Date().toISOString().replace(/[:.]/g, '-')}.db`);
    const mevcut = new DatabaseSync(DB);
    mevcut.exec(`VACUUM INTO '${eski.replace(/'/g, "''")}'`);
    mevcut.close();
    console.log(`Mevcut veritabanı saklandı: ${eski}`);
  }
  for (const ek of ['-wal', '-shm']) fs.rmSync(DB + ek, { force: true });
  fs.renameSync(gecici, DB);
  console.log(`Geri yüklendi (${yolcu} yolcu). Sunucuyu başlatabilirsiniz: npm start`);
} catch (e) {
  fs.rmSync(gecici, { force: true });
  console.error('Geri yükleme başarısız:', e.message);
  process.exit(1);
}
