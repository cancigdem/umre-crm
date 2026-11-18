// ============================================================
//  YÖNETİM (yalnızca yönetici): kullanıcılar, işlem geçmişi, yedekler, ayarlar
// ============================================================
const crypto = require('crypto');
const V = require('../db');
const G = require('../guvenlik');
const Y = require('../yedek');
const { Hata, rota, YONETICI, id } = require('../yonlendirici');
const { simdi, metin, tarihMi } = require('../yardimci');
const { ROL_ADI } = require('./oturum');

const ROLLER = Object.keys(ROL_ADI);
const gecici = () => `${crypto.randomBytes(8).toString('base64url')}7k`;
const aktifYoneticiSayisi = () => V.get("SELECT COUNT(*) AS n FROM kullanicilar WHERE rol = 'yonetici' AND aktif = 1").n;

// ---------- Kullanıcılar ----------
rota('GET', '/api/kullanicilar', () => ({
  satirlar: V.all('SELECT id, kullanici_adi, ad_soyad, eposta, rol, aktif, son_giris, olusturma FROM kullanicilar ORDER BY aktif DESC, ad_soyad'),
  roller: ROL_ADI,
}), { roller: YONETICI });

rota('POST', '/api/kullanicilar', ({ govde, kullanici, ip }) => {
  const kullaniciAdi = String(govde.kullanici_adi || '').trim().toLowerCase();
  if (!/^[a-z0-9._-]{3,32}$/.test(kullaniciAdi)) throw new Hata('Kullanıcı adı 3–32 karakter olmalı; yalnızca küçük harf, rakam, nokta, tire');
  const ad = metin(govde.ad_soyad, 80);
  if (!ad) throw new Hata('Ad soyad gerekli');
  if (!ROLLER.includes(govde.rol)) throw new Hata('Geçersiz rol');
  if (V.get('SELECT 1 FROM kullanicilar WHERE kullanici_adi = ?', kullaniciAdi)) throw new Hata('Bu kullanıcı adı kullanılıyor');
  const sifre = gecici();
  const yeniId = V.ekle('kullanicilar', { kullanici_adi: kullaniciAdi, ad_soyad: ad, rol: govde.rol, sifre_ozet: G.sifreOzeti(sifre), sifre_degismeli: 1, olusturma: simdi() });
  V.islemKaydet({ kullanici, islem: 'Kullanıcı oluşturuldu', varlik: 'kullanici', varlikId: yeniId, ozet: `${kullaniciAdi} (${ROL_ADI[govde.rol]})`, ip });
  return { id: yeniId, gecici_sifre: sifre };
}, { roller: YONETICI });

rota('PUT', '/api/kullanicilar/:id', ({ p, govde, kullanici, ip }) => {
  const hedef = V.get('SELECT * FROM kullanicilar WHERE id = ?', id(p.id));
  if (!hedef) throw new Hata('Kullanıcı bulunamadı', 404);
  const rol = govde.rol ?? hedef.rol;
  const aktif = govde.aktif === undefined ? hedef.aktif : govde.aktif ? 1 : 0;
  if (!ROLLER.includes(rol)) throw new Hata('Geçersiz rol');
  if (hedef.id === kullanici.id && (rol !== hedef.rol || !aktif)) throw new Hata('Kendi rolünüzü değiştiremez veya hesabınızı pasif yapamazsınız');
  if (hedef.rol === 'yonetici' && hedef.aktif && (rol !== 'yonetici' || !aktif) && aktifYoneticiSayisi() <= 1) throw new Hata('Sistemde en az bir aktif yönetici kalmalı');
  const ad = metin(govde.ad_soyad, 80) || hedef.ad_soyad;
  V.run('UPDATE kullanicilar SET ad_soyad = ?, rol = ?, aktif = ? WHERE id = ?', ad, rol, aktif, hedef.id);
  if (!aktif || rol !== hedef.rol) G.digerOturumlariKapat(hedef.id);
  const degisen = [rol !== hedef.rol && `rol: ${ROL_ADI[hedef.rol]} → ${ROL_ADI[rol]}`, aktif !== hedef.aktif && (aktif ? 'aktif yapıldı' : 'pasif yapıldı'), ad !== hedef.ad_soyad && 'ad değişti'].filter(Boolean);
  V.islemKaydet({ kullanici, islem: 'Kullanıcı güncellendi', varlik: 'kullanici', varlikId: hedef.id, ozet: `${hedef.kullanici_adi}: ${degisen.join(', ') || 'değişiklik yok'}`, ip });
  return { tamam: true };
}, { roller: YONETICI });

rota('POST', '/api/kullanicilar/:id/sifre-sifirla', ({ p, kullanici, ip }) => {
  const hedef = V.get('SELECT * FROM kullanicilar WHERE id = ?', id(p.id));
  if (!hedef) throw new Hata('Kullanıcı bulunamadı', 404);
  if (hedef.id === kullanici.id) throw new Hata('Kendi şifrenizi Profil > Şifre Değiştir ile değiştirin');
  const sifre = gecici();
  V.run('UPDATE kullanicilar SET sifre_ozet = ?, sifre_degismeli = 1, sifre_degisim = ? WHERE id = ?', G.sifreOzeti(sifre), simdi(), hedef.id);
  G.digerOturumlariKapat(hedef.id);
  V.islemKaydet({ kullanici, islem: 'Kullanıcı şifresi sıfırlandı', varlik: 'kullanici', varlikId: hedef.id, ozet: hedef.kullanici_adi, ip });
  return { gecici_sifre: sifre };
}, { roller: YONETICI });

// ---------- İşlem geçmişi ----------
rota('GET', '/api/islem-gecmisi', ({ q }) => {
  const sayfa = Math.max(1, Number(q.sayfa) || 1);
  const boyut = 50;
  const kosul = [], deger = [];
  if (q.kullanici) { kosul.push('kullanici_adi = ?'); deger.push(String(q.kullanici)); }
  if (q.ara) { kosul.push('(islem LIKE ? OR ozet LIKE ?)'); deger.push(`%${q.ara}%`, `%${q.ara}%`); }
  if (tarihMi(q.bas)) { kosul.push('zaman >= ?'); deger.push(q.bas); }
  if (tarihMi(q.bit)) { kosul.push('zaman < ?'); deger.push(`${q.bit} 99`); }
  if (q.yolcu) { kosul.push('yolcu_id = ?'); deger.push(Number(q.yolcu)); }
  const where = kosul.length ? `WHERE ${kosul.join(' AND ')}` : '';
  const toplam = V.get(`SELECT COUNT(*) AS n FROM islem_gecmisi ${where}`, ...deger).n;
  const satirlar = V.all(`SELECT * FROM islem_gecmisi ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...deger, boyut, (sayfa - 1) * boyut);
  return { satirlar, toplam, sayfa, boyut, kullanicilar: V.all('SELECT DISTINCT kullanici_adi FROM islem_gecmisi ORDER BY 1').map((r) => r.kullanici_adi) };
}, { roller: YONETICI });

// ---------- Yedekler ----------
rota('GET', '/api/yedekler', () => Y.durum(), { roller: YONETICI });
rota('POST', '/api/yedekler', ({ kullanici, ip }) => {
  const y = Y.yedekAl('elle');
  V.islemKaydet({ kullanici, islem: 'Elle yedek alındı', varlik: 'yedek', ozet: y.ad, ip });
  return y;
}, { roller: YONETICI });

// ---------- Ayarlar ----------
const AYAR_ALANLARI = { acente_adi: 120, google_yorum_adresi: 300, kvkk_saklama_ay: 3 };
rota('GET', '/api/ayarlar', () => V.ayarlar(), { roller: YONETICI });
rota('PUT', '/api/ayarlar', ({ govde, kullanici, ip }) => {
  const degisen = [];
  for (const [k, uzunluk] of Object.entries(AYAR_ALANLARI)) {
    if (!(k in govde)) continue;
    const v = String(govde[k] ?? '').trim().slice(0, uzunluk);
    if (k === 'google_yorum_adresi' && v && !/^https:\/\//.test(v)) throw new Hata('Google yorum adresi https:// ile başlamalı');
    if (k === 'kvkk_saklama_ay' && !(Number(v) >= 1 && Number(v) <= 120)) throw new Hata('Saklama süresi 1–120 ay olmalı');
    if (k === 'acente_adi' && !v) throw new Hata('Acente adı boş olamaz');
    V.ayarYaz(k, v);
    degisen.push(k);
  }
  V.islemKaydet({ kullanici, islem: 'Ayarlar güncellendi', varlik: 'ayar', ozet: degisen.join(', '), ip });
  return V.ayarlar();
}, { roller: YONETICI });
