// ============================================================
//  YOLCULAR (CRM) — merkezi yolcu listesi, açık talepler, takip edilecek görüşmeler
// ============================================================
import { D, api, esc, ikon, trTarih, rozet, sayiBicim, toast, modalAc, hataGoster, ETIKET, bugun } from '../ortak.js';
import { yolcuFormuAc } from '../yolcu-formu.js';

const durum = { filtre: 'tum', sayfa: 1, ara: '', talepGorunum: 'acik', sadeceBen: false };
const BOLUMLER = [['liste', 'Yolcular', 'yolcu'], ['talepler', 'Talepler', 'talep'], ['takip', 'Takip edilecekler', 'saat']];
const FILTRELER = [['tum', 'Tümü'], ['aktif', 'Aktif / gelecek turu var'], ['gecmis', 'Yalnızca geçmiş tur'], ['tursuz', 'Tura kaydı yok']];

function ustBolum(aktif, sayilar = {}) {
  return `<div class="sayfa-bas"><div><h1>Yolcular (CRM)</h1><p>Yolcu bir kez kaydedilir; tüm turlar ve listeler bu kaydı kullanır.</p></div>
    <div class="eylemler"><button class="dugme altin" data-is="tara">${ikon('pasaport', 16, 2)}Pasaport tara</button><button class="dugme ana-dugme" data-is="yeni">${ikon('arti', 16, 2)}Yeni yolcu</button></div></div>
    <nav class="ic-sekmeler" aria-label="Bölümler">${BOLUMLER.map(([k, ad, ik]) => `<a href="#/yolcular${k === 'liste' ? '' : `/${k}`}" class="${k === aktif ? 'aktif' : ''}">${ikon(ik, 15)}${ad}${sayilar[k] ? ` <span class="sayi">${sayilar[k]}</span>` : ''}</a>`).join('')}</nav>`;
}

// ---------- Liste ----------
async function liste() {
  const q = new URLSearchParams({ sayfa: durum.sayfa, filtre: durum.filtre, ara: durum.ara });
  const v = await api(`/api/yolcular?${q}`);
  const sayfaSayisi = Math.max(1, Math.ceil(v.toplam / v.boyut));
  const satir = (y) => `<tr data-git="${y.id}">
      <td><a class="ad-link" href="#/yolcu/${y.id}">${esc(y.ad_soyad)}</a><small class="kod soluk blok">${esc(y.kayit_no)}</small></td>
      <td class="mobil-gizle">${esc(y.telefon || '—')}</td>
      <td class="kod mobil-gizle">${esc(y.pasaport_maske || '—')}</td>
      <td>${y.son_tur ? `${esc(y.son_tur.ad)}<small class="soluk blok">${trTarih(y.son_tur.baslangic)}</small>` : '<span class="soluk">—</span>'}</td>
      <td class="sag">${y.aktif_tur ? rozet('Aktif tur', 'yesil') : ''} ${y.tur_sayisi > 1 ? rozet(`${y.tur_sayisi} tur`, 'altin') : ''}</td></tr>`;
  return `<div class="kart">
    <form class="filtre" id="yolcu-ara">
      <input type="search" name="ara" value="${esc(durum.ara)}" placeholder="Ad, soyad, telefon, kayıt no veya pasaport no" aria-label="Yolcu ara">
      <select name="filtre" aria-label="Filtre">${FILTRELER.map(([k, ad]) => `<option value="${k}" ${k === durum.filtre ? 'selected' : ''}>${ad}</option>`).join('')}</select>
      <button class="dugme kucuk" type="submit">${ikon('ara', 15, 2)}Ara</button>
    </form>
    <div class="tablo-kap"><table class="tablo tiklanir"><thead><tr><th>Yolcu</th><th class="mobil-gizle">Telefon</th><th class="mobil-gizle">Pasaport</th><th>Son tur</th><th></th></tr></thead>
    <tbody>${v.satirlar.map(satir).join('') || `<tr><td colspan="5"><div class="bos">${durum.ara ? `“${esc(durum.ara)}” için yolcu bulunamadı.` : 'Henüz yolcu yok.'}</div></td></tr>`}</tbody></table></div>
    <div class="sayfalama"><span>${sayiBicim(v.toplam)} yolcu · Sayfa ${v.sayfa} / ${sayfaSayisi}</span><span class="eylemler">
      <button class="dugme kucuk" data-sayfa="${v.sayfa - 1}" ${v.sayfa <= 1 ? 'disabled' : ''}>Önceki</button>
      <button class="dugme kucuk" data-sayfa="${v.sayfa + 1}" ${v.sayfa >= sayfaSayisi ? 'disabled' : ''}>Sonraki</button></span></div>
  </div>`;
}

// ---------- Talepler ----------
async function talepler() {
  const q = new URLSearchParams({ durum: durum.talepGorunum, ...(durum.sadeceBen ? { atanan: 'ben' } : {}) });
  const v = await api(`/api/talepler?${q}`);
  const B = bugun();
  return `<div class="kart">
    <div class="filtre">
      <select id="talep-gorunum" aria-label="Durum"><option value="acik" ${durum.talepGorunum === 'acik' ? 'selected' : ''}>Açık ve işlemdekiler</option><option value="kapali" ${durum.talepGorunum === 'kapali' ? 'selected' : ''}>Kapananlar</option></select>
      <label class="onay"><input type="checkbox" id="talep-ben" ${durum.sadeceBen ? 'checked' : ''}> Yalnızca bana atananlar</label>
    </div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Yolcu</th><th>Talep</th><th>Öncelik</th><th>Son tarih</th><th>Sorumlu</th><th>Durum</th></tr></thead><tbody>
    ${v.satirlar.map((t) => `<tr><td><a class="ad-link" href="#/yolcu/${t.yolcu_id}">${esc(t.ad_soyad)}</a><small class="kod soluk blok">${esc(t.kayit_no)}</small></td>
      <td><b>${esc(t.kategori)}</b><small class="soluk blok">${esc(t.aciklama)}</small></td>
      <td>${rozet(ETIKET.oncelik[t.oncelik], ETIKET.oncelikRenk[t.oncelik])}</td>
      <td class="${t.son_tarih && t.son_tarih < B && ['acik', 'islemde'].includes(t.durum) ? 'gecikti' : ''}">${trTarih(t.son_tarih)}</td>
      <td>${esc(t.atanan_ad || '—')}</td><td>${rozet(ETIKET.talepDurum[t.durum], ETIKET.talepDurumRenk[t.durum])}</td></tr>`).join('')
      || `<tr><td colspan="6"><div class="bos">${ikon('kalkan', 26)}<p>Bu görünümde talep yok.</p></div></td></tr>`}
    </tbody></table></div></div>`;
}

// ---------- Takip edilecek görüşmeler ----------
async function takip() {
  const v = await api('/api/gorusmeler/takip');
  const B = bugun();
  return `<div class="kart"><div class="kart-bas"><h2>Takip tarihi yaklaşan görüşmeler</h2><span class="soluk">Son 14 gün ve önümüzdeki 14 gün</span></div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Takip tarihi</th><th>Yolcu</th><th>Son görüşme</th><th>Kanal</th><th>Görüşen</th></tr></thead><tbody>
    ${v.satirlar.map((g) => `<tr><td class="${g.sonraki_takip < B ? 'gecikti' : g.sonraki_takip === B ? 'bugun' : ''}">${trTarih(g.sonraki_takip)}${g.sonraki_takip === B ? ' · bugün' : ''}</td>
      <td><a class="ad-link" href="#/yolcu/${g.yolcu_id}">${esc(g.ad_soyad)}</a></td>
      <td><b>${esc(g.konu)}</b>${g.ozet ? `<small class="soluk blok">${esc(g.ozet)}</small>` : ''}</td>
      <td>${esc(ETIKET.kanal[g.kanal])}</td><td class="soluk">${esc(g.personel)}</td></tr>`).join('')
      || `<tr><td colspan="5"><div class="bos">${ikon('saat', 26)}<p>Takip tarihi yaklaşan görüşme yok.</p></div></td></tr>`}
    </tbody></table></div></div>`;
}

export async function sayfa({ param }) {
  let bolum = 'liste';
  if (param[0] === 'talepler') bolum = 'talepler';
  else if (param[0] === 'takip') bolum = 'takip';
  else if (param[0] === 'ara') {
    // Üst çubuktaki aramadan gelindi: aramayı uygula, adresi sade listeye çevir (sayfalama bozulmasın)
    try { durum.ara = decodeURIComponent(param[1] || ''); } catch { durum.ara = ''; }
    durum.sayfa = 1; durum.filtre = 'tum';
    history.replaceState(null, '', '#/yolcular');
  }

  const govde = bolum === 'liste' ? await liste() : bolum === 'talepler' ? await talepler() : await takip();
  return {
    baslik: 'Yolcular',
    html: ustBolum(bolum) + govde,
    sonra: (el, yenile) => {
      el.addEventListener('click', async (e) => {
        const yeniBtn = e.target.closest('[data-is=yeni], [data-is=tara]');
        if (yeniBtn) {
          const s = await yolcuFormuAc(null, { tara: yeniBtn.dataset.is === 'tara' });
          if (s) { toast(`Yolcu kaydedildi: ${s.kayit_no}`); location.hash = `#/yolcu/${s.id}`; }
          return;
        }
        const sb = e.target.closest('[data-sayfa]');
        if (sb && !sb.disabled) { durum.sayfa = Number(sb.dataset.sayfa); return yenile(); }
        const tr = e.target.closest('tr[data-git]');
        if (tr && !e.target.closest('a')) location.hash = `#/yolcu/${tr.dataset.git}`;
      });
      el.querySelector('#yolcu-ara')?.addEventListener('submit', (e) => {
        e.preventDefault();
        durum.ara = e.target.ara.value.trim(); durum.filtre = e.target.filtre.value; durum.sayfa = 1;
        yenile();
      });
      el.querySelector('#talep-gorunum')?.addEventListener('change', (e) => { durum.talepGorunum = e.target.value; yenile(); });
      el.querySelector('#talep-ben')?.addEventListener('change', (e) => { durum.sadeceBen = e.target.checked; yenile(); });
    },
  };
}
