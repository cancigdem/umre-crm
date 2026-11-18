// ============================================================
//  MESAJLAR — taslaklar, elle gönderim, anket sonuçları, şablonlar
//  Gerçek WhatsApp/SMS bağlantısı yoktur: "WhatsApp'ta aç" personelin kendi WhatsApp'ını
//  hazır metinle açar; personel gönderir ve "Gönderildi" olarak işaretler.
// ============================================================
import { D, api, esc, ikon, trTarih, trZaman, rozet, toast, modalAc, hataGoster, formVerisi } from '../ortak.js';

const BOLUMLER = [['taslak', 'Gönderilecekler'], ['yaklasan', 'Yaklaşanlar'], ['gonderildi', 'Gönderilenler'], ['iptal', 'İptal edilenler'], ['anket', 'Anket sonuçları'], ['sablon', 'Şablonlar']];
const KANAL_IKON = { whatsapp: 'mesaj', sms: 'mesaj', eposta: 'evrak' };
const filtre = { tur: 'tum' };

/** Türkiye numarasını uluslararası biçime çevirir: 0532 123 45 67 → 905321234567 */
export function uluslararasi(tel) {
  const d = String(tel || '').replace(/\D/g, '');
  if (String(tel).trim().startsWith('+')) return d;
  if (d.length === 11 && d.startsWith('0')) return `90${d.slice(1)}`;
  if (d.length === 10) return `90${d}`;
  return d;
}
export function gonderimAdresi(m) {
  if (m.kanal === 'whatsapp' && m.telefon) return { ad: "WhatsApp'ta aç", url: `https://wa.me/${uluslararasi(m.telefon)}?text=${encodeURIComponent(m.metin)}` };
  if (m.kanal === 'sms' && m.telefon) return { ad: 'SMS uygulamasında aç', url: `sms:+${uluslararasi(m.telefon)}?&body=${encodeURIComponent(m.metin)}` };
  if (m.kanal === 'eposta' && m.eposta) return { ad: 'E-postada aç', url: `mailto:${encodeURIComponent(m.eposta)}?subject=${encodeURIComponent(m.sablon_ad || 'Bilgilendirme')}&body=${encodeURIComponent(m.metin)}` };
  return null;
}

function taslakKarti(m, kanallar) {
  const adres = gonderimAdresi(m);
  return `<article class="mesaj-kart" data-mesaj="${m.id}">
    <header><a class="ad-link" href="#/yolcu/${m.yolcu_id}">${esc(m.ad_soyad)}</a>
      <span class="soluk">${esc(m.tur_ad || '')}</span>${rozet(m.sablon_ad || 'Duyuru', 'mavi')}
      <span class="sag-uc soluk">${trZaman(m.planlanan)}</span></header>
    <div class="mesaj-metin">${esc(m.metin)}</div>
    ${m.iletisim_izni ? '' : '<div class="bilgi-kutu kirmizi">Yolcunun mesaj izni kaldırılmış. Bu mesaj gönderilmemeli; iptal edin.</div>'}
    <footer>
      <select data-kanal="${m.id}" aria-label="Kanal">${Object.entries(kanallar).map(([k, a]) => `<option value="${k}" ${k === m.kanal ? 'selected' : ''}>${a}</option>`).join('')}</select>
      <span class="soluk kucuk-yazi">${esc(m.kanal === 'eposta' ? m.eposta || 'e-posta yok' : m.telefon || 'telefon yok')}</span>
      <span class="eylemler sag-uc">
        ${adres && m.iletisim_izni ? `<a class="dugme kucuk altin" href="${esc(adres.url)}" target="_blank" rel="noopener noreferrer" data-acildi="${m.id}">${ikon(KANAL_IKON[m.kanal], 14, 2)}${adres.ad}</a>` : ''}
        <button class="dugme kucuk" data-is="kopyala" data-id="${m.id}">Kopyala</button>
        <button class="dugme kucuk" data-is="duzenle" data-id="${m.id}">Düzenle</button>
        ${m.iletisim_izni ? `<button class="dugme kucuk ana-dugme" data-is="gonderildi" data-id="${m.id}">Gönderildi ✓</button>` : ''}
        <button class="dugme kucuk tehlike" data-is="iptal" data-id="${m.id}">İptal</button></span>
    </footer></article>`;
}

async function mesajBolumu(bolum, turler) {
  const q = new URLSearchParams({ durum: bolum === 'yaklasan' ? 'taslak' : bolum, ...(filtre.tur !== 'tum' ? { tur: filtre.tur } : {}) });
  const v = await api(`/api/mesajlar?${q}`);
  let govde;
  if (bolum === 'taslak') {
    govde = v.satirlar.map((m) => taslakKarti(m, v.kanallar)).join('') || `<div class="kart"><div class="bos">${ikon('kalkan', 28)}<p>Gönderilmeyi bekleyen mesaj yok.</p><small class="soluk">Yaklaşan otomatik mesajları “Yaklaşanlar” sekmesinde görebilirsiniz.</small></div></div>`;
  } else if (bolum === 'yaklasan') {
    govde = `<div class="kart"><div class="kart-bas"><h2>Önümüzdeki 14 gün</h2><span class="soluk">Zamanı gelince taslak olarak “Gönderilecekler”e düşer</span></div>
      <div class="tablo-kap"><table class="tablo"><thead><tr><th>Tarih</th><th>Yolcu</th><th>Mesaj</th><th class="mobil-gizle">Tur</th><th>Kanal</th></tr></thead><tbody>
      ${v.yaklasan.map((y) => `<tr><td>${trZaman(y.planlanan)}</td><td>${esc(y.ad_soyad)}</td><td>${esc(y.sablon)}</td><td class="mobil-gizle soluk">${esc(y.tur_ad)}</td><td>${esc(v.kanallar[y.kanal] || '—')}</td></tr>`).join('')
        || '<tr><td colspan="5" class="soluk">Önümüzdeki 14 günde planlanan otomatik mesaj yok.</td></tr>'}</tbody></table></div></div>`;
  } else {
    govde = `<div class="kart"><div class="tablo-kap"><table class="tablo"><thead><tr><th>Yolcu</th><th>Mesaj</th><th class="mobil-gizle">Kanal</th><th>${bolum === 'gonderildi' ? 'Gönderen / zaman' : 'Planlanan'}</th></tr></thead><tbody>
      ${v.satirlar.map((m) => `<tr><td><a class="ad-link" href="#/yolcu/${m.yolcu_id}">${esc(m.ad_soyad)}</a><small class="blok soluk">${esc(m.tur_ad || '')}</small></td>
        <td><b>${esc(m.sablon_ad || 'Duyuru')}</b><small class="blok soluk mesaj-ozet">${esc(m.metin)}</small></td><td class="mobil-gizle">${esc(v.kanallar[m.kanal])}${m.gonderim_yolu === 'manuel' ? '<small class="blok soluk">elle</small>' : ''}</td>
        <td>${bolum === 'gonderildi' ? `${esc(m.gonderen || '')}<small class="blok soluk">${trZaman(m.gonderim_zamani)}</small>` : trZaman(m.planlanan)}</td></tr>`).join('')
        || '<tr><td colspan="4" class="soluk">Kayıt yok.</td></tr>'}</tbody></table></div></div>`;
  }
  return { v, html: govde };
}

async function anketBolumu() {
  const v = await api(`/api/anketler${filtre.tur !== 'tum' ? `?tur=${filtre.tur}` : ''}`);
  const o = v.ozet;
  const enCok = Math.max(1, ...o.dagilim);
  const yildiz = (p) => `<span class="yildiz" aria-label="${p} / 5">${'★'.repeat(p)}<span class="soluk">${'★'.repeat(5 - p)}</span></span>`;
  return { html: `
    <section class="izgara dort">
      <div class="kart kpi"><span>Anket gönderilen</span><b>${o.gonderilen}</b></div>
      <div class="kart kpi"><span>Yanıt</span><b>${o.yanit}${o.gonderilen ? ` <small class="soluk">%${Math.round((o.yanit / o.gonderilen) * 100)}</small>` : ''}</b></div>
      <div class="kart kpi altin"><span>Ortalama puan</span><b>${o.ortalama ?? '—'}${o.ortalama ? ' / 5' : ''}</b></div>
      <div class="kart kpi"><span>Aranacak (1–3 puan)</span><b class="${o.aranacak ? 'kirmizi-yazi' : ''}">${o.aranacak}</b></div>
    </section>
    ${o.yanit ? `<div class="kart kart-ic"><h2>Puan dağılımı</h2><div class="dagilim">${[5, 4, 3, 2, 1].map((p) => `<div><span>${p} ★</span><div class="dagilim-cubuk"><i class="d${Math.round((o.dagilim[p - 1] / enCok) * 10) * 10}"></i></div><b>${o.dagilim[p - 1]}</b></div>`).join('')}</div></div>` : ''}
    <div class="kart"><div class="tablo-kap"><table class="tablo"><thead><tr><th>Yolcu</th><th>Puan</th><th>Düşünce ve öneri</th><th>Takip</th></tr></thead><tbody>
    ${v.satirlar.map((a) => `<tr><td><a class="ad-link" href="#/yolcu/${a.yolcu_id}">${esc(a.ad_soyad)}</a><small class="blok soluk">${esc(a.tur_ad)}</small></td>
      <td>${a.puan ? yildiz(a.puan) : '<span class="soluk">Yanıt bekleniyor</span>'}${a.yanit_zamani ? `<small class="blok soluk">${trZaman(a.yanit_zamani)}</small>` : ''}</td>
      <td>${a.yorum ? `<p class="anket-yorum">${esc(a.yorum)}</p>` : ''}${a.oneri ? `<small class="blok soluk">Öneri: ${esc(a.oneri)}</small>` : ''}</td>
      <td>${a.takip_durumu === 'aranacak' ? `${rozet('Aranacak', 'kirmizi')} <button class="dugme kucuk" data-is="arandi" data-id="${a.id}">Arandı</button>${a.telefon ? `<small class="blok"><a href="tel:${esc(a.telefon.replace(/\s/g, ''))}">${esc(a.telefon)}</a></small>` : ''}` : a.takip_durumu === 'arandi' ? rozet('Arandı', 'yesil') : ''}</td></tr>`).join('')
      || '<tr><td colspan="4" class="soluk">Henüz anket gönderilmedi. Anket bağlantısı dönüşten 3 gün sonraki mesajla gider.</td></tr>'}
    </tbody></table></div></div>` };
}

async function sablonBolumu() {
  const v = await api('/api/mesaj-sablonlari');
  const yonetici = D.kullanici.rol === 'yonetici';
  return { v, html: `<div class="bilgi-kutu yesil">Kullanılabilecek yer tutucular: ${v.yer_tutucular.map((y) => `<span class="kod">{${y}}</span>`).join(' ')}. Google yorum bağlantısı Ayarlar › Genel'den girilir; boşsa o cümle mesajdan çıkarılır.</div>
    ${v.satirlar.map((s) => `<div class="kart kart-ic"><div class="zc-bas"><h2>${esc(s.ad)}</h2>${s.aktif ? rozet('Aktif', 'yesil') : rozet('Kapalı', 'gri')}</div>
      <div class="mesaj-metin">${esc(s.metin)}</div>${yonetici ? `<div><button class="dugme kucuk" data-is="sablon" data-kod="${esc(s.kod)}">Düzenle</button></div>` : ''}</div>`).join('')}
    <p class="soluk">Dönüş sonrası yalnızca 1. gün (teşekkür) ve 3. gün (anket + yorum daveti) mesajı vardır.</p>` };
}

export async function sayfa({ param }) {
  const bolum = BOLUMLER.some(([k]) => k === param[0]) ? param[0] : 'taslak';
  const [durum, turlar] = await Promise.all([api('/api/mesaj-durumu'), api('/api/turlar/ozet')]);
  const b = bolum === 'anket' ? await anketBolumu() : bolum === 'sablon' ? await sablonBolumu() : await mesajBolumu(bolum);
  const sayi = b.v?.sayilar;
  return {
    baslik: 'Mesajlar',
    html: `<div class="sayfa-bas"><div><h1>Mesajlar</h1><p>Otomatik mesajlar taslak olarak hazırlanır; gönderimi personel yapar.</p></div>
        <div class="eylemler"><button class="dugme" data-is="kontrol">${ikon('saat', 15)}Şimdi kontrol et</button><button class="dugme ana-dugme" data-is="duyuru">${ikon('arti', 15, 2)}Tura duyuru</button></div></div>
      <div class="bilgi-kutu">${ikon('uyari', 15, 2)} ${esc(durum.aciklama)}</div>
      <nav class="ic-sekmeler">${BOLUMLER.map(([k, a]) => `<a href="#/mesajlar/${k}" class="${k === bolum ? 'aktif' : ''}">${a}${sayi && sayi[k] && k === 'taslak' ? ` <span class="sayi">${sayi[k]}</span>` : ''}</a>`).join('')}</nav>
      ${['taslak', 'gonderildi', 'iptal', 'anket'].includes(bolum) ? `<div class="filtre-satir"><select data-tur aria-label="Tur"><option value="tum">Tüm turlar</option>${turlar.turlar.map((t) => `<option value="${t.id}" ${String(t.id) === filtre.tur ? 'selected' : ''}>${esc(t.ad)}</option>`).join('')}</select></div>` : ''}
      <div class="dikey">${b.html}</div>`,
    sonra: (el, yenile) => {
      el.querySelector('[data-tur]')?.addEventListener('change', (e) => { filtre.tur = e.target.value; yenile(); });
      el.addEventListener('change', async (e) => {
        const k = e.target.closest('[data-kanal]');
        if (!k) return;
        const m = b.v.satirlar.find((x) => x.id === Number(k.dataset.kanal));
        try { await api(`/api/mesajlar/${m.id}`, { yontem: 'PUT', govde: { metin: m.metin, kanal: k.value } }); yenile(); } catch (err) { hataGoster(err); }
      });
      el.addEventListener('click', async (e) => {
        if (e.target.closest('[data-acildi]')) { toast('Mesajı gönderdikten sonra “Gönderildi ✓” ile işaretleyin'); return; }
        const btn = e.target.closest('[data-is]');
        if (!btn) return;
        const m = b.v?.satirlar?.find((x) => x.id === Number(btn.dataset.id));
        try {
          switch (btn.dataset.is) {
            case 'kontrol': { const r = await api('/api/mesajlar/kontrol', { yontem: 'POST' }); toast(`${r.olusan} yeni taslak hazırlandı${r.atlanan_izinsiz ? ` · ${r.atlanan_izinsiz} yolcu mesaj izni olmadığı için atlandı` : ''}`); yenile(); break; }
            case 'kopyala': await navigator.clipboard.writeText(m.metin); toast('Mesaj panoya kopyalandı'); break;
            case 'gonderildi': await api(`/api/mesajlar/${m.id}/gonderildi`, { yontem: 'POST' }); toast('Gönderildi olarak işaretlendi'); yenile(); break;
            case 'iptal': {
              const ok = await modalAc({ baslik: 'Taslağı iptal et', icerik: `<p><b>${esc(m.ad_soyad)}</b> için hazırlanan mesaj iptal edilecek ve tekrar oluşturulmayacak.</p>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'İptal et', deger: true, sinif: 'tehlike' }] });
              if (ok) { await api(`/api/mesajlar/${m.id}/iptal`, { yontem: 'POST' }); toast('Taslak iptal edildi'); yenile(); }
              break;
            }
            case 'duzenle': {
              const r = await modalAc({ baslik: `${m.ad_soyad} · Mesaj`, genis: true, icerik: `<label class="alan"><span>Mesaj metni</span><textarea name="metin" rows="8" maxlength="2000">${esc(m.metin)}</textarea></label>`,
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }], gonder: (f) => api(`/api/mesajlar/${m.id}`, { yontem: 'PUT', govde: { metin: f.elements.metin.value } }) });
              if (r) { toast('Mesaj güncellendi'); yenile(); }
              break;
            }
            case 'duyuru': {
              const r = await modalAc({ baslik: 'Tura duyuru hazırla', genis: true, icerik: `<div class="form">
                  <label class="alan"><span>Tur</span><select name="tur">${turlar.turlar.filter((t) => t.durum !== 'tamamlandi').map((t) => `<option value="${t.id}" ${t.id === D.seciliTur ? 'selected' : ''}>${esc(t.ad)} · ${trTarih(t.baslangic)}</option>`).join('')}</select></label>
                  <label class="alan"><span>Duyuru metni</span><textarea name="metin" rows="6" maxlength="2000" required>Sayın {ad}, {tur} kafilemizle ilgili bilgilendirme: \n\n— {acente}</textarea>
                    <small>{ad}, {tur}, {tarih}, {bulusma}, {acente} yer tutucuları her yolcu için doldurulur.</small></label>
                  <div class="bilgi-kutu yesil">Yalnızca mesaj izni olan yolculara taslak hazırlanır. Taslaklar “Gönderilecekler”de görünür; gönderimi siz yaparsınız.</div></div>`,
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Taslakları hazırla', gonder: true, sinif: 'ana-dugme' }],
                gonder: (f) => { const g = formVerisi(f); return api(`/api/turlar/${g.tur}/duyuru`, { yontem: 'POST', govde: { metin: g.metin } }); } });
              if (r) { toast(`${r.olusan} taslak hazırlandı${r.izinsiz ? ` · ${r.izinsiz} yolcu izinsiz` : ''}${r.iletisimsiz ? ` · ${r.iletisimsiz} yolcunun iletişim bilgisi yok` : ''}`); location.hash = '#/mesajlar/taslak'; yenile(); }
              break;
            }
            case 'arandi': await api(`/api/anketler/${btn.dataset.id}`, { yontem: 'PUT', govde: { takip_durumu: 'arandi' } }); toast('Arandı olarak işaretlendi'); yenile(); break;
            case 'sablon': {
              const s = b.v.satirlar.find((x) => x.kod === btn.dataset.kod);
              const r = await modalAc({ baslik: s.ad, genis: true, icerik: `<div class="form"><label class="alan"><span>Şablon metni</span><textarea name="metin" rows="8" maxlength="2000">${esc(s.metin)}</textarea></label>
                  <label class="onay"><input type="checkbox" name="aktif" ${s.aktif ? 'checked' : ''}> Otomatik taslak hazırlansın</label>
                  ${s.kod === 'donus_anket' ? '<div class="bilgi-kutu">Yorum daveti tarafsız olmalıdır: yalnızca memnun yolculardan ya da belirli bir puanla yorum istenemez (Google kuralları).</div>' : ''}</div>`,
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
                gonder: (f) => api(`/api/mesaj-sablonlari/${s.kod}`, { yontem: 'PUT', govde: { metin: f.elements.metin.value, aktif: f.elements.aktif.checked } }) });
              if (r) { toast('Şablon kaydedildi'); yenile(); }
              break;
            }
          }
        } catch (err) { hataGoster(err); }
      });
    },
  };
}
