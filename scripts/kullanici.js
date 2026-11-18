// Kullanıcı ekleme / şifre sıfırlama (sunucuya erişim kaybolduğunda kurtarma için)
//   npm run kullanici -- ekle <kullanici_adi> <yonetici|personel> "Ad Soyad"
//   npm run kullanici -- sifirla <kullanici_adi>
// Üretilen geçici şifre ekrana bir kez yazılır; ilk girişte değiştirilmesi istenir.
const crypto = require('crypto');
const V = require('../src/db');
const G = require('../src/guvenlik');
const { simdi } = require('../src/yardimci');

const [komut, ad, rol, adSoyad] = process.argv.slice(2);
const sifre = `${crypto.randomBytes(8).toString('base64url')}7k`;
if (komut === 'ekle' && ad && ['yonetici', 'personel'].includes(rol)) {
  V.ekle('kullanicilar', { kullanici_adi: ad.toLowerCase(), ad_soyad: adSoyad || ad, rol, sifre_ozet: G.sifreOzeti(sifre), sifre_degismeli: 1, olusturma: simdi() });
  V.islemKaydet({ islem: 'Kullanıcı oluşturuldu (komut satırı)', varlik: 'kullanici', ozet: `${ad} (${rol})` });
  console.log(`Kullanıcı oluşturuldu: ${ad}\nGeçici şifre: ${sifre}`);
} else if (komut === 'sifirla' && ad) {
  const k = V.get('SELECT id FROM kullanicilar WHERE kullanici_adi = ?', ad);
  if (!k) { console.error('Kullanıcı bulunamadı'); process.exit(1); }
  V.run('UPDATE kullanicilar SET sifre_ozet = ?, sifre_degismeli = 1, aktif = 1, sifre_degisim = ? WHERE id = ?', G.sifreOzeti(sifre), simdi(), k.id);
  G.digerOturumlariKapat(k.id);
  V.islemKaydet({ islem: 'Şifre sıfırlandı (komut satırı)', varlik: 'kullanici', varlikId: k.id, ozet: ad });
  console.log(`Şifre sıfırlandı: ${ad}\nGeçici şifre: ${sifre}`);
} else {
  console.log('Kullanım:\n  npm run kullanici -- ekle <kullanici_adi> <yonetici|personel> "Ad Soyad"\n  npm run kullanici -- sifirla <kullanici_adi>');
  process.exit(1);
}
