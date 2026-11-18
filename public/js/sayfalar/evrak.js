// ============================================================
//  OPERASYON › EVRAK · VİZE · NUSUK
//  Satırlar yolcular, sütunlar evrak türleri. Durum doğrudan hücreden değişir; toplu işaretleme yapılır.
// ============================================================
import { api, esc, ikon, trTarih, rozet, toast, modalAc, hataGoster, formVerisi, bugun } from '../ortak.js';
import { xlsxOlustur, dosyaIndir, dosyaAdi } from '../disa-aktar.js';

const durum = { filtre: 'eksik', ara: '', secili: new Set() };
const VIZE_RENK = { bekliyor: 'gri', basvuruldu: 'altin', onaylandi: 'yesil', reddedildi: 'kirmizi' };
const NUSUK_RENK = { bekliyor: 'gri', kayitli: 'yesil', hatali: 'kirmizi' };
const kisaAd = (ad) => ad.split(' (')[0];

function eksikMi(k, v) {
  return v.turler.some((t) => t.zorunlu && ['eksik', 'red'].includes(k.evrak[t.kod]?.durum)) || k.vize.vize_durum !== 'onaylandi' || k.vize.nusuk_durum !== 'kayitli' || !!k.pasaport_uyari;
}

function tabloHtml(v) {
  let l = v.kayitlar;
  if (durum.filtre === 'eksik') l = l.filter((k) => eksikMi(k, v));
  if (durum.filtre === 'vize') l = l.filter((k) => k.vize.vize_durum !== 'onaylandi');
  if (durum.filtre === 'nusuk') l = l.filter((k) => k.vize.nusuk_durum !== 'kayitli');
  if (durum.ara) { const a = durum.ara.toLocaleLowerCase('tr-TR'); l = l.filter((k) => k.ad_soyad.toLocaleLowerCase('tr-TR').includes(a)); }
  const toplam = v.kayitlar.length;
  const tamam = (kod) => v.kayitlar.filter((k) => k.evrak[kod]?.durum === 'kontrol').length;
  const ozet = v.turler.map((t) => { const n = tamam(t.kod); return rozet(`${kisaAd(t.ad)} ${n}/${toplam}`, n === toplam ? 'yesil' : 'gri'); }).join('')
    + rozet(`Vize ${v.kayitlar.filter((k) => k.vize.vize_durum === 'onaylandi').length}/${toplam}`, 'mavi')
    + rozet(`Nusuk ${v.kayitlar.filter((k) => k.vize.nusuk_durum === 'kayitli').length}/${toplam}`, 'mavi');
  const n = durum.secili.size;
  const B = bugun();
  return `<div class="kart">
    <div class="kart-bas"><div class="rozetler">${ozet}</div>
      <div class="eylemler">${v.tur.evrak_son_teslim ? `<span class="${v.tur.evrak_son_teslim < B ? 'kirmizi-yazi' : 'soluk'}">Evrak son teslim: ${trTarih(v.tur.evrak_son_teslim)}</span>` : ''}
        <button class="dugme kucuk" data-is="excel">${ikon('rapor', 14)}Excel</button></div></div>
    <div class="filtre">
      <input type="search" data-ara value="${esc(durum.ara)}" placeholder="Yolcu ara" aria-label="Yolcu ara">
      <select data-filtre aria-label="Filtre">${[['eksik', 'Eksiği olanlar'], ['vize', 'Vizesi onaylanmamış'], ['nusuk', 'Nusuk kaydı olmayan'], ['tum', `Tümü (${toplam})`]].map(([x, a]) => `<option value="${x}" ${x === durum.filtre ? 'selected' : ''}>${a}</option>`).join('')}</select>
    </div>
    <div class="toplu-cubuk ${n ? '' : 'gizli'}"><b>${n}</b> yolcu seçildi ·
      <select data-toplu-alan aria-label="Neyi güncelle">${v.turler.map((t) => `<option value="evrak:${t.kod}">${esc(kisaAd(t.ad))}</option>`).join('')}<option value="vize">Vize</option><option value="nusuk">Nusuk</option></select>
      <button class="dugme kucuk ana-dugme" data-is="toplu">Durumu belirle…</button></div>
    <div class="tablo-kap"><table class="tablo evrak-tablo"><thead><tr><th class="sec-hucre"><input type="checkbox" data-tumu aria-label="Tümünü seç"></th><th>Yolcu</th>
      ${v.turler.map((t) => `<th title="${esc(t.ad)}">${esc(kisaAd(t.ad))}${t.zorunlu ? '' : ' <small>(isteğe bağlı)</small>'}</th>`).join('')}<th>Vize</th><th>Nusuk</th></tr></thead><tbody>
    ${l.map((k) => `<tr><td class="sec-hucre"><input type="checkbox" data-sec="${k.id}" ${durum.secili.has(k.id) ? 'checked' : ''} aria-label="${esc(k.ad_soyad)} seç"></td>
      <td><a class="ad-link" href="#/yolcu/${k.yolcu_id}">${esc(k.ad_soyad)}</a>${k.pasaport_uyari ? `<small class="blok kirmizi-yazi">${esc(k.pasaport_uyari)}</small>` : ''}</td>
      ${v.turler.map((t) => { const e = k.evrak[t.kod]; return `<td><select class="evrak-sec d-${e?.durum || 'eksik'}" data-evrak="${e?.id}" aria-label="${esc(k.ad_soyad)} ${esc(kisaAd(t.ad))}" title="${esc(e?.aciklama || '')}">
          ${Object.entries(v.evrak_durum).map(([x, a]) => `<option value="${x}" ${x === e?.durum ? 'selected' : ''}>${a}</option>`).join('')}</select>${e?.durum === 'red' && e.aciklama ? `<small class="blok kirmizi-yazi">${esc(e.aciklama)}</small>` : ''}</td>`; }).join('')}
      <td><button class="rozet-dugme" data-vize="${k.id}">${rozet(v.vize_durum[k.vize.vize_durum || 'bekliyor'], VIZE_RENK[k.vize.vize_durum || 'bekliyor'])}</button>${k.vize.vize_onay_tarihi ? `<small class="blok soluk">${trTarih(k.vize.vize_onay_tarihi)}</small>` : ''}</td>
      <td><button class="rozet-dugme" data-vize="${k.id}">${rozet(v.nusuk_durum[k.vize.nusuk_durum || 'bekliyor'], NUSUK_RENK[k.vize.nusuk_durum || 'bekliyor'])}</button></td></tr>`).join('')
      || `<tr><td colspan="${v.turler.length + 4}"><div class="bos">${ikon('kalkan', 26)}<p>${toplam ? 'Bu filtrede eksiği olan yolcu yok.' : 'Bu tura kayıtlı yolcu yok.'}</p></div></td></tr>`}
    </tbody></table></div></div>`;
}

const vizeFormu = (v, k) => {
  const x = k.vize;
  return `<div class="form">
    <fieldset class="grup"><legend>Vize</legend>
      <div class="satir uc"><label class="alan"><span>Durum</span><select name="vize_durum">${Object.entries(v.vize_durum).map(([d, a]) => `<option value="${d}" ${d === (x.vize_durum || 'bekliyor') ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label class="alan"><span>Başvuru tarihi</span><input type="date" name="vize_basvuru_tarihi" value="${esc(x.vize_basvuru_tarihi)}" max="${bugun()}"></label>
        <label class="alan"><span>Onay tarihi</span><input type="date" name="vize_onay_tarihi" value="${esc(x.vize_onay_tarihi)}" max="${bugun()}"></label></div>
      <label class="alan"><span>Vize numarası</span><input type="text" name="vize_no" placeholder="${x.vize_no_maske ? `Kayıtlı: ${esc(x.vize_no_maske)} — değiştirmek için yazın` : 'İsteğe bağlı'}" maxlength="20" autocomplete="off"><small>Şifreli saklanır, ekranda maskeli görünür.</small></label>
    </fieldset>
    <fieldset class="grup"><legend>Nusuk</legend>
      <div class="satir"><label class="alan"><span>Durum</span><select name="nusuk_durum">${Object.entries(v.nusuk_durum).map(([d, a]) => `<option value="${d}" ${d === (x.nusuk_durum || 'bekliyor') ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label class="alan"><span>Kayıt tarihi</span><input type="date" name="nusuk_tarih" value="${esc(x.nusuk_tarih)}" max="${bugun()}"></label></div>
    </fieldset>
    <label class="alan"><span>Not</span><input type="text" name="aciklama" value="${esc(x.aciklama)}" maxlength="300" placeholder="Nusuk hatalıysa nedeni zorunlu"></label></div>`;
};

function topluFormu(v, alan) {
  if (alan.startsWith('evrak:')) {
    const t = v.turler.find((x) => `evrak:${x.kod}` === alan);
    return { baslik: `${kisaAd(t.ad)} · toplu`, icerik: `<div class="form"><label class="alan"><span>Yeni durum</span><select name="durum">${Object.entries(v.evrak_durum).map(([d, a]) => `<option value="${d}" ${d === 'kontrol' ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <label class="alan"><span>Not (reddedildi ise zorunlu)</span><input type="text" name="aciklama" maxlength="300"></label></div>`,
      gonder: (f, idler) => api(`/api/turlar/${v.tur.id}/evrak-toplu`, { yontem: 'POST', govde: { ...formVerisi(f), evrak_kodu: t.kod, kayit_idler: idler } }) };
  }
  const vize = alan === 'vize';
  return { baslik: `${vize ? 'Vize' : 'Nusuk'} · toplu`, icerik: `<div class="form"><label class="alan"><span>Yeni durum</span><select name="durum">${Object.entries(vize ? v.vize_durum : v.nusuk_durum).map(([d, a]) => `<option value="${d}">${a}</option>`).join('')}</select></label>
      ${vize ? `<div class="satir"><label class="alan"><span>Başvuru tarihi</span><input type="date" name="basvuru_tarihi" value="${bugun()}" max="${bugun()}"></label>
        <label class="alan"><span>Onay tarihi</span><input type="date" name="onay_tarihi" max="${bugun()}"></label></div>`
      : `<label class="alan"><span>Kayıt tarihi</span><input type="date" name="tarih" value="${bugun()}" max="${bugun()}"></label><label class="alan"><span>Not (hatalı ise zorunlu)</span><input type="text" name="aciklama" maxlength="300"></label>`}</div>`,
    gonder: (f, idler) => api(`/api/turlar/${v.tur.id}/vize-toplu`, { yontem: 'POST', govde: { ...formVerisi(f), alan, kayit_idler: idler } }) };
}

export async function sayfa({ tur }) {
  const v = await api(`/api/turlar/${tur.id}/evrak`);
  durum.secili = new Set([...durum.secili].filter((x) => v.kayitlar.some((k) => k.id === x)));
  return {
    baslik: `${tur.ad} · Evrak`,
    html: `<div data-evrak>${tabloHtml(v)}</div>`,
    sonra: (el, yenile) => {
      const yerel = () => { const odak = document.activeElement?.matches?.('[data-ara]'); el.querySelector('[data-evrak]').innerHTML = tabloHtml(v); if (odak) { const i = el.querySelector('[data-ara]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); } };
      el.addEventListener('input', (e) => { if (e.target.matches('[data-ara]')) { durum.ara = e.target.value.trim(); yerel(); } });
      el.addEventListener('change', async (e) => {
        const t = e.target;
        try {
          if (t.matches('[data-filtre]')) { durum.filtre = t.value; return yerel(); }
          if (t.matches('[data-tumu]')) { el.querySelectorAll('[data-sec]').forEach((c) => (t.checked ? durum.secili.add(Number(c.dataset.sec)) : durum.secili.delete(Number(c.dataset.sec)))); return yerel(); }
          if (t.matches('[data-sec]')) { if (t.checked) durum.secili.add(Number(t.dataset.sec)); else durum.secili.delete(Number(t.dataset.sec)); return yerel(); }
          if (t.matches('[data-evrak]')) {
            let aciklama = null;
            if (t.value === 'red') {
              aciklama = await modalAc({ baslik: 'Evrak reddedildi', icerik: '<label class="alan"><span>Ret nedeni *</span><input type="text" name="neden" required maxlength="300" placeholder="Ör. Fotoğraf arka planı beyaz değil"></label>',
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }], gonder: async (f) => { if (!f.elements.neden.value.trim()) throw new Error('Neden yazın'); return f.elements.neden.value; } });
              if (!aciklama) return yenile();
            }
            await api(`/api/evraklar/${t.dataset.evrak}`, { yontem: 'PUT', govde: { durum: t.value, aciklama } });
            toast('Evrak durumu güncellendi'); yenile();
          }
        } catch (err) { hataGoster(err); yenile(); }
      });
      el.addEventListener('click', async (e) => {
        try {
          const vb = e.target.closest('[data-vize]');
          if (vb) {
            const k = v.kayitlar.find((x) => x.id === Number(vb.dataset.vize));
            const r = await modalAc({ baslik: `${k.ad_soyad} · Vize ve Nusuk`, genis: true, icerik: vizeFormu(v, k),
              dugmeler: [{ ad: 'Vazgeç', deger: null }, ...(k.vize.vize_no_maske ? [{ ad: 'Vize no göster', deger: 'goster' }] : []), { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
              gonder: (f) => api(`/api/tur-kayitlari/${k.id}/vize-nusuk`, { yontem: 'PUT', govde: formVerisi(f) }) });
            if (r === 'goster') { const x = await api(`/api/tur-kayitlari/${k.id}/vize-no`, { yontem: 'POST' }); await modalAc({ baslik: 'Vize numarası', icerik: `<div class="gizli-deger">${esc(x.vize_no)}</div><small class="soluk">Bu görüntüleme kayıt altına alındı.</small>` }); return; }
            if (r) { toast('Vize / Nusuk güncellendi'); yenile(); }
            return;
          }
          const b = e.target.closest('[data-is]');
          if (b?.dataset.is === 'toplu') {
            const f = topluFormu(v, el.querySelector('[data-toplu-alan]').value);
            const r = await modalAc({ baslik: `${f.baslik} (${durum.secili.size} yolcu)`, icerik: f.icerik, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Uygula', gonder: true, sinif: 'ana-dugme' }], gonder: (form) => f.gonder(form, [...durum.secili]) });
            if (r) { durum.secili.clear(); toast(`${r.guncellenen} yolcu güncellendi`); yenile(); }
          }
          if (b?.dataset.is === 'excel') {
            const satirlar = v.kayitlar.map((k) => [k.ad_soyad, k.kayit_no, ...v.turler.map((t) => v.evrak_durum[k.evrak[t.kod]?.durum || 'eksik']), v.vize_durum[k.vize.vize_durum || 'bekliyor'], v.nusuk_durum[k.vize.nusuk_durum || 'bekliyor'], k.pasaport_uyari || '']);
            dosyaIndir(xlsxOlustur([{ ad: 'Evrak durumu', ustBilgi: [`Evrak, vize ve Nusuk durumu · ${v.tur.ad}`, `Oluşturma: ${trTarih(bugun())}`], basliklar: ['Yolcu', 'Kayıt no', ...v.turler.map((t) => kisaAd(t.ad)), 'Vize', 'Nusuk', 'Pasaport uyarısı'], satirlar }]), `Evrak-${dosyaAdi(v.tur.ad)}.xlsx`);
          }
        } catch (err) { hataGoster(err); }
      });
    },
  };
}
