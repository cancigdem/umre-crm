// ============================================================
//  GÜVENLİK: şifre, oturum, istek sınırı, çerez ve kaynak denetimi
// ============================================================
const crypto = require('crypto');
const V = require('./db');
const { simdi } = require('./yardimci');

// ---------- Şifre (scrypt) ----------
const SCRYPT = { N: 16384, r: 8, p: 1 };
function sifreOzeti(sifre) {
  const tuz = crypto.randomBytes(16);
  const ozet = crypto.scryptSync(String(sifre), tuz, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${tuz.toString('hex')}$${ozet.toString('hex')}`;
}
function sifreDogru(sifre, kayit) {
  const [tur, N, r, p, tuz, ozet] = String(kayit || '').split('$');
  if (tur !== 'scrypt' || !ozet) return false;
  const a = Buffer.from(ozet, 'hex');
  const b = crypto.scryptSync(String(sifre), Buffer.from(tuz, 'hex'), a.length, { N: +N, r: +r, p: +p });
  return crypto.timingSafeEqual(a, b);
}
// Var olmayan kullanıcıda da aynı süre harcansın (kullanıcı adı tahmini zorlaşır)
const SAHTE_OZET = sifreOzeti(crypto.randomBytes(16).toString('hex'));

function sifreKurali(sifre) {
  const s = String(sifre || '');
  if (s.length < 10) return 'Şifre en az 10 karakter olmalı';
  if (s.length > 128) return 'Şifre en fazla 128 karakter olabilir';
  if (!/[A-Za-zÇĞİÖŞÜçğıöşü]/.test(s) || !/\d/.test(s)) return 'Şifre en az bir harf ve bir rakam içermeli';
  return null;
}

// ---------- Oturum ----------
const OTURUM_MS = () => Number(process.env.OTURUM_SAAT || 12) * 3600_000;
const BOSTA_MS = () => Number(process.env.OTURUM_BOSTA_DAKIKA || 120) * 60_000;
const belirtecOzeti = (t) => crypto.createHash('sha256').update(t).digest('hex');

function oturumAc(kullaniciId, { ip, tarayici } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  const t = Date.now();
  V.ekle('oturumlar', { token_ozet: belirtecOzeti(token), kullanici_id: kullaniciId, olusturma: t, son_erisim: t, ip, tarayici: String(tarayici || '').slice(0, 200) });
  return token;
}

/** Geçerli oturumun kullanıcısını döndürür; süresi dolmuşsa oturumu siler */
function oturumKullanicisi(token) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const oz = belirtecOzeti(token);
  const o = V.get(`SELECT o.olusturma, o.son_erisim, k.id, k.kullanici_adi, k.ad_soyad, k.rol, k.eposta, k.sifre_degismeli
    FROM oturumlar o JOIN kullanicilar k ON k.id = o.kullanici_id WHERE o.token_ozet = ? AND k.aktif = 1`, oz);
  if (!o) return null;
  const t = Date.now();
  if (t - o.olusturma > OTURUM_MS() || t - o.son_erisim > BOSTA_MS()) {
    V.run('DELETE FROM oturumlar WHERE token_ozet = ?', oz);
    return null;
  }
  if (t - o.son_erisim > 60_000) V.run('UPDATE oturumlar SET son_erisim = ? WHERE token_ozet = ?', t, oz);
  const { olusturma, son_erisim, ...k } = o;
  return k;
}
const oturumKapat = (token) => token && V.run('DELETE FROM oturumlar WHERE token_ozet = ?', belirtecOzeti(token));
/** Şifre değişince veya kullanıcı pasif yapılınca diğer cihazlardaki oturumlar kapanır */
const digerOturumlariKapat = (kullaniciId, haricToken = null) =>
  V.run('DELETE FROM oturumlar WHERE kullanici_id = ? AND token_ozet IS NOT ?', kullaniciId, haricToken ? belirtecOzeti(haricToken) : null);
function eskiOturumlariTemizle() {
  const t = Date.now();
  V.run('DELETE FROM oturumlar WHERE olusturma < ? OR son_erisim < ?', t - OTURUM_MS(), t - BOSTA_MS());
}

// ---------- Giriş denemesi sınırı ----------
// Aynı adres + kullanıcı adı: 15 dakikada 5 hatalı deneme; kullanıcı adı başına toplam 20.
const PENCERE = 15 * 60_000;
const denemeler = new Map();
function denemeSayisi(anahtar) {
  const l = (denemeler.get(anahtar) || []).filter((t) => t > Date.now() - PENCERE);
  if (l.length) denemeler.set(anahtar, l); else denemeler.delete(anahtar);
  return l.length;
}
const denemeEkle = (anahtar) => denemeler.set(anahtar, [...(denemeler.get(anahtar) || []), Date.now()]);
function girisKilitliMi(kullaniciAdi, ip) {
  const k = String(kullaniciAdi || '').toLowerCase();
  return denemeSayisi(`ip:${ip}:${k}`) >= 5 || denemeSayisi(`k:${k}`) >= 20;
}
function hataliGiris(kullaniciAdi, ip) {
  const k = String(kullaniciAdi || '').toLowerCase();
  denemeEkle(`ip:${ip}:${k}`); denemeEkle(`k:${k}`);
}
function basariliGiris(kullaniciAdi, ip) {
  denemeler.delete(`ip:${ip}:${String(kullaniciAdi || '').toLowerCase()}`);
}
setInterval(() => { for (const a of denemeler.keys()) denemeSayisi(a); }, PENCERE).unref();

// ---------- Çerez ----------
const CEREZ = 'umrecrm_oturum';
function guvenliBaglanti(req) {
  if (req.socket.encrypted || process.env.CEREZ_GUVENLI === '1') return true;
  return process.env.GUVENILIR_PROXY === '1' && String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
}
const cerezYaz = (req, deger, saniye) =>
  `${CEREZ}=${deger}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${saniye}${guvenliBaglanti(req) ? '; Secure' : ''}`;
function cerezOku(req) {
  for (const parca of String(req.headers.cookie || '').split(';')) {
    const [ad, deger] = parca.trim().split('=');
    if (ad === CEREZ && /^[a-f0-9]{64}$/.test(deger || '')) return deger;
  }
  return null;
}

/** İstemci IP'si (vekil arkasında yalnızca GUVENILIR_PROXY=1 ise başlığa güvenilir) */
function istemciIp(req) {
  if (process.env.GUVENILIR_PROXY === '1') {
    const x = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (x) return x;
  }
  return req.socket.remoteAddress || '';
}

/** Başka siteden gelen yazma isteklerini reddeder (CSRF'e karşı SameSite=Strict'e ek katman) */
function kaynakUygunMu(req) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return true;
  const kaynak = req.headers.origin;
  if (!kaynak) return String(req.headers['sec-fetch-site'] || 'same-origin') === 'same-origin';
  let host;
  try { host = new URL(kaynak).host; } catch { return false; }
  const izinli = [req.headers.host];
  if (process.env.GUVENILIR_PROXY === '1' && req.headers['x-forwarded-host']) izinli.push(String(req.headers['x-forwarded-host']).split(',')[0].trim());
  try { if (process.env.SITE_ADRESI) izinli.push(new URL(process.env.SITE_ADRESI).host); } catch {}
  return izinli.includes(host);
}

// ---------- İlk yönetici ----------
function ilkYoneticiyiOlustur() {
  if (V.get('SELECT COUNT(*) AS n FROM kullanicilar').n > 0) return null;
  const kullanici = process.env.ADMIN_KULLANICI || `yonetici-${crypto.randomBytes(2).toString('hex')}`;
  const verilen = process.env.ADMIN_SIFRE;
  if (verilen && sifreKurali(verilen)) throw new Error(`ADMIN_SIFRE uygun değil: ${sifreKurali(verilen)}`);
  const sifre = verilen || `${crypto.randomBytes(9).toString('base64url')}7a`;
  V.ekle('kullanicilar', {
    kullanici_adi: kullanici, sifre_ozet: sifreOzeti(sifre), ad_soyad: 'Yönetici', rol: 'yonetici',
    sifre_degismeli: verilen ? 0 : 1, olusturma: simdi(),
  });
  V.islemKaydet({ islem: 'İlk yönetici oluşturuldu', varlik: 'kullanici', ozet: kullanici });
  return { kullanici, sifre: verilen ? null : sifre };
}

module.exports = {
  sifreOzeti, sifreDogru, sifreKurali, SAHTE_OZET,
  oturumAc, oturumKullanicisi, oturumKapat, digerOturumlariKapat, eskiOturumlariTemizle,
  girisKilitliMi, hataliGiris, basariliGiris,
  cerezYaz, cerezOku, istemciIp, kaynakUygunMu, ilkYoneticiyiOlustur,
  OTURUM_MS,
};
