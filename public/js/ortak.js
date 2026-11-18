// ============================================================
//  ORTAK ARAÇLAR: API, kaçış, simgeler, biçimler, modal, bildirim
// ============================================================

/** Uygulama durumu (tüm sayfalar paylaşır) */
export const D = { kullanici: null, turlar: [], turDurumlari: {}, seciliTur: null };

// ---------- HTML kaçışı: kullanıcı verisi her zaman esc() ile basılır ----------
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

// ---------- API ----------
export class ApiHatasi extends Error {
  constructor(mesaj, durum, veri) { super(mesaj); this.durum = durum; this.veri = veri; }
}
export async function api(yol, { yontem = 'GET', govde } = {}) {
  const ayar = { method: yontem, credentials: 'same-origin', headers: {} };
  if (govde !== undefined) { ayar.headers['Content-Type'] = 'application/json'; ayar.body = JSON.stringify(govde); }
  let yanit;
  try { yanit = await fetch(yol, ayar); } catch { throw new ApiHatasi('Sunucuya ulaşılamadı. Bağlantınızı kontrol edin.', 0); }
  const veri = await yanit.json().catch(() => ({}));
  if (!yanit.ok) {
    const h = new ApiHatasi(veri.hata || `İstek başarısız (${yanit.status})`, yanit.status, veri);
    if (yanit.status === 401 && !yol.endsWith('/giris')) window.dispatchEvent(new CustomEvent('oturum-bitti'));
    if (veri.kod === 'SIFRE_DEGISMELI') window.dispatchEvent(new CustomEvent('sifre-degismeli'));
    throw h;
  }
  return veri;
}

// ---------- Biçimler ----------
const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
export const trTarih = (t) => (t ? `${t.slice(8, 10)}.${t.slice(5, 7)}.${t.slice(0, 4)}` : '—');
export const trZaman = (t) => (t ? `${trTarih(t)} ${t.slice(11, 16)}` : '—');
export const kisaAy = (t) => AYLAR[Number(t.slice(5, 7)) - 1];
export const para = (n, pb = 'TRY') => new Intl.NumberFormat('tr-TR', { style: 'currency', currency: pb, maximumFractionDigits: 0 }).format(Number(n) || 0);
export const sayiBicim = (n) => new Intl.NumberFormat('tr-TR').format(Number(n) || 0);
export const basHarf = (ad) => String(ad || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toLocaleUpperCase('tr-TR')).join('');
export const bugun = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const gunFarki = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
export const boyutBicim = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`);

// ---------- Simgeler (çizgi simgeler, 24×24) ----------
const YOL = {
  panel: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  yolcu: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.7 2.5 3 5.2"/>',
  tur: '<path d="M3 21h18M5 21V10l7-5 7 5v11"/><path d="M10 21v-5h4v5"/>',
  operasyon: '<path d="M4 6h16M4 12h16M4 18h10"/><circle cx="18" cy="18" r="2.5"/>',
  finans: '<rect x="2.5" y="5.5" width="19" height="13" rx="2"/><path d="M2.5 10h19M6.5 15h4"/>',
  mesaj: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12Z"/>',
  rapor: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8Z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  ayar: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3.6 15H3a2 2 0 0 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.6 1.6 0 0 0 9.7 4.4V4a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"/>',
  ara: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  kapat: '<path d="M6 6l12 12M18 6 6 18"/>',
  cikis: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H3"/>',
  kilit: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  kisi: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
  evrak: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8Z"/><path d="M14 3v5h5"/>',
  ucak: '<path d="M10.5 13.5 3 11l1.5-1.5 8 1 4-4c1-1 2.5-1.5 3.5-.5s.5 2.5-.5 3.5l-4 4 1 8L15 23l-2.5-7.5"/>',
  yatak: '<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.8"/>',
  otobus: '<rect x="4" y="3" width="16" height="15" rx="2.5"/><path d="M4 11h16M8 21v-3M16 21v-3"/><circle cx="8" cy="14.5" r="1"/><circle cx="16" cy="14.5" r="1"/>',
  uyari: '<path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17v.5"/>',
  saat: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  pasaport: '<rect x="5" y="2.5" width="14" height="19" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M9 17h6"/>',
  yedek: '<ellipse cx="12" cy="5.5" rx="8" ry="3"/><path d="M4 5.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6M4 11.5v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/>',
  gecmis: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  arti: '<path d="M12 5v14M5 12h14"/>',
  kalkan: '<path d="M12 3 4 6v6c0 4.5 3.3 8 8 9 4.7-1 8-4.5 8-9V6Z"/><path d="m9 12 2 2 4-4"/>',
  talep: '<path d="M4 4h16v12H8l-4 4Z"/><path d="M8 9h8M8 12h5"/>',
};
export const ikon = (ad, boy = 18, kalinlik = 1.8) =>
  `<svg width="${boy}" height="${boy}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${kalinlik}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${YOL[ad] || ''}</svg>`;

// ---------- Bildirim (toast) ----------
export function toast(mesaj, tur = 'ok') {
  const kap = document.getElementById('toastlar');
  const el = document.createElement('div');
  el.className = `toast${tur === 'hata' ? ' hata' : ''}`;
  el.textContent = mesaj;
  kap.append(el);
  setTimeout(() => el.remove(), tur === 'hata' ? 6000 : 3500);
}
export const hataGoster = (e) => toast(e?.message || 'Bir hata oluştu', 'hata');

// ---------- Modal ----------
/**
 * modalAc({ baslik, icerik (HTML), dugmeler: [{ ad, deger, sinif }], gonder: async (form) => sonuç })
 * İçerik bir <form> içine konur. "gonder" hata fırlatırsa modal açık kalır ve hata gösterilir.
 */
export function modalAc({ baslik, icerik, dugmeler = [{ ad: 'Kapat', deger: null }], gonder = null, genis = false, hazir = null, kapaninca = null }) {
  return new Promise((coz) => {
    const onceki = document.activeElement;
    const perde = document.createElement('div');
    perde.className = 'perde';
    perde.innerHTML = `<form class="modal${genis ? ' genis' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-baslik" novalidate>
      <div class="kart-bas"><h2 id="modal-baslik">${esc(baslik)}</h2><button type="button" class="modal-kapat" data-kapat aria-label="Kapat">${ikon('kapat', 18, 2)}</button></div>
      <div class="kart-ic">${icerik}<p class="hata-metni gizli" data-hata></p></div>
      <div class="modal-alt">${dugmeler.map((d, i) => `<button type="${d.gonder ? 'submit' : 'button'}" class="dugme ${d.sinif || ''}" data-modal-dugme="${i}">${esc(d.ad)}</button>`).join('')}</div>
    </form>`;
    document.body.append(perde);
    const form = perde.querySelector('form');
    const kapat = (deger) => { try { kapaninca?.(); } catch {} perde.remove(); document.removeEventListener('keydown', tus); onceki?.focus?.(); coz(deger); };
    // Üst üste açılan pencerelerde Esc yalnızca en üsttekini kapatır
    const tus = (e) => { if (e.key === 'Escape' && [...document.querySelectorAll('.perde')].pop() === perde) kapat(null); };
    document.addEventListener('keydown', tus);
    perde.addEventListener('mousedown', (e) => { if (e.target === perde) kapat(null); });
    perde.querySelector('[data-kapat]').addEventListener('click', () => kapat(null));
    form.addEventListener('click', (e) => {
      // Yalnızca pencerenin alt çubuğundaki düğmeler pencereyi kapatır (içerikteki düğmeler değil)
      const b = e.target.closest('.modal-alt button[data-modal-dugme]');
      if (b && b.type !== 'submit') kapat(dugmeler[Number(b.dataset.modalDugme)].deger);
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const hataEl = form.querySelector('[data-hata]');
      const btn = form.querySelector('button[type=submit]');
      if (!gonder) return kapat(true);
      hataEl.classList.add('gizli');
      btn.disabled = true;
      try { kapat(await gonder(form)); } catch (err) { hataEl.textContent = err.message; hataEl.classList.remove('gizli'); btn.disabled = false; }
    });
    hazir?.(form, kapat);
    (form.querySelector('input:not([disabled]), select, textarea') || form.querySelector('button[type=submit]') || form.querySelector('button'))?.focus();
  });
}

export const formVerisi = (form) => Object.fromEntries(new FormData(form).entries());

export function rozet(metin, renk = 'gri') {
  return `<span class="rozet ${renk}">${esc(metin)}</span>`;
}

// ---------- Ortak etiketler ----------
export const ETIKET = {
  kanal: { telefon: 'Telefon', whatsapp: 'WhatsApp', yuz_yuze: 'Yüz yüze', eposta: 'E-posta', sms: 'SMS', diger: 'Diğer' },
  talepDurum: { acik: 'Açık', islemde: 'İşlemde', cozuldu: 'Çözüldü', iptal: 'İptal' },
  talepDurumRenk: { acik: 'altin', islemde: 'mavi', cozuldu: 'yesil', iptal: 'gri' },
  oncelik: { dusuk: 'Düşük', normal: 'Normal', yuksek: 'Yüksek' },
  oncelikRenk: { dusuk: 'gri', normal: 'mavi', yuksek: 'kirmizi' },
  odemeTuru: { pesin: 'Peşin', taksit: 'Taksitli', albaraka: 'Albaraka' },
  odemeDurum: { odendi: 'Ödendi', kismi: 'Kısmi ödeme', bekliyor: 'Ödeme bekliyor' },
  odemeRenk: { odendi: 'yesil', kismi: 'altin', bekliyor: 'kirmizi' },
  kayitDurum: { on_kayit: 'Ön kayıt', kesin: 'Kesin kayıt', iptal: 'İptal' },
  vize: { bekliyor: 'Vize bekliyor', basvuruldu: 'Vize başvuruldu', onaylandi: 'Vize onaylı', reddedildi: 'Vize reddedildi' },
  vizeRenk: { bekliyor: 'gri', basvuruldu: 'altin', onaylandi: 'yesil', reddedildi: 'kirmizi' },
  nusuk: { bekliyor: 'Nusuk bekliyor', kayitli: 'Nusuk kayıtlı', hatali: 'Nusuk hatalı' },
  albaraka: { hazirlaniyor: 'Belge hazırlanıyor', belge_teslim: 'Belge teslim edildi', basvuru: 'Bankaya başvuruldu', degerlendirme: 'Bankada değerlendirmede', onaylandi: 'Banka onayladı', odeme_bekleniyor: 'Ödeme bekleniyor', tamamlandi: 'Tamamlandı', red: 'Reddedildi' },
  mesajDurum: { taslak: 'Taslak', gonderildi: 'Gönderildi', iptal: 'İptal' },
  cinsiyet: { E: 'Erkek', K: 'Kadın' },
};
