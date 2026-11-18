// ============================================================
//  KÜÇÜK YÖNLENDİRİCİ
//  rota('GET', '/api/yolcular/:id', fn, { acik: true | roller: ['yonetici'] })
//  Varsayılan: oturum açmış her kullanıcı. acik: oturumsuz. roller: yalnızca bu roller.
// ============================================================
class Hata extends Error {
  constructor(mesaj, kod = 400, ek = null) { super(mesaj); this.kod = kod; this.ek = ek; }
}

const rotalar = [];
function rota(yontem, desen, fn, secenek = {}) {
  const anahtarlar = [];
  const rx = new RegExp('^' + desen.replace(/:(\w+)/g, (_, k) => { anahtarlar.push(k); return '([^/]+)'; }) + '$');
  rotalar.push({ yontem, rx, anahtarlar, fn, acik: !!secenek.acik, roller: secenek.roller || null, sifreDegismeliIzin: !!secenek.sifreDegismeliIzin });
}

function bul(yontem, yol) {
  let yolVar = false;
  for (const r of rotalar) {
    const m = r.rx.exec(yol);
    if (!m) continue;
    yolVar = true;
    if (r.yontem !== yontem) continue;
    const p = {};
    r.anahtarlar.forEach((k, i) => { p[k] = decodeURIComponent(m[i + 1]); });
    return { r, p };
  }
  return yolVar ? { yontemYok: true } : null;
}

const YONETICI = ['yonetici'];
const id = (v) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new Hata('Geçersiz kayıt numarası');
  return n;
};

module.exports = { Hata, rota, bul, YONETICI, id };
