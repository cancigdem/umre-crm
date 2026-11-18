// ============================================================
//  FİNANS — borç / vade listesi ve kayıt bazında ödeme kartı
//  Peşin ödemede taksit ve finansman alanları gösterilmez.
//  Albaraka bilgileri elle girilir; banka bağlantısı yoktur ve öyleymiş gibi gösterilmez.
// ============================================================
import { D, api, esc, ikon, trTarih, trZaman, para, rozet, toast, modalAc, hataGoster, formVerisi, bugun, gunFarki, ETIKET } from '../ortak.js';
import { pdfOlustur, xlsxOlustur, dosyaIndir } from '../disa-aktar.js';

const filtre = { tur: 'secili', durum: 'borclu', ara: '' };
const DURUM = { bekliyor: ['Ödeme bekliyor', 'kirmizi'], kismi: ['Kısmi ödeme', 'altin'], odendi: ['Ödendi', 'yesil'], fazla: ['Fazla ödeme', 'mavi'], iade_bekliyor: ['İptal · iade bekliyor', 'kirmizi'], iptal: ['İptal', 'gri'] };
const PLAN_DURUM = { odendi: ['Ödendi', 'yesil'], kismi: ['Kısmi', 'altin'], gecikti: ['Gecikti', 'kirmizi'], bekliyor: ['Bekliyor', 'gri'] };
const sayi = (n) => Number(n).toLocaleString('tr-TR', { maximumFractionDigits: 4 });
const istekNo = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`);

// ============================================================
//  LİSTE
// ============================================================
async function liste({ tur }) {
  const q = new URLSearchParams(filtre.tur === 'secili' && tur ? { tur: tur.id } : filtre.tur === 'tum' ? { donem: 'tum' } : {});
  const v = await api(`/api/finans?${q}`);
  const B = bugun();
  let l = v.satirlar;
  if (filtre.durum === 'borclu') l = l.filter((k) => k.kalan > 0 && k.kayit_durum !== 'iptal');
  if (filtre.durum === 'geciken') l = l.filter((k) => k.geciken > 0);
  if (filtre.durum === 'albaraka') l = l.filter((k) => k.odeme_turu === 'albaraka');
  if (filtre.durum === 'iade') l = l.filter((k) => k.durum === 'iade_bekliyor' || k.durum === 'fazla');
  if (filtre.durum === 'odendi') l = l.filter((k) => k.durum === 'odendi');
  if (filtre.ara) { const a = filtre.ara.toLocaleLowerCase('tr-TR'); l = l.filter((k) => `${k.ad_soyad} ${k.kayit_no}`.toLocaleLowerCase('tr-TR').includes(a)); }
  const say = (fn) => v.satirlar.filter(fn).length;
  const ozetKart = Object.entries(v.ozet).map(([pb, o]) => `
    <div class="kart kpi"><span>Toplam satış (${pb})</span><b>${para(o.toplam, pb)}</b></div>
    <div class="kart kpi"><span>Tahsil edilen</span><b>${para(o.odenen, pb)}</b></div>
    <div class="kart kpi altin"><span>Kalan borç · ${o.borclu} kişi</span><b>${para(o.kalan, pb)}</b></div>
    <div class="kart kpi"><span>Vadesi geçen taksit</span><b class="${o.geciken ? 'kirmizi-yazi' : ''}">${para(o.geciken, pb)}</b></div>`).join('');
  const satir = (k) => {
    const [dAd, dRenk] = DURUM[k.durum];
    const sonraki = k.sonraki_vade ? `${trTarih(k.sonraki_vade.vade)}<small class="blok ${k.sonraki_vade.vade < B ? 'kirmizi-yazi' : 'soluk'}">${para(k.sonraki_vade.tutar, k.para_birimi)}${k.sonraki_vade.vade < B ? ` · ${gunFarki(k.sonraki_vade.vade, B)} gün gecikti` : ''}</small>` : '<span class="soluk">—</span>';
    return `<tr data-git="${k.id}">
      <td><a class="ad-link" href="#/finans/${k.id}">${esc(k.ad_soyad)}</a><small class="blok soluk">${esc(k.tur_ad)} · ${trTarih(k.baslangic)}</small></td>
      <td class="mobil-gizle">${esc(ETIKET.odemeTuru[k.odeme_turu])}${k.albaraka_durum ? `<small class="blok soluk">${esc(v.albaraka_durumlari[k.albaraka_durum])}</small>` : ''}</td>
      <td class="sag mobil-gizle">${para(k.fiyat, k.para_birimi)}</td><td class="sag mobil-gizle">${para(k.odenen, k.para_birimi)}</td>
      <td class="sag"><b class="${k.kalan > 0 ? 'kirmizi-yazi' : ''}">${para(Math.max(0, k.kalan), k.para_birimi)}</b></td>
      <td class="mobil-gizle">${k.odeme_turu === 'taksit' ? sonraki : '<span class="soluk">—</span>'}</td>
      <td>${rozet(dAd, dRenk)}</td></tr>`;
  };
  return {
    baslik: 'Finans',
    html: `<div class="sayfa-bas"><div><h1>Finans</h1><p>Kalan borç yalnızca kaydedilen tahsilatlardan hesaplanır. Taksit planı ve banka onayı borcu düşürmez.</p></div>
      <div class="eylemler"><button class="dugme" data-is="excel">${ikon('rapor', 15)}Excel</button></div></div>
      ${ozetKart ? `<section class="izgara dort">${ozetKart}</section>` : ''}
      <div class="kart">
        <div class="filtre">
          <input type="search" data-f="ara" value="${esc(filtre.ara)}" placeholder="Yolcu ara" aria-label="Yolcu ara">
          <select data-f="tur" aria-label="Tur">${[['secili', tur ? `Seçili tur: ${tur.ad}` : 'Seçili tur'], ['aktif', 'Devam eden ve gelecek turlar'], ['tum', 'Tüm turlar (geçmiş dahil)']].map(([x, a]) => `<option value="${x}" ${x === filtre.tur ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>
        </div>
        <div class="secimler">${[['borclu', `Borçlu (${say((k) => k.kalan > 0 && k.kayit_durum !== 'iptal')})`], ['geciken', `Vadesi geçen (${say((k) => k.geciken > 0)})`], ['albaraka', `Albaraka (${say((k) => k.odeme_turu === 'albaraka')})`],
          ['iade', `İade / fazla ödeme (${say((k) => k.durum === 'iade_bekliyor' || k.durum === 'fazla')})`], ['odendi', `Ödendi (${say((k) => k.durum === 'odendi')})`], ['tum', `Tümü (${v.satirlar.length})`]]
          .map(([x, a]) => `<button class="secim ${filtre.durum === x ? 'aktif' : ''}" data-durum="${x}">${a}</button>`).join('')}</div>
        <div class="tablo-kap"><table class="tablo tiklanir"><thead><tr><th>Yolcu</th><th class="mobil-gizle">Ödeme şekli</th><th class="sag mobil-gizle">Tutar</th><th class="sag mobil-gizle">Ödenen</th><th class="sag">Kalan</th><th class="mobil-gizle">Sonraki vade</th><th>Durum</th></tr></thead>
        <tbody>${l.map(satir).join('') || `<tr><td colspan="7"><div class="bos">${ikon('finans', 26)}<p>Bu filtrede kayıt yok.</p></div></td></tr>`}</tbody></table></div>
      </div>`,
    sonra: (el, yenile) => {
      el.addEventListener('click', async (e) => {
        const d = e.target.closest('[data-durum]');
        if (d) { filtre.durum = d.dataset.durum; return yenile(); }
        if (e.target.closest('[data-is=excel]')) {
          const satirlar = l.map((k) => [k.ad_soyad, k.kayit_no, k.tur_ad, ETIKET.odemeTuru[k.odeme_turu], k.para_birimi, k.fiyat, k.odenen, Math.max(0, k.kalan), k.geciken || '', k.sonraki_vade ? trTarih(k.sonraki_vade.vade) : '', DURUM[k.durum][0]]);
          dosyaIndir(xlsxOlustur([{ ad: 'Finans', ustBilgi: ['Finans durumu', `Oluşturma: ${trZaman(new Date().toISOString().replace('T', ' '))}`], basliklar: ['Yolcu', 'Kayıt no', 'Tur', 'Ödeme şekli', 'Para birimi', 'Tutar', 'Ödenen', 'Kalan', 'Vadesi geçen', 'Sonraki vade', 'Durum'], satirlar }]), 'Finans-durumu.xlsx');
          return;
        }
        const tr = e.target.closest('tr[data-git]');
        if (tr && !e.target.closest('a')) location.hash = `#/finans/${tr.dataset.git}`;
      });
      el.addEventListener('change', (e) => { if (e.target.matches('select[data-f]')) { filtre[e.target.dataset.f] = e.target.value; yenile(); } });
      let z;
      el.querySelector('input[data-f=ara]').addEventListener('input', (e) => { clearTimeout(z); z = setTimeout(() => { filtre.ara = e.target.value.trim(); yenile(); }, 300); });
    },
  };
}

// ============================================================
//  ÖDEME KARTI
// ============================================================
function tahsilatFormu(v, tur = 'tahsilat') {
  const pb = v.ozet.para_birimi;
  const albarakaUygun = tur === 'tahsilat' && v.albaraka && ['onaylandi', 'odeme_bekleniyor', 'tamamlandi'].includes(v.albaraka.durum);
  const yontemler = Object.entries(v.yontemler).filter(([k]) => k !== 'albaraka' || albarakaUygun);
  return `<div class="form">
    ${tur === 'tahsilat' ? `<div class="bilgi-kutu yesil">Kalan borç: <b>${para(v.ozet.kalan, pb)}</b></div>` : `<div class="bilgi-kutu">Ödenen toplam: <b>${para(v.ozet.odenen, pb)}</b>. İade, ödenen tutardan fazla olamaz.</div>`}
    <div class="satir">
      <label class="alan"><span>Tarih *</span><input type="date" name="tarih" value="${bugun()}" max="${bugun()}" required></label>
      <label class="alan"><span>Yöntem *</span><select name="yontem">${yontemler.map(([k, a]) => `<option value="${k}">${esc(a)}</option>`).join('')}</select>
        ${tur === 'tahsilat' && v.albaraka && !albarakaUygun ? '<small class="soluk">Albaraka ödemesi, banka onayı girildikten sonra seçilebilir.</small>' : ''}</label>
    </div>
    <div class="satir">
      <label class="alan"><span>Alınan para birimi</span><select name="islem_para_birimi">${['TRY', 'USD', 'EUR', 'SAR'].map((p) => `<option ${p === pb ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
      <label class="alan" data-tl><span>Tutar (${pb}) *</span><input type="number" name="tutar" min="0.01" step="0.01" ${tur === 'tahsilat' ? `max="${v.ozet.kalan}" value="${v.ozet.kalan > 0 ? v.ozet.kalan : ''}"` : ''}></label>
    </div>
    <div class="satir gizli" data-doviz>
      <label class="alan"><span>Alınan tutar (döviz) *</span><input type="number" name="islem_tutari" min="0.01" step="0.01"></label>
      <label class="alan"><span>Kur (1 birim = ? ${pb}) *</span><input type="number" name="kur" min="0.0001" step="0.0001"><small data-hesap class="soluk"></small></label>
    </div>
    <label class="alan"><span>${tur === 'iade' ? 'İade nedeni *' : 'Açıklama'}</span><input type="text" name="aciklama" maxlength="300" ${tur === 'iade' ? 'required' : ''} placeholder="${tur === 'iade' ? 'Ör. Tur iptali' : 'Ör. Peşinat, 2. taksit'}"></label>
  </div>`;
}
function tahsilatBagla(form, v) {
  const pb = v.ozet.para_birimi;
  const guncelle = () => {
    const doviz = form.elements.islem_para_birimi.value !== pb;
    form.querySelector('[data-doviz]').classList.toggle('gizli', !doviz);
    form.querySelector('[data-tl]').classList.toggle('gizli', doviz);
    const it = Number(form.elements.islem_tutari.value), kur = Number(form.elements.kur.value);
    form.querySelector('[data-hesap]').textContent = doviz && it > 0 && kur > 0 ? `Borçtan düşecek: ${para(Math.round(it * kur * 100) / 100, pb)}` : '';
  };
  form.addEventListener('input', guncelle);
  form.addEventListener('change', guncelle);
  guncelle();
}
const tahsilatGovde = (f, pb) => {
  const g = formVerisi(f);
  if (g.islem_para_birimi === pb) { delete g.islem_tutari; delete g.kur; g.tutar = Number(g.tutar); } else delete g.tutar;
  return { ...g, istek_no: f.dataset.istek || (f.dataset.istek = istekNo()) };
};

const planSatiri = (t = {}, i = 0, bitis = '') => `<div class="plan-satir">
    <input type="text" name="aciklama" value="${esc(t.aciklama || (i === 0 ? 'Peşinat' : `${i}. taksit`))}" maxlength="60" aria-label="Açıklama">
    <input type="date" name="vade" value="${esc(t.vade || '')}" max="${bitis}" aria-label="Vade" required>
    <input type="number" name="tutar" value="${t.tutar ?? ''}" min="0.01" step="0.01" aria-label="Tutar" required>
    <button type="button" class="ikon-dugme" data-is="satir-sil" aria-label="Satırı sil">${ikon('kapat', 14, 2)}</button></div>`;

function planFormu(v) {
  const pb = v.ozet.para_birimi;
  const mevcut = v.ozet.plan.length ? v.ozet.plan : [];
  const satir = (t, i) => planSatiri(t, i, v.kayit.bitis);
  return `<div class="form">
    <div class="bilgi-kutu yesil">Plan yalnızca vade ve hatırlatma içindir; borcu tahsilat düşürür. Toplam, tur fiyatına (<b>${para(v.ozet.fiyat, pb)}</b>) eşit olmalı.</div>
    <fieldset class="grup"><legend>Hızlı oluştur</legend>
      <div class="satir dort">
        <label class="alan"><span>Peşinat (${pb})</span><input type="number" data-h="pesinat" min="0" step="1" value="${Math.round(v.ozet.fiyat * 0.3)}"></label>
        <label class="alan"><span>Taksit sayısı</span><input type="number" data-h="adet" min="1" max="23" value="3"></label>
        <label class="alan"><span>İlk taksit vadesi</span><input type="date" data-h="ilk" value="${bugun()}"></label>
        <label class="alan"><span>&nbsp;</span><button type="button" class="dugme" data-is="olustur">Planı doldur</button></label>
      </div><small class="soluk">Taksitler aylık ve eşit bölünür; kuruş farkı son taksite eklenir. Tur bitişinden sonraya taşan vadeler kabul edilmez.</small></fieldset>
    <div class="plan-baslik"><span>Açıklama</span><span>Vade</span><span>Tutar (${pb})</span><span></span></div>
    <div data-satirlar>${(mevcut.length ? mevcut : [{}]).map(satir).join('')}</div>
    <div class="plan-alt"><button type="button" class="dugme kucuk" data-is="satir-ekle">${ikon('arti', 14, 2)}Satır ekle</button><b data-toplam></b></div>
  </div>`;
}
function planBagla(form, v) {
  const pb = v.ozet.para_birimi;
  const kap = form.querySelector('[data-satirlar]');
  const toplamYaz = () => {
    const t = [...kap.querySelectorAll('input[name=tutar]')].reduce((s, i) => s + (Number(i.value) || 0), 0);
    const el = form.querySelector('[data-toplam]');
    const fark = Math.round((v.ozet.fiyat - t) * 100) / 100;
    el.textContent = `Toplam ${para(t, pb)}${fark ? ` · fark ${para(fark, pb)}` : ' ✓'}`;
    el.className = fark ? 'kirmizi-yazi' : 'yesil-yazi';
  };
  const yeniSatir = (t, i) => { const d = document.createElement('div'); d.innerHTML = planSatiri(t, i, v.kayit.bitis); return d.firstElementChild; };
  form.addEventListener('input', toplamYaz);
  form.addEventListener('click', (e) => {
    const is = e.target.closest('[data-is]')?.dataset.is;
    if (is === 'satir-sil' && kap.children.length > 1) { e.target.closest('.plan-satir').remove(); toplamYaz(); }
    if (is === 'satir-ekle') { kap.append(yeniSatir({}, kap.children.length)); toplamYaz(); }
    if (is === 'olustur') {
      const pesinat = Math.max(0, Number(form.querySelector('[data-h=pesinat]').value) || 0);
      const adet = Math.min(23, Math.max(1, Number(form.querySelector('[data-h=adet]').value) || 1));
      const ilk = form.querySelector('[data-h=ilk]').value || bugun();
      const kalan = Math.round((v.ozet.fiyat - pesinat) * 100) / 100;
      const parca = Math.floor((kalan / adet) * 100) / 100;
      const ay = (n) => { const [y, a, g] = ilk.split('-').map(Number); const d = new Date(y, a - 1 + n, Math.min(g, 28)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
      const satirlar = [];
      if (pesinat > 0) satirlar.push({ aciklama: 'Peşinat', vade: bugun(), tutar: pesinat });
      for (let i = 0; i < adet; i++) satirlar.push({ aciklama: `${i + 1}. taksit`, vade: ay(i), tutar: i === adet - 1 ? Math.round((kalan - parca * (adet - 1)) * 100) / 100 : parca });
      kap.replaceChildren(...satirlar.map((t, i) => yeniSatir(t, i)));
      toplamYaz();
    }
  });
  toplamYaz();
}

function albarakaFormu(v) {
  const a = v.albaraka;
  return `<div class="form">
    <div class="bilgi-kutu">${ikon('uyari', 15, 2)} Banka sistemiyle bağlantı yoktur. Buraya bankadan öğrendiğiniz durumu siz girersiniz; her değişiklik adınızla kaydedilir.</div>
    <label class="alan"><span>Durum</span><select name="durum">${Object.entries(v.albaraka_durumlari).map(([k, ad]) => `<option value="${k}" ${k === a.durum ? 'selected' : ''}>${esc(ad)}</option>`).join('')}</select></label>
    <div class="satir uc">
      <label class="alan"><span>Başvuru tarihi</span><input type="date" name="basvuru_tarihi" value="${esc(a.basvuru_tarihi)}" max="${bugun()}"></label>
      <label class="alan"><span>Banka onay tarihi</span><input type="date" name="onay_tarihi" value="${esc(a.onay_tarihi)}" max="${bugun()}"></label>
      <label class="alan"><span>Onaylanan tutar (${v.ozet.para_birimi})</span><input type="number" name="onaylanan_tutar" value="${a.onaylanan_tutar ?? ''}" min="0" step="1"></label>
    </div>
    <label class="alan"><span>Not</span><textarea name="aciklama" rows="2" maxlength="500">${esc(a.aciklama)}</textarea></label>
    <small class="soluk">Banka onayı borcu düşürmez. Banka ödemesi şirket hesabına geçince “Tahsilat ekle” › “Albaraka” ile kaydedin.</small>
  </div>`;
}

async function makbuzPdf(tid) {
  const m = await api(`/api/tahsilatlar/${tid}/makbuz`);
  const h = m.tahsilat, pb = m.kayit.para_birimi;
  const tutarYazi = `${h.tur === 'iade' ? '−' : ''}${para(h.tutar, pb)}`;
  await pdfOlustur({
    dosya: `Makbuz-${h.makbuz_no}`, ustBaslik: `${m.acente} · ${h.tur === 'iade' ? 'İade' : 'Tahsilat'} makbuzu`,
    altNot: 'Bilgi amaçlıdır; resmî mali belge (fatura / e-Arşiv) yerine geçmez.',
    bolumler: [{
      baslik: `${h.tur === 'iade' ? 'İade' : 'Tahsilat'} makbuzu · ${h.makbuz_no}${h.durum === 'iptal' ? ' · İPTAL EDİLDİ' : ''}`,
      bilgiler: [`Acente: ${m.acente}`, `Yolcu: ${m.kayit.ad_soyad} (${m.kayit.kayit_no})`, `Tur: ${m.kayit.tur_ad} (${m.kayit.tur_kod})`],
      basliklar: ['Tarih', 'Yöntem', 'Açıklama', 'Tutar'], genislikler: [80, 140, '*', 110],
      satirlar: [[trTarih(h.tarih), m.yontem_adi, [h.aciklama, h.islem_tutari ? `${sayi(h.islem_tutari)} ${h.islem_para_birimi} × ${sayi(h.kur)}` : ''].filter(Boolean).join(' · '), tutarYazi]],
      altBilgi: [`Kayıt tarihi: ${h.kayit_zamani.slice(0, 16)} · Kaydeden: ${h.kaydeden}`, `Güncel durum — Tutar: ${para(m.ozet.fiyat, pb)} · Ödenen: ${para(m.ozet.odenen, pb)} · Kalan: ${para(Math.max(0, m.ozet.kalan), pb)}`,
        ...(h.durum === 'iptal' ? [`İptal: ${h.iptal_zamani?.slice(0, 16)} · ${h.iptal_eden} · ${h.iptal_nedeni}`] : [])],
    }],
  });
}

async function kart(kayitId) {
  const v = await api(`/api/tur-kayitlari/${encodeURIComponent(kayitId)}/finans`);
  const k = v.kayit, o = v.ozet, pb = o.para_birimi;
  const yonetici = D.kullanici.rol === 'yonetici';
  const [dAd, dRenk] = DURUM[o.durum];
  const B = bugun();
  const albAdim = v.albaraka ? v.albaraka_sira.indexOf(v.albaraka.durum) : -1;

  const planHtml = k.odeme_turu !== 'taksit' ? '' : `<section class="kart"><div class="kart-bas"><h2>Taksit planı</h2>
      ${k.durum !== 'iptal' ? `<button class="dugme kucuk" data-is="plan">${o.plan.length ? 'Planı düzenle' : 'Plan oluştur'}</button>` : ''}</div>
    ${o.plan.length ? `<div class="tablo-kap"><table class="tablo"><thead><tr><th>Taksit</th><th>Vade</th><th class="sag">Tutar</th><th class="sag">Karşılanan</th><th>Durum</th></tr></thead><tbody>
      ${o.plan.map((p) => `<tr><td>${esc(p.aciklama || `${p.sira}. taksit`)}</td><td>${trTarih(p.vade)}${p.durum === 'gecikti' ? `<small class="blok kirmizi-yazi">${gunFarki(p.vade, B)} gün gecikti</small>` : ''}</td>
        <td class="sag">${para(p.tutar, pb)}</td><td class="sag">${para(p.karsilanan, pb)}</td><td>${rozet(...PLAN_DURUM[p.durum])}</td></tr>`).join('')}</tbody></table></div>
      <div class="kart-ic"><small class="soluk">Ödemeler vade sırasıyla taksitlere dağıtılarak gösterilir.</small></div>`
      : '<div class="bos"><p>Henüz vade planı yok.</p></div>'}</section>`;

  const albHtml = !v.albaraka ? '' : `<section class="kart"><div class="kart-bas"><h2>Albaraka finansmanı</h2>
      ${k.odeme_turu === 'albaraka' ? '<button class="dugme kucuk" data-is="albaraka">Durumu güncelle</button>' : ''}</div>
    <div class="kart-ic">
      <div class="bilgi-kutu">${ikon('uyari', 15, 2)} <b>Elle girilen bilgi.</b> Banka sistemiyle bağlantı yoktur. Son güncelleme: ${trZaman(v.albaraka.guncelleme)} · ${esc(v.albaraka.guncelleyen || '—')}</div>
      <ol class="adimlar">${v.albaraka_sira.map((s, i) => `<li class="${v.albaraka.durum === 'red' ? 'pasif' : i < albAdim ? 'tamam' : i === albAdim ? 'simdi' : ''}">${esc(v.albaraka_durumlari[s])}</li>`).join('')}</ol>
      ${v.albaraka.durum === 'red' ? `<div class="bilgi-kutu kirmizi">${esc(v.albaraka_durumlari.red)}</div>` : ''}
      <div class="tur-kayit-ic uclu">
        <div><span>Başvuru</span><b>${trTarih(v.albaraka.basvuru_tarihi)}</b></div>
        <div><span>Banka onayı</span><b>${trTarih(v.albaraka.onay_tarihi)}</b></div>
        <div><span>Onaylanan tutar</span><b>${v.albaraka.onaylanan_tutar ? para(v.albaraka.onaylanan_tutar, pb) : '—'}</b></div>
      </div>
      ${v.albaraka.aciklama ? `<p class="soluk">${esc(v.albaraka.aciklama)}</p>` : ''}
      ${v.albaraka.gecmis.length ? `<details><summary>Değişiklik geçmişi (${v.albaraka.gecmis.length})</summary><ul class="duz-liste">${v.albaraka.gecmis.map((g) => `<li>${trZaman(g.zaman)} · ${esc(g.kullanici_adi)} · ${esc(g.ozet)}</li>`).join('')}</ul></details>` : ''}
    </div></section>`;

  const tahsilatlar = `<section class="kart"><div class="kart-bas"><h2>Tahsilat ve iadeler</h2></div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Makbuz</th><th>Tarih</th><th class="mobil-gizle">Yöntem</th><th class="sag">Tutar</th><th class="mobil-gizle">Kaydeden</th><th></th></tr></thead><tbody>
    ${v.tahsilatlar.map((h) => `<tr class="${h.durum === 'iptal' ? 'iptal-satir' : ''}"><td class="kod">${esc(h.makbuz_no)}${h.tur === 'iade' ? ` ${rozet('İade', 'mavi')}` : ''}${h.durum === 'iptal' ? ` ${rozet('İptal', 'kirmizi')}` : ''}
        ${h.durum === 'iptal' ? `<small class="blok soluk">${esc(h.iptal_nedeni)} · ${esc(h.iptal_eden)}</small>` : h.aciklama ? `<small class="blok soluk">${esc(h.aciklama)}</small>` : ''}</td>
      <td>${trTarih(h.tarih)}</td><td class="mobil-gizle">${esc(v.yontemler[h.yontem])}</td>
      <td class="sag"><b>${h.tur === 'iade' ? '−' : ''}${para(h.tutar, pb)}</b>${h.islem_tutari ? `<small class="blok soluk">${sayi(h.islem_tutari)} ${esc(h.islem_para_birimi)} × ${sayi(h.kur)}</small>` : ''}</td>
      <td class="mobil-gizle soluk">${esc(h.kaydeden)}<small class="blok">${trZaman(h.kayit_zamani)}</small></td>
      <td class="sag"><button class="dugme kucuk" data-is="makbuz" data-id="${h.id}">Makbuz</button>${yonetici && h.durum === 'gecerli' ? ` <button class="dugme kucuk tehlike" data-is="iptal" data-id="${h.id}">İptal</button>` : ''}</td></tr>`).join('')
      || `<tr><td colspan="6"><div class="bos"><p>Henüz tahsilat yok.</p></div></td></tr>`}
    </tbody></table></div>
    <div class="kart-ic"><small class="soluk">Tahsilatlar silinemez. Hatalı kayıt yönetici tarafından nedeni yazılarak iptal edilir ve iptal kaydı görünür kalır.</small></div></section>`;

  return {
    baslik: `${k.ad_soyad} · Ödeme`,
    html: `<a class="geri" href="#/finans">← Finans</a>
      <div class="kart odeme-bas">
        <div><h1><a class="ad-link" href="#/yolcu/${k.yolcu_id}">${esc(k.ad_soyad)}</a></h1>
          <div class="rozetler"><span class="kod soluk">${esc(k.kayit_no)}</span>${rozet(dAd, dRenk)}${rozet(ETIKET.odemeTuru[k.odeme_turu], 'gri')}
            <span class="soluk">${esc(k.tur_ad)} · ${trTarih(k.baslangic)} · ${k.oda_tipi} kişilik</span></div>
          ${k.durum === 'iptal' ? `<div class="bilgi-kutu kirmizi">Kayıt iptal edildi: ${esc(k.iptal_nedeni || '')}${o.odenen > 0 ? ` · İade edilecek: ${para(o.odenen, pb)}` : ''}</div>` : ''}</div>
        <div class="tutarlar"><div><span>Tutar</span><b>${para(o.fiyat, pb)}</b></div><div><span>Ödenen</span><b class="yesil-yazi">${para(o.odenen, pb)}</b></div>
          <div><span>${o.kalan < 0 ? 'Fazla ödeme' : 'Kalan'}</span><b class="${o.kalan > 0 ? 'kirmizi-yazi' : ''}">${para(Math.abs(o.kalan), pb)}</b></div></div>
        <div class="eylemler">${k.durum !== 'iptal' && o.kalan > 0 ? `<button class="dugme ana-dugme" data-is="tahsilat">${ikon('arti', 15, 2)}Tahsilat ekle</button>` : ''}
          ${yonetici && o.odenen > 0 ? '<button class="dugme" data-is="iade">İade</button>' : ''}</div>
      </div>
      ${albHtml}${planHtml}${tahsilatlar}`,
    sonra: (el, yenile) => el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-is]');
      if (!b) return;
      try {
        let r;
        switch (b.dataset.is) {
          case 'tahsilat':
          case 'iade': {
            const iade = b.dataset.is === 'iade';
            r = await modalAc({ baslik: iade ? 'İade kaydı' : 'Tahsilat ekle', icerik: tahsilatFormu(v, iade ? 'iade' : 'tahsilat'),
              dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
              hazir: (f) => tahsilatBagla(f, v),
              gonder: (f) => api(`/api/tur-kayitlari/${k.id}/${iade ? 'iade' : 'tahsilatlar'}`, { yontem: 'POST', govde: tahsilatGovde(f, pb) }) });
            if (r) { toast(`${iade ? 'İade' : 'Tahsilat'} kaydedildi: ${r.makbuz_no}`); yenile(); }
            break;
          }
          case 'iptal': {
            const h = v.tahsilatlar.find((x) => x.id === Number(b.dataset.id));
            r = await modalAc({ baslik: `${h.makbuz_no} · İptal`, icerik: `<div class="form"><p>${para(h.tutar, pb)} tutarındaki ${h.tur === 'iade' ? 'iade' : 'tahsilat'} iptal edilecek. Kayıt silinmez, “iptal” olarak görünür kalır.</p>
                <label class="alan"><span>İptal nedeni *</span><input type="text" name="neden" required maxlength="300" placeholder="Ör. Yanlış tutar girildi"></label></div>`,
              dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'İptal et', gonder: true, sinif: 'tehlike' }],
              gonder: (f) => api(`/api/tahsilatlar/${h.id}/iptal`, { yontem: 'POST', govde: formVerisi(f) }) });
            if (r) { toast('Kayıt iptal edildi'); yenile(); }
            break;
          }
          case 'makbuz': await makbuzPdf(b.dataset.id); break;
          case 'plan':
            r = await modalAc({ baslik: 'Taksit planı', genis: true, icerik: planFormu(v), hazir: (f) => planBagla(f, v),
              dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Planı kaydet', gonder: true, sinif: 'ana-dugme' }],
              gonder: (f) => {
                const taksitler = [...f.querySelectorAll('.plan-satir')].map((s) => ({ aciklama: s.querySelector('[name=aciklama]').value, vade: s.querySelector('[name=vade]').value, tutar: Number(s.querySelector('[name=tutar]').value) }));
                return api(`/api/tur-kayitlari/${k.id}/odeme-plani`, { yontem: 'PUT', govde: { taksitler } });
              } });
            if (r) { toast('Taksit planı kaydedildi'); yenile(); }
            break;
          case 'albaraka':
            r = await modalAc({ baslik: 'Albaraka durumu (elle giriş)', genis: true, icerik: albarakaFormu(v),
              dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
              gonder: (f) => api(`/api/tur-kayitlari/${k.id}/albaraka`, { yontem: 'PUT', govde: formVerisi(f) }) });
            if (r) { toast('Albaraka durumu güncellendi'); yenile(); }
            break;
        }
      } catch (err) { hataGoster(err); }
    }),
  };
}

export async function sayfa({ param, tur }) {
  return param[0] ? kart(param[0]) : liste({ tur });
}
