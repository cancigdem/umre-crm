// ============================================================
//  OPERASYON › UYARILAR — turdaki tüm eksikler tek listede
//  Kritik: hemen ilgilenilmeli · Uyarı: yakında sorun olur · Bilgi: takip için
//  Tur yaklaştıkça uyarılar kendiliğinden kritikleşir.
// ============================================================
import { api, esc, ikon, rozet } from '../ortak.js';

const durum = { seviye: 'tum', kategori: 'tum', gorunum: 'konu' };
const SEVIYE = { kritik: ['Kritik', 'kirmizi'], uyari: ['Uyarı', 'altin'], bilgi: ['Bilgi', 'gri'] };
const KATEGORI_IKON = { Evrak: 'evrak', Pasaport: 'pasaport', Vize: 'kalkan', Nusuk: 'kalkan', Ödeme: 'finans', Uçuş: 'ucak', Oda: 'yatak', Konaklama: 'yatak', Kafile: 'otobus', Otobüs: 'otobus', Kayıt: 'yolcu', İletişim: 'mesaj' };

function govde(v) {
  let l = v.uyarilar;
  if (durum.seviye !== 'tum') l = l.filter((u) => u.seviye === durum.seviye);
  const kategoriler = [...new Set(v.uyarilar.map((u) => u.kategori))];
  if (durum.kategori !== 'tum') l = l.filter((u) => u.kategori === durum.kategori);
  const say = (fn) => v.uyarilar.filter(fn).length;
  const satir = (u) => `<a class="uyari-satir" href="${esc(u.adres)}">${rozet(...SEVIYE[u.seviye])}
      <span class="us-ikon">${ikon(KATEGORI_IKON[u.kategori] || 'uyari', 16, 2)}</span>
      <span class="us-metin">${u.yolcu ? `<b>${esc(u.yolcu.ad_soyad)}</b> · ` : '<b>Tur geneli</b> · '}${esc(u.mesaj)}</span>
      <span class="us-git">Git ›</span></a>`;
  let liste;
  if (durum.gorunum === 'yolcu') {
    const gruplar = new Map();
    for (const u of l) { const k = u.yolcu?.ad_soyad || 'Tur geneli'; if (!gruplar.has(k)) gruplar.set(k, []); gruplar.get(k).push(u); }
    liste = [...gruplar].map(([ad, us]) => `<section class="uyari-grup"><h3>${esc(ad)} <span class="soluk">(${us.length})</span></h3>${us.map(satir).join('')}</section>`).join('');
  } else {
    liste = kategoriler.filter((k) => l.some((u) => u.kategori === k))
      .map((k) => `<section class="uyari-grup"><h3>${ikon(KATEGORI_IKON[k] || 'uyari', 16, 2)} ${esc(k)} <span class="soluk">(${l.filter((u) => u.kategori === k).length})</span></h3>${l.filter((u) => u.kategori === k).map(satir).join('')}</section>`).join('');
  }
  return `
    <div class="kart uyari-ozet">
      <div><h2>${v.gecmis ? 'Bu tur tamamlandı' : v.kalan_gun > 0 ? `Harekete ${v.kalan_gun} gün kaldı` : v.kalan_gun === 0 ? 'Hareket bugün' : 'Tur devam ediyor'}</h2>
        <p class="soluk">Hareket tarihi yaklaştıkça uyarılar kendiliğinden kritik seviyeye çıkar.</p></div>
      <div class="secimler">${[['tum', `Tümü (${v.uyarilar.length})`], ['kritik', `Kritik (${say((u) => u.seviye === 'kritik')})`], ['uyari', `Uyarı (${say((u) => u.seviye === 'uyari')})`], ['bilgi', `Bilgi (${say((u) => u.seviye === 'bilgi')})`]]
        .map(([x, a]) => `<button class="secim ${durum.seviye === x ? 'aktif' : ''}" data-seviye="${x}">${a}</button>`).join('')}</div>
    </div>
    ${v.uyarilar.length ? `<div class="kart">
      <div class="filtre">
        <select data-kategori aria-label="Konu"><option value="tum">Tüm konular</option>${kategoriler.map((k) => `<option ${k === durum.kategori ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
        <select data-gorunum aria-label="Görünüm"><option value="konu" ${durum.gorunum === 'konu' ? 'selected' : ''}>Konuya göre grupla</option><option value="yolcu" ${durum.gorunum === 'yolcu' ? 'selected' : ''}>Yolcuya göre grupla</option></select>
      </div>
      <div class="uyari-govde">${liste || '<div class="bos"><p>Bu filtrede uyarı yok.</p></div>'}</div></div>`
    : `<div class="kart"><div class="bos">${ikon('kalkan', 34)}<h2>${v.gecmis ? 'Geçmiş tur' : 'Eksik görünmüyor'}</h2><p>${v.gecmis ? 'Tamamlanan turlar için uyarı üretilmez.' : 'Evrak, pasaport, vize, Nusuk, ödeme, uçuş ve odalama tamam.'}</p></div></div>`}`;
}

export async function sayfa({ tur }) {
  const v = await api(`/api/turlar/${tur.id}/uyarilar`);
  if (durum.kategori !== 'tum' && !v.uyarilar.some((u) => u.kategori === durum.kategori)) durum.kategori = 'tum';
  return {
    baslik: `${tur.ad} · Uyarılar`,
    html: `<div class="dikey" data-uyari>${govde(v)}</div>`,
    sonra: (el) => {
      const yerel = () => { el.querySelector('[data-uyari]').innerHTML = govde(v); };
      el.addEventListener('click', (e) => { const s = e.target.closest('[data-seviye]'); if (s) { durum.seviye = s.dataset.seviye; yerel(); } });
      el.addEventListener('change', (e) => {
        if (e.target.matches('[data-kategori]')) { durum.kategori = e.target.value; yerel(); }
        if (e.target.matches('[data-gorunum]')) { durum.gorunum = e.target.value; yerel(); }
      });
    },
  };
}
