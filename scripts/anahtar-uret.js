// Yeni bir veri anahtarı üretir. Çıktıyı .env dosyasına VERI_ANAHTARI= olarak yazın.
// DİKKAT: Var olan bir sistemde anahtarı değiştirmek, şifreli verileri ve yedekleri açılamaz hale getirir.
const crypto = require('crypto');
console.log(`VERI_ANAHTARI=${crypto.randomBytes(32).toString('base64')}`);
console.log('\nBu satırı .env dosyasına ekleyin ve bir kopyasını yedeklerden AYRI, güvenli bir yerde saklayın.');
