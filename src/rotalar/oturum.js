// ============================================================
//  GİRİŞ, ÇIKIŞ, PROFİL VE ŞİFRE
// ============================================================
const V = require('../db');
const G = require('../guvenlik');
const { Hata, rota } = require('../yonlendirici');
const { simdi, metin } = require('../yardimci');

const ROL_ADI = { yonetici: 'Yönetici', personel: 'Personel' };
const disari = (k) => ({ id: k.id, kullanici_adi: k.kullanici_adi, ad_soyad: k.ad_soyad, rol: k.rol, rol_adi: ROL_ADI[k.rol], eposta: k.eposta || null, sifre_degismeli: !!k.sifre_degismeli });

rota('POST', '/api/giris', ({ govde, ip, req, res }) => {
  const kullaniciAdi = String(govde.kullanici_adi || '').trim().slice(0, 64);
  const sifre = String(govde.sifre || '').slice(0, 128);
  if (!kullaniciAdi || !sifre) throw new Hata('Kullanıcı adı ve şifre gerekli');
  if (G.girisKilitliMi(kullaniciAdi, ip)) {
    V.islemKaydet({ islem: 'Giriş engellendi (çok fazla hatalı deneme)', varlik: 'oturum', ozet: kullaniciAdi, ip });
    throw new Hata('Çok fazla hatalı deneme. 15 dakika sonra tekrar deneyin.', 429);
  }
  const k = V.get('SELECT * FROM kullanicilar WHERE kullanici_adi = ? COLLATE NOCASE', kullaniciAdi);
  const dogru = G.sifreDogru(sifre, k ? k.sifre_ozet : G.SAHTE_OZET);
  if (!k || !dogru || !k.aktif) {
    G.hataliGiris(kullaniciAdi, ip);
    V.islemKaydet({ kullanici: k || null, islem: 'Hatalı giriş denemesi', varlik: 'oturum', ozet: k ? (k.aktif ? 'Şifre yanlış' : 'Pasif hesap') : `Bilinmeyen kullanıcı: ${kullaniciAdi}`, ip });
    throw new Hata('Kullanıcı adı veya şifre hatalı', 401);
  }
  G.basariliGiris(kullaniciAdi, ip);
  const token = G.oturumAc(k.id, { ip, tarayici: req.headers['user-agent'] });
  V.run('UPDATE kullanicilar SET son_giris = ? WHERE id = ?', simdi(), k.id);
  V.islemKaydet({ kullanici: k, islem: 'Giriş yapıldı', varlik: 'oturum', ip });
  res.setHeader('Set-Cookie', G.cerezYaz(req, token, Math.floor(G.OTURUM_MS() / 1000)));
  return { kullanici: disari(k) };
}, { acik: true });

rota('POST', '/api/cikis', ({ token, kullanici, ip, req, res }) => {
  G.oturumKapat(token);
  V.islemKaydet({ kullanici, islem: 'Çıkış yapıldı', varlik: 'oturum', ip });
  res.setHeader('Set-Cookie', G.cerezYaz(req, '', 0));
  return { tamam: true };
}, { sifreDegismeliIzin: true });

rota('GET', '/api/ben', ({ kullanici }) => ({ kullanici: disari(kullanici) }), { sifreDegismeliIzin: true });

rota('POST', '/api/sifre', ({ govde, kullanici, token, ip }) => {
  const k = V.get('SELECT * FROM kullanicilar WHERE id = ?', kullanici.id);
  if (!G.sifreDogru(String(govde.mevcut || ''), k.sifre_ozet)) throw new Hata('Mevcut şifre yanlış');
  const yeni = String(govde.yeni || '');
  const kural = G.sifreKurali(yeni);
  if (kural) throw new Hata(kural);
  if (yeni !== String(govde.tekrar || '')) throw new Hata('Yeni şifre ile tekrarı aynı değil');
  if (G.sifreDogru(yeni, k.sifre_ozet)) throw new Hata('Yeni şifre eskisiyle aynı olamaz');
  V.run('UPDATE kullanicilar SET sifre_ozet = ?, sifre_degisim = ?, sifre_degismeli = 0 WHERE id = ?', G.sifreOzeti(yeni), simdi(), k.id);
  G.digerOturumlariKapat(k.id, token);
  V.islemKaydet({ kullanici, islem: 'Şifre değiştirildi', varlik: 'kullanici', varlikId: k.id, ip });
  return { tamam: true };
}, { sifreDegismeliIzin: true });

rota('PUT', '/api/profil', ({ govde, kullanici, ip }) => {
  const ad = metin(govde.ad_soyad, 80);
  if (!ad) throw new Hata('Ad soyad gerekli');
  const eposta = metin(govde.eposta, 200)?.toLowerCase() || null;
  if (eposta && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(eposta)) throw new Hata('Geçerli bir e-posta girin');
  if (eposta && V.get('SELECT 1 FROM kullanicilar WHERE eposta = ? AND id != ?', eposta, kullanici.id)) throw new Hata('Bu e-posta başka bir hesapta kayıtlı');
  V.run('UPDATE kullanicilar SET ad_soyad = ?, eposta = ? WHERE id = ?', ad, eposta, kullanici.id);
  V.islemKaydet({ kullanici, islem: 'Profil güncellendi', varlik: 'kullanici', varlikId: kullanici.id, ip });
  return { kullanici: disari(V.get('SELECT * FROM kullanicilar WHERE id = ?', kullanici.id)) };
});

module.exports = { ROL_ADI, disari };
