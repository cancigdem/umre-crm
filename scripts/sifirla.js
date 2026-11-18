// Veritabanını siler (yeniden başlatınca boş kurulur, geliştirmede demo veriler yüklenir).
// Silmeden önce otomatik olarak şifreli yedek alınır.  npm run sifirla -- --evet
const fs = require('fs');
if (!process.argv.includes('--evet')) { console.log('Tüm veriler silinecek. Onaylamak için: npm run sifirla -- --evet'); process.exit(1); }
if (process.env.NODE_ENV === 'production') { console.error('Canlı ortamda sıfırlama yapılamaz.'); process.exit(1); }
const V = require('../src/db');
const Y = require('../src/yedek');
const y = Y.yedekAl('sifirlama-oncesi');
console.log(`Önce yedek alındı: ${y.ad}`);
V.db.close();
for (const ek of ['', '-wal', '-shm']) fs.rmSync(V.DB_YOLU + ek, { force: true });
console.log('Veritabanı silindi. npm start ile yeniden kurulur.');
