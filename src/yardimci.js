// ============================================================
//  KÜÇÜK YARDIMCILAR — tarih, metin ve doğrulama
// ============================================================
const iki = (n) => String(n).padStart(2, '0');

/** Yerel tarih: 2026-11-16 */
const bugun = (d = new Date()) => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`;
/** Yerel zaman: 2026-11-16 14:05:09 */
const simdi = (d = new Date()) => `${bugun(d)} ${iki(d.getHours())}:${iki(d.getMinutes())}:${iki(d.getSeconds())}`;

function gunEkle(tarih, gun) {
  const [y, a, g] = tarih.split('-').map(Number);
  return bugun(new Date(y, a - 1, g + gun));
}

const tarihMi = (t) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(t || ''))) return false;
  const [y, a, g] = t.split('-').map(Number);
  const d = new Date(y, a - 1, g);
  return d.getFullYear() === y && d.getMonth() === a - 1 && d.getDate() === g;
};

/** Boş metni null'a çevirir, kenar boşluklarını kırpar */
const metin = (v, enFazla = 500) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s.slice(0, enFazla);
};

const telefonNorm = (t) => {
  let d = String(t || '').replace(/\D/g, '');
  if (d.startsWith('90') && d.length === 12) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  return d;
};
const adNorm = (a) => String(a || '').trim().toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ');
const pasaportNorm = (p) => String(p || '').replace(/[\s<]+/g, '').toUpperCase();

/** Pasaport numarasını maskeler: U12345678 → U12****78 */
const maskele = (s) => {
  const t = String(s || '');
  if (t.length <= 4) return '*'.repeat(t.length);
  return t.slice(0, 3) + '*'.repeat(Math.max(2, t.length - 5)) + t.slice(-2);
};

// Türkçe alfabe sırası (Ç C'den, Ş S'den sonra). SQLite'ın sıralaması Türkçe harfleri tanımaz.
const TR = new Intl.Collator('tr', { sensitivity: 'base' });
/** Kişi listesini soyad, sonra ada göre Türkçe sıralar (yerinde) */
const adaGoreSirala = (l) => l.sort((a, b) => TR.compare(a.soyad || '', b.soyad || '') || TR.compare(a.ad || '', b.ad || ''));

module.exports = { adaGoreSirala, bugun, simdi, gunEkle, tarihMi, metin, telefonNorm, adNorm, pasaportNorm, maskele };
