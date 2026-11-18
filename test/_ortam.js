// Testler gerçek veriye dokunmaz: her test dosyası geçici bir klasör ve rastgele bir anahtar kullanır.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const klasor = fs.mkdtempSync(path.join(os.tmpdir(), 'umrecrm-test-'));
process.env.VERI_KLASORU = klasor;
process.env.YEDEK_KLASORU = path.join(klasor, 'yedek');
process.env.VERI_ANAHTARI = crypto.randomBytes(32).toString('base64');
process.env.OTOMATIK_YEDEK = '0';
process.env.NODE_ENV = 'test';
process.env.ADMIN_KULLANICI = 'admin';
process.env.ADMIN_SIFRE = 'TestSifre12345';
process.on('exit', () => fs.rmSync(klasor, { recursive: true, force: true }));

/** Çerezi hatırlayan küçük HTTP istemcisi */
function istemci(taban) {
  let cerez = '';
  return async function istek(yol, { yontem = 'GET', govde, basliklar = {}, ham } = {}) {
    const h = { Origin: taban, ...basliklar };
    if (cerez) h.Cookie = cerez;
    if (govde !== undefined) h['Content-Type'] = 'application/json';
    const r = await fetch(taban + yol, { method: yontem, headers: h, body: ham ?? (govde !== undefined ? JSON.stringify(govde) : undefined), redirect: 'manual' });
    const sc = r.headers.get('set-cookie');
    if (sc) cerez = sc.split(';')[0].endsWith('=') ? '' : sc.split(';')[0];
    const metin = await r.text();
    let veri; try { veri = JSON.parse(metin); } catch { veri = metin; }
    return { durum: r.status, veri, basliklar: r.headers, setCookie: sc };
  };
}

async function sunucuBaslat() {
  const { sunucu } = require('../server');
  require('../src/guvenlik').ilkYoneticiyiOlustur();
  await new Promise((coz) => sunucu.listen(0, '127.0.0.1', coz));
  const taban = `http://127.0.0.1:${sunucu.address().port}`;
  return { sunucu, taban, kapat: () => new Promise((c) => { sunucu.closeAllConnections?.(); sunucu.close(c); }) };
}

module.exports = { klasor, istemci, sunucuBaslat };
