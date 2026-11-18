// Elle şifreli yedek alır:  npm run yedek-al
const V = require('../src/db');
const Y = require('../src/yedek');
const y = Y.yedekAl('elle');
V.islemKaydet({ islem: 'Elle yedek alındı (komut satırı)', varlik: 'yedek', ozet: y.ad });
console.log(`Yedek alındı ve doğrulandı: ${Y.klasor()}/${y.ad} (${y.yolcu} yolcu)`);
