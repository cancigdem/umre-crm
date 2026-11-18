// ============================================================
//  UMRE CRM VE OPERASYON YÖNETİM SİSTEMİ — SUNUCU
//  Başlatmak için:  npm start   →   http://localhost:3000
// ============================================================
process.env.TZ = process.env.TZ || 'Europe/Istanbul';

const http = require('http');
const fs = require('fs');
const path = require('path');

const V = require('./src/db');
const G = require('./src/guvenlik');
const Y = require('./src/yedek');
const { Hata, bul } = require('./src/yonlendirici');
const { sifrele } = require('./src/sifreleme');

// Anahtarı açılışta yükle: eksik veya hatalıysa sunucu hiç başlamasın
sifrele('deneme', 'acilis');

// Rotalar (yüklenince kendilerini kaydeder)
require('./src/rotalar/oturum');
require('./src/rotalar/yonetim');
require('./src/rotalar/panel');
require('./src/rotalar/yolcular');
require('./src/rotalar/turlar');
require('./src/rotalar/odalama');
require('./src/rotalar/ucuslar');
require('./src/rotalar/finans');
require('./src/rotalar/evrak');
require('./src/rotalar/mesajlar');
require('./src/rotalar/raporlar');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC = path.join(__dirname, 'public');
const AZAMI_GOVDE = 1024 * 1024;

// ---------- Güvenlik başlıkları ----------
const CSP = [
  "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self'", "img-src 'self' data: blob:",
  "font-src 'self'", "connect-src 'self'", "worker-src 'self' blob:", "media-src 'self' blob:",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
function basliklar(res) {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
}

function jsonGonder(res, kod, veri) {
  const govde = JSON.stringify(veri);
  res.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(govde);
}

// ---------- Statik dosyalar ----------
const TURLER = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.traineddata': 'application/octet-stream', '.gz': 'application/gzip' };
function statik(req, res, yol) {
  let dosya;
  try { dosya = path.normalize(path.join(PUBLIC, decodeURIComponent(yol))); } catch { res.writeHead(400); return res.end(); }
  if (!dosya.startsWith(PUBLIC + path.sep) && dosya !== PUBLIC) { res.writeHead(403); return res.end(); }
  // Yolcunun açtığı anket sayfası ayrı ve oturumsuzdur; diğer uzantısız adresler uygulamadır
  if (/^\/anket\/[A-Za-z0-9]+$/.test(yol)) dosya = path.join(PUBLIC, 'anket.html');
  else if (yol === '/' || !path.extname(dosya)) dosya = path.join(PUBLIC, 'index.html'); // tek sayfa uygulaması
  fs.stat(dosya, (hata, bilgi) => {
    if (hata || !bilgi.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Bulunamadı'); }
    // Uygulama dosyaları her açılışta doğrulanır (güncelleme hemen görünür); büyük yazı tanıma dosyaları 1 gün önbellekte kalır
    const sonDegisim = bilgi.mtime.toUTCString();
    const vendor = dosya.startsWith(path.join(PUBLIC, 'vendor') + path.sep);
    const baslik = { 'Last-Modified': sonDegisim, 'Cache-Control': vendor ? 'public, max-age=86400' : 'no-cache' };
    if (req.headers['if-modified-since'] === sonDegisim) { res.writeHead(304, baslik); return res.end(); }
    res.writeHead(200, { ...baslik, 'Content-Type': TURLER[path.extname(dosya)] || 'application/octet-stream', 'Content-Length': bilgi.size });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(dosya).pipe(res);
  });
}

function govdeOku(req) {
  return new Promise((coz, reddet) => {
    const parcalar = [];
    let boy = 0;
    req.on('data', (p) => {
      boy += p.length;
      if (boy > AZAMI_GOVDE) { reddet(new Hata('İstek çok büyük', 413)); req.destroy(); return; }
      parcalar.push(p);
    });
    req.on('end', () => {
      if (!boy) return coz({});
      if (!String(req.headers['content-type'] || '').startsWith('application/json')) return reddet(new Hata('İstek JSON olmalı', 415));
      try {
        const v = JSON.parse(Buffer.concat(parcalar).toString('utf8'));
        if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
        coz(v);
      } catch { reddet(new Hata('Geçersiz JSON')); }
    });
    req.on('error', reddet);
  });
}

// ---------- API ----------
async function api(req, res, url) {
  if (!G.kaynakUygunMu(req)) throw new Hata('İstek reddedildi (kaynak doğrulanamadı)', 403);
  const eslesme = bul(req.method, url.pathname);
  if (!eslesme) throw new Hata('Bulunamadı', 404);
  if (eslesme.yontemYok) throw new Hata('Yöntem desteklenmiyor', 405);
  const { r, p } = eslesme;

  const token = G.cerezOku(req);
  const kullanici = G.oturumKullanicisi(token);
  if (!r.acik) {
    if (!kullanici) throw new Hata('Oturum açmanız gerekiyor', 401);
    if (r.roller && !r.roller.includes(kullanici.rol)) throw new Hata('Bu işlem için yetkiniz yok', 403);
    if (kullanici.sifre_degismeli && !r.sifreDegismeliIzin) throw new Hata('Devam etmeden önce şifrenizi değiştirin', 403, { kod: 'SIFRE_DEGISMELI' });
  }
  const govde = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) ? await govdeOku(req) : {};
  const q = Object.fromEntries(url.searchParams);
  return r.fn({ req, res, p, q, govde, kullanici, token, ip: G.istemciIp(req) });
}

const sunucu = http.createServer(async (req, res) => {
  basliklar(res);
  let url;
  try { url = new URL(req.url, 'http://yerel'); } catch { res.writeHead(400); return res.end(); }
  if (!url.pathname.startsWith('/api/')) {
    if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(405); return res.end(); }
    return statik(req, res, url.pathname);
  }
  try {
    const sonuc = await api(req, res, url);
    if (!res.headersSent) jsonGonder(res, 200, sonuc ?? { tamam: true });
  } catch (e) {
    if (res.headersSent) return res.destroy();
    if (e instanceof Hata) return jsonGonder(res, e.kod, { hata: e.message, ...(e.ek || {}) });
    // SQLite kısıt / tetikleyici iletileri kullanıcıya anlaşılır biçimde
    const m = String(e.message || '');
    if (/UNIQUE constraint failed/.test(m)) return jsonGonder(res, 409, { hata: 'Bu kayıt zaten var' });
    if (e.errcode === 1811) return jsonGonder(res, 400, { hata: m }); // tetikleyici kuralı (ör. "Oda kapasitesi dolu")
    if (/CHECK constraint failed/.test(m)) return jsonGonder(res, 400, { hata: 'Geçersiz değer girildi' });
    if (/FOREIGN KEY constraint failed/.test(m)) return jsonGonder(res, 409, { hata: 'Bu kayıt başka kayıtlarla bağlantılı' });
    console.error(new Date().toISOString(), req.method, url.pathname, e);
    jsonGonder(res, 500, { hata: 'Beklenmeyen bir hata oluştu' });
  }
});
sunucu.requestTimeout = 30_000;
sunucu.headersTimeout = 15_000;

// ---------- Açılış ----------
function ac() {
  const ilk = G.ilkYoneticiyiOlustur();
  if (ilk) {
    if (ilk.sifre) console.log(`\n  İlk yönetici oluşturuldu. Bu bilgiler bir daha gösterilmeyecek:\n  Kullanıcı adı : ${ilk.kullanici}\n  Geçici şifre  : ${ilk.sifre}\n  İlk girişte yeni şifre belirlemeniz istenecek.\n`);
    else console.log(`İlk yönetici oluşturuldu: ${ilk.kullanici} (şifre ADMIN_SIFRE değerinden)`);
  }
  if (process.env.DEMO_VERI !== '0' && process.env.NODE_ENV !== 'production') {
    if (require('./src/demo').demoVerileriYukle()) console.log('Demo (sahte) veriler yüklendi.');
  }
  G.eskiOturumlariTemizle();
  setInterval(G.eskiOturumlariTemizle, 3600_000).unref();
  Y.zamanlayiciBaslat();
  require('./src/mesaj-kurallari').zamanlayiciBaslat();
  sunucu.listen(PORT, () => console.log(`Umre CRM çalışıyor → http://localhost:${PORT}`));
}

if (require.main === module) ac();
module.exports = { sunucu, ac };
