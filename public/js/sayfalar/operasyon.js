// ============================================================
//  OPERASYON — üstte seçili turun çalışma alanı
//  Sekmeler: Tur Yolcuları · Kafile/Rehber/Otobüs (bu aşama) · diğerleri sonraki aşamalarda
// ============================================================
import { D, api, esc, ikon, trTarih, para, rozet, toast, modalAc, hataGoster, formVerisi, ETIKET, bugun } from '../ortak.js';
import { turaKaydet } from '../tur-kaydi-formu.js';
import { TUR_DURUM } from './turlar.js';

const filtre = { ara: '', kafile: '', durum: 'aktif' };
const KAYIT_RENK = { on_kayit: 'altin', kesin: 'yesil', iptal: 'kirmizi' };

function turBasligi(v) {
  const t = v.tur;
  const aktif = v.kayitlar.filter((k) => k.durum !== 'iptal');
  const [dAd, dRenk] = TUR_DURUM[t.durum];
  const tipSay = [2, 3, 4].map((tip) => `${tip}'li: ${aktif.filter((k) => k.oda_tipi === tip).length}`).join(' · ');
  return `<div class="tur-ust kart">
    <div><h1>${esc(t.ad)}</h1><div class="rozetler"><span class="kod soluk">${esc(t.kod)}</span>${rozet(dAd, dRenk)}
      <span class="soluk">${trTarih(t.baslangic)} – ${trTarih(t.bitis)}</span></div></div>
    <div class="tur-ust-sayilar">
      <div><span>Yolcu</span><b>${aktif.length} / ${t.kapasite}</b></div>
      <div><span>Ön kayıt</span><b>${aktif.filter((k) => k.durum === 'on_kayit').length}</b></div>
      <div><span>Oda tipi</span><b class="kucuk-yazi">${tipSay}</b></div>
      <div><span>Kafile</span><b>${v.kafileler.length}</b></div>
    </div></div>`;
}

// ============================================================
//  TUR YOLCULARI
// ============================================================
function yolcularHtml(v) {
  const B = bugun();
  let l = v.kayitlar;
  if (filtre.durum === 'aktif') l = l.filter((k) => k.durum !== 'iptal');
  else if (filtre.durum !== 'tum') l = l.filter((k) => k.durum === filtre.durum);
  if (filtre.kafile === 'yok') l = l.filter((k) => !k.kafile_id);
  else if (filtre.kafile) l = l.filter((k) => k.kafile_id === Number(filtre.kafile));
  if (filtre.ara) {
    const a = filtre.ara.toLocaleLowerCase('tr-TR');
    l = l.filter((k) => `${k.ad_soyad} ${k.kayit_no} ${k.telefon || ''}`.toLocaleLowerCase('tr-TR').includes(a));
  }
  const kafileAd = (id) => v.kafileler.find((k) => k.id === id)?.ad;
  const kafileSecenek = (secili, bos = 'Kafilesiz') => `<option value="">${bos}</option>${v.kafileler.map((k) => `<option value="${k.id}" ${k.id === secili ? 'selected' : ''}>${esc(k.ad)}</option>`).join('')}`;

  const satir = (k) => `<tr class="${k.durum === 'iptal' ? 'iptal-satir' : ''}">
    <td class="sec-hucre">${k.durum === 'iptal' ? '' : `<input type="checkbox" data-sec="${k.id}" aria-label="${esc(k.ad_soyad)} seç">`}</td>
    <td><a class="ad-link" href="#/yolcu/${k.yolcu_id}">${esc(k.ad_soyad)}</a><small class="kod soluk blok">${esc(k.kayit_no)}</small>
      ${k.beraber_tercih ? `<small class="blok altin-yazi" title="Beraber kalma tercihi">↔ ${esc(k.beraber_tercih)}</small>` : ''}</td>
    <td>${k.oda_tipi} kişilik</td>
    <td class="mobil-gizle">${esc(kafileAd(k.kafile_id) || '—')}</td>
    <td><a class="ad-link normal" href="#/finans/${k.id}">${esc(ETIKET.odemeTuru[k.odeme_turu])}</a><small class="blok ${k.kalan > 0 ? 'kirmizi-yazi' : 'yesil-yazi'}">${k.kalan > 0 ? `Kalan ${para(k.kalan, k.para_birimi)}` : 'Ödendi'}</small></td>
    <td class="mobil-gizle">${k.eksik_evrak ? rozet(`${k.eksik_evrak} eksik`, 'kirmizi') : rozet('Tam', 'yesil')}
      ${k.pasaport_uyari ? `<small class="blok kirmizi-yazi">${esc(k.pasaport_uyari)}</small>` : ''}</td>
    <td>${rozet(ETIKET.kayitDurum[k.durum], KAYIT_RENK[k.durum])}</td>
    <td class="sag"><button class="dugme kucuk" data-is="kayit-duzenle" data-id="${k.id}">${k.durum === 'iptal' ? 'Ayrıntı' : 'Düzenle'}</button></td></tr>`;

  return `<div class="kart">
    <div class="filtre">
      <input type="search" data-f="ara" value="${esc(filtre.ara)}" placeholder="Bu turda ara" aria-label="Bu turda ara">
      <select data-f="kafile" aria-label="Kafile"><option value="">Tüm kafileler</option><option value="yok" ${filtre.kafile === 'yok' ? 'selected' : ''}>Kafilesi atanmamış</option>
        ${v.kafileler.map((k) => `<option value="${k.id}" ${String(k.id) === filtre.kafile ? 'selected' : ''}>${esc(k.ad)}</option>`).join('')}</select>
      <select data-f="durum" aria-label="Durum">${[['aktif', 'Aktif kayıtlar'], ['on_kayit', 'Ön kayıt'], ['kesin', 'Kesin kayıt'], ['iptal', 'İptal edilenler'], ['tum', 'Tümü']].map(([k, a]) => `<option value="${k}" ${k === filtre.durum ? 'selected' : ''}>${a}</option>`).join('')}</select>
      ${v.kayit_acik ? `<button class="dugme ana-dugme kucuk" data-is="yolcu-ekle">${ikon('arti', 15, 2)}Yolcu ekle</button>` : ''}
    </div>
    ${v.kayit_acik ? '' : `<div class="bilgi-kutu kart-ic-not">Bu tur “${esc(TUR_DURUM[v.tur.durum][0])}” durumunda; yeni yolcu kaydı alınmıyor.</div>`}
    <div class="toplu-cubuk gizli" data-toplu><b data-secili-say>0</b> yolcu seçildi ·
      <select data-toplu-kafile aria-label="Atanacak kafile">${kafileSecenek(null, 'Kafileden çıkar')}</select>
      <button class="dugme kucuk ana-dugme" data-is="toplu-ata">Kafileye ata</button></div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th class="sec-hucre"><input type="checkbox" data-tumunu-sec aria-label="Tümünü seç"></th>
      <th>Yolcu</th><th>Oda</th><th class="mobil-gizle">Kafile</th><th>Ödeme</th><th class="mobil-gizle">Evrak / pasaport</th><th>Kayıt</th><th></th></tr></thead>
    <tbody>${l.map(satir).join('') || `<tr><td colspan="8"><div class="bos">${ikon('yolcu', 28)}<p>${v.kayitlar.length ? 'Filtreye uyan yolcu yok.' : 'Bu tura henüz yolcu kaydedilmedi.'}</p></div></td></tr>`}</tbody></table></div>
    <div class="sayfalama"><span>${l.length} yolcu gösteriliyor</span></div>
  </div>`;
}

function kayitDuzenle(v, k) {
  const yonetici = D.kullanici.rol === 'yonetici';
  const iptal = k.durum === 'iptal';
  return modalAc({
    baslik: `${k.ad_soyad} · Tur kaydı`,
    genis: true,
    icerik: iptal ? `<div class="bilgi-kutu kirmizi">Bu kayıt iptal edildi. Neden: ${esc(k.iptal_nedeni || '—')}</div>
        <p>Ödenen: <b>${para(k.odenen, k.para_birimi)}</b>. İade gerekiyorsa Finans ekranından kaydedilir (Aşama 6).</p>
        ${v.kayit_acik ? '<button type="button" class="dugme" data-is="etkinlestir">Kaydı yeniden etkinleştir</button>' : ''}`
      : `<div class="form">
      <div class="satir uc">
        <label class="alan"><span>Oda tipi</span><select name="oda_tipi">${v.fiyatlar.map((f) => `<option value="${f.oda_tipi}" ${f.oda_tipi === k.oda_tipi ? 'selected' : ''}>${f.oda_tipi} kişilik · ${para(f.fiyat, f.para_birimi)}</option>`).join('')}</select>
          ${k.oda_yerlesim ? '<small class="soluk">Odaya yerleştirilmiş; değiştirmek için önce odadan çıkarılmalı.</small>' : ''}</label>
        <label class="alan"><span>Ödeme şekli</span><select name="odeme_turu">${Object.entries(ETIKET.odemeTuru).map(([x, a]) => `<option value="${x}" ${x === k.odeme_turu ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label class="alan"><span>Kayıt durumu</span><select name="durum"><option value="on_kayit" ${k.durum === 'on_kayit' ? 'selected' : ''}>Ön kayıt</option><option value="kesin" ${k.durum === 'kesin' ? 'selected' : ''}>Kesin kayıt</option></select></label>
      </div>
      <div class="satir">
        <label class="alan"><span>Kafile</span><select name="kafile_id"><option value="">Kafilesiz</option>${v.kafileler.map((x) => `<option value="${x.id}" ${x.id === k.kafile_id ? 'selected' : ''}>${esc(x.ad)}</option>`).join('')}</select></label>
        <label class="alan"><span>Fiyat (${esc(k.para_birimi)})</span><input type="number" name="fiyat" value="${k.fiyat}" min="0" step="1" ${yonetici ? '' : 'disabled'}>
          <small class="soluk">${yonetici ? 'Ödenen: ' + para(k.odenen, k.para_birimi) : 'Fiyatı yalnızca yönetici değiştirir.'}</small></label>
      </div>
      <label class="alan"><span>Beraber kalmak istediği kişiler</span><input type="text" name="beraber_tercih" value="${esc(k.beraber_tercih)}" maxlength="300"></label>
      <label class="alan"><span>Not</span><textarea name="notlar" rows="2" maxlength="1000">${esc(k.notlar)}</textarea></label>
      <details class="tehlike-bolge"><summary>Kaydı iptal et</summary>
        <p class="soluk">Yolcu oda ve uçuş listelerinden çıkarılır. Ödemeler silinmez; iade gerekiyorsa Finans'tan yapılır.</p>
        <label class="alan"><span>İptal nedeni</span><input type="text" name="iptal_nedeni" maxlength="300"></label>
        <button type="button" class="dugme tehlike" data-is="iptal">Kaydı iptal et</button></details>
    </div>`,
    dugmeler: iptal ? [{ ad: 'Kapat', deger: null }] : [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
    hazir: (form, kapat) => form.addEventListener('click', async (e) => {
      const is = e.target.closest('[data-is]')?.dataset.is;
      const hata = (m) => { const h = form.querySelector('[data-hata]'); h.textContent = m; h.classList.remove('gizli'); };
      try {
        if (is === 'iptal') {
          const r = await api(`/api/tur-kayitlari/${k.id}/iptal`, { yontem: 'POST', govde: { neden: form.elements.iptal_nedeni.value } });
          kapat({ mesaj: r.uyari || 'Kayıt iptal edildi' });
        }
        if (is === 'etkinlestir') { await api(`/api/tur-kayitlari/${k.id}/etkinlestir`, { yontem: 'POST' }); kapat({ mesaj: 'Kayıt yeniden etkinleştirildi (ön kayıt)' }); }
      } catch (err) { hata(err.message); }
    }),
    gonder: async (f) => {
      const g = formVerisi(f);
      delete g.iptal_nedeni;
      if (!yonetici) delete g.fiyat;
      const r = await api(`/api/tur-kayitlari/${k.id}`, { yontem: 'PUT', govde: g });
      return { mesaj: r.uyari || 'Tur kaydı güncellendi' };
    },
  });
}

function yolcularBagla(el, v, yenile) {
  const secililer = () => [...el.querySelectorAll('[data-sec]:checked')].map((c) => Number(c.dataset.sec));
  const topluGuncelle = () => {
    const n = secililer().length;
    el.querySelector('[data-toplu]').classList.toggle('gizli', !n);
    el.querySelector('[data-secili-say]').textContent = n;
  };
  el.addEventListener('change', (e) => {
    if (e.target.matches('[data-tumunu-sec]')) el.querySelectorAll('[data-sec]').forEach((c) => { c.checked = e.target.checked; });
    if (e.target.matches('[data-sec], [data-tumunu-sec]')) topluGuncelle();
    if (e.target.matches('select[data-f]')) { filtre[e.target.dataset.f] = e.target.value; yenile(); }
  });
  let zaman;
  el.querySelector('input[data-f=ara]')?.addEventListener('input', (e) => { clearTimeout(zaman); zaman = setTimeout(() => { filtre.ara = e.target.value.trim(); yenile(true); }, 250); });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-is]');
    if (!b) return;
    try {
      if (b.dataset.is === 'yolcu-ekle') {
        const r = await turaKaydet({ turId: v.tur.id });
        if (r) { toast(r.uyarilar?.length ? `Kaydedildi. Uyarı: ${r.uyarilar.join('; ')}` : 'Yolcu tura kaydedildi', r.uyarilar?.length ? 'hata' : 'ok'); yenile(); }
      }
      if (b.dataset.is === 'kayit-duzenle') {
        const r = await kayitDuzenle(v, v.kayitlar.find((k) => k.id === Number(b.dataset.id)));
        if (r) { toast(r.mesaj); yenile(); }
      }
      if (b.dataset.is === 'toplu-ata') {
        const kafile = el.querySelector('[data-toplu-kafile]').value || null;
        const r = await api(`/api/turlar/${v.tur.id}/kafile-ata`, { yontem: 'POST', govde: { kafile_id: kafile, kayit_idler: secililer() } });
        toast(`${r.guncellenen} yolcunun kafilesi güncellendi`); yenile();
      }
    } catch (err) { hataGoster(err); }
  });
}

// ============================================================
//  KAFİLE · REHBER · OTOBÜS
// ============================================================
function kafileHtml(v) {
  const kafileKart = (k) => `<div class="liste-oge">
    <div class="zc-bas"><b>${esc(k.ad)}</b><span class="rozetler">${rozet(`${k.yolcu} yolcu`, 'mavi')}
      <button class="dugme kucuk" data-is="kafile-duzenle" data-id="${k.id}">Düzenle</button></span></div>
    <span>${k.rehber_ad ? `${ikon('kisi', 14, 2)} Rehber: <b>${esc(k.rehber_ad)}</b>${k.rehber_tel ? ` · <a href="tel:${esc(k.rehber_tel.replace(/\s/g, ''))}">${esc(k.rehber_tel)}</a>` : ''}` : '<span class="kirmizi-yazi">Rehber atanmamış</span>'}</span>
    ${k.notlar ? `<small class="soluk">${esc(k.notlar)}</small>` : ''}</div>`;
  const kafileYolcu = (id) => v.kafileler.find((k) => k.id === id)?.yolcu;
  const toplam = v.kayitlar.filter((k) => k.durum !== 'iptal').length;
  const transfer = (tr) => {
    const kisi = tr.kafile_id ? kafileYolcu(tr.kafile_id) : toplam;
    const asim = tr.kapasite && kisi > tr.kapasite;
    return `<tr><td>${trTarih(tr.tarih)}<small class="soluk blok">${esc(tr.saat || '')}</small></td><td><b>${esc(tr.guzergah)}</b>${tr.notlar ? `<small class="soluk blok">${esc(tr.notlar)}</small>` : ''}</td>
      <td>${esc(tr.kafile_ad || 'Tüm tur')}</td>
      <td class="mobil-gizle">${esc(tr.firma || '—')}<small class="kod soluk blok">${esc(tr.arac_plaka || '')}</small></td>
      <td class="mobil-gizle">${esc(tr.sofor_ad || '—')}<small class="soluk blok">${esc(tr.sofor_tel || '')}</small></td>
      <td>${tr.kapasite ? `${kisi} / ${tr.kapasite}` : `${kisi} kişi`}${asim ? `<small class="blok kirmizi-yazi">Kapasite yetersiz</small>` : ''}</td>
      <td class="sag"><button class="dugme kucuk" data-is="transfer-duzenle" data-id="${tr.id}">Düzenle</button></td></tr>`;
  };
  const kafilesiz = v.kayitlar.filter((k) => k.durum !== 'iptal' && !k.kafile_id).length;
  return `<div class="dikey"><section class="izgara iki hizala-ust">
    <div class="kart"><div class="kart-bas"><h2>Kafileler</h2><button class="dugme kucuk ana-dugme" data-is="kafile-ekle">${ikon('arti', 15, 2)}Kafile</button></div>
      <div class="kart-ic">${kafilesiz ? `<div class="bilgi-kutu">${kafilesiz} yolcunun kafilesi atanmamış. <a href="#/operasyon/yolcular">Tur Yolcuları</a> sekmesinden seçerek toplu atayabilirsiniz.</div>` : ''}
        <div class="liste">${v.kafileler.map(kafileKart).join('') || '<p class="soluk">Henüz kafile yok. Kalabalık turlarda yolcuları rehber başına kafilelere ayırın.</p>'}</div></div></div>
    <div class="kart"><div class="kart-bas"><h2>Rehberler</h2><button class="dugme kucuk" data-is="rehber-ekle">${ikon('arti', 15, 2)}Rehber</button></div>
      <div class="tablo-kap"><table class="tablo"><thead><tr><th>Rehber</th><th>Telefon</th><th class="mobil-gizle">Diller</th><th></th></tr></thead><tbody>
      ${v.rehberler.map((r) => `<tr class="${r.aktif ? '' : 'iptal-satir'}"><td><b>${esc(r.ad_soyad)}</b>${r.aktif ? '' : ` ${rozet('Pasif', 'gri')}`}</td><td>${esc(r.telefon || '—')}</td>
        <td class="mobil-gizle soluk">${esc(r.diller || '')}</td><td class="sag"><button class="dugme kucuk" data-is="rehber-duzenle" data-id="${r.id}">Düzenle</button></td></tr>`).join('') || '<tr><td colspan="4" class="soluk">Kayıtlı rehber yok.</td></tr>'}
      </tbody></table></div></div>
  </section>
  <div class="kart"><div class="kart-bas"><h2>Otobüs ve transferler</h2><button class="dugme kucuk ana-dugme" data-is="transfer-ekle">${ikon('arti', 15, 2)}Transfer</button></div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Tarih</th><th>Güzergâh</th><th>Kafile</th><th class="mobil-gizle">Firma / plaka</th><th class="mobil-gizle">Şoför</th><th>Kişi</th><th></th></tr></thead><tbody>
    ${v.transferler.map(transfer).join('') || `<tr><td colspan="7"><div class="bos">${ikon('otobus', 28)}<p>Transfer eklenmedi. Havalimanı → otel, Mekke → Medine gibi yolculukları ekleyin.</p></div></td></tr>`}
    </tbody></table></div></div></div>`;
}

const rehberFormu = (r = {}) => `<div class="form">
  <label class="alan"><span>Ad soyad *</span><input type="text" name="ad_soyad" value="${esc(r.ad_soyad)}" required maxlength="80"></label>
  <div class="satir"><label class="alan"><span>Telefon</span><input type="tel" name="telefon" value="${esc(r.telefon)}"></label>
    <label class="alan"><span>Diller</span><input type="text" name="diller" value="${esc(r.diller)}" maxlength="120" placeholder="Türkçe, Arapça"></label></div>
  <label class="alan"><span>Not</span><input type="text" name="notlar" value="${esc(r.notlar)}" maxlength="500"></label>
  ${r.id ? `<label class="onay"><input type="checkbox" name="aktif" ${r.aktif ? 'checked' : ''}> Aktif (pasif rehber yeni kafileye atanamaz)</label>` : ''}</div>`;

const kafileFormu = (v, k = {}) => `<div class="form">
  <label class="alan"><span>Kafile adı *</span><input type="text" name="ad" value="${esc(k.ad)}" required maxlength="60" placeholder="Ör. A Kafilesi"></label>
  <label class="alan"><span>Rehber</span><select name="rehber_id"><option value="">—</option>${v.rehberler.filter((r) => r.aktif || r.id === k.rehber_id).map((r) => `<option value="${r.id}" ${r.id === k.rehber_id ? 'selected' : ''}>${esc(r.ad_soyad)}</option>`).join('')}</select></label>
  <label class="alan"><span>Not</span><input type="text" name="notlar" value="${esc(k.notlar)}" maxlength="500"></label></div>`;

const transferFormu = (v, tr = {}) => `<div class="form">
  <label class="alan"><span>Güzergâh *</span><input type="text" name="guzergah" value="${esc(tr.guzergah)}" required maxlength="150" list="guzergahlar" placeholder="Ör. Cidde Havalimanı → Mekke otel">
    <datalist id="guzergahlar"><option>Cidde Havalimanı → Mekke otel</option><option>Mekke otel → Medine otel</option><option>Medine otel → Medine Havalimanı</option><option>Mekke ziyaret turu</option><option>Medine ziyaret turu</option></datalist></label>
  <div class="satir uc"><label class="alan"><span>Tarih *</span><input type="date" name="tarih" value="${esc(tr.tarih || v.tur.baslangic)}" min="${v.tur.baslangic}" max="${v.tur.bitis}" required></label>
    <label class="alan"><span>Saat</span><input type="text" name="saat" value="${esc(tr.saat)}" placeholder="08:00" maxlength="5"></label>
    <label class="alan"><span>Kafile</span><select name="kafile_id"><option value="">Tüm tur</option>${v.kafileler.map((k) => `<option value="${k.id}" ${k.id === tr.kafile_id ? 'selected' : ''}>${esc(k.ad)}</option>`).join('')}</select></label></div>
  <div class="satir uc"><label class="alan"><span>Firma</span><input type="text" name="firma" value="${esc(tr.firma)}" maxlength="100"></label>
    <label class="alan"><span>Plaka</span><input type="text" name="arac_plaka" value="${esc(tr.arac_plaka)}" maxlength="20"></label>
    <label class="alan"><span>Kapasite</span><input type="number" name="kapasite" value="${esc(tr.kapasite)}" min="1" max="100"></label></div>
  <div class="satir"><label class="alan"><span>Şoför</span><input type="text" name="sofor_ad" value="${esc(tr.sofor_ad)}" maxlength="80"></label>
    <label class="alan"><span>Şoför telefonu</span><input type="tel" name="sofor_tel" value="${esc(tr.sofor_tel)}"></label></div>
  <label class="alan"><span>Not</span><input type="text" name="notlar" value="${esc(tr.notlar)}" maxlength="500"></label></div>`;

function kafileBagla(el, v, yenile) {
  const iki = [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }];
  const silDugmeli = (ad) => [{ ad: 'Vazgeç', deger: null }, { ad, deger: 'sil', sinif: 'tehlike' }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }];
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-is]');
    if (!b) return;
    const bulId = Number(b.dataset.id);
    try {
      let r;
      switch (b.dataset.is) {
        case 'rehber-ekle':
          r = await modalAc({ baslik: 'Yeni rehber', icerik: rehberFormu(), dugmeler: iki, gonder: (f) => api('/api/rehberler', { yontem: 'POST', govde: formVerisi(f) }) }); break;
        case 'rehber-duzenle': {
          const x = v.rehberler.find((q) => q.id === bulId);
          r = await modalAc({ baslik: `${x.ad_soyad} · Rehber`, icerik: rehberFormu(x), dugmeler: iki,
            gonder: (f) => { const g = formVerisi(f); return api(`/api/rehberler/${x.id}`, { yontem: 'PUT', govde: { ...g, aktif: g.aktif === 'on' } }); } });
          break;
        }
        case 'kafile-ekle':
          r = await modalAc({ baslik: 'Yeni kafile', icerik: kafileFormu(v), dugmeler: iki, gonder: (f) => api(`/api/turlar/${v.tur.id}/kafileler`, { yontem: 'POST', govde: formVerisi(f) }) }); break;
        case 'kafile-duzenle': {
          const x = v.kafileler.find((q) => q.id === bulId);
          r = await modalAc({ baslik: `${x.ad} · Kafile`, icerik: kafileFormu(v, x), dugmeler: silDugmeli('Kafileyi sil'),
            gonder: (f) => api(`/api/kafileler/${x.id}`, { yontem: 'PUT', govde: formVerisi(f) }) });
          if (r === 'sil') { await api(`/api/kafileler/${x.id}`, { yontem: 'DELETE' }); toast('Kafile silindi; yolcuları kafilesiz kaldı'); return yenile(); }
          break;
        }
        case 'transfer-ekle':
          r = await modalAc({ baslik: 'Yeni otobüs / transfer', genis: true, icerik: transferFormu(v), dugmeler: iki, gonder: (f) => api(`/api/turlar/${v.tur.id}/transferler`, { yontem: 'POST', govde: formVerisi(f) }) }); break;
        case 'transfer-duzenle': {
          const x = v.transferler.find((q) => q.id === bulId);
          r = await modalAc({ baslik: 'Otobüs / transfer', genis: true, icerik: transferFormu(v, x), dugmeler: silDugmeli('Sil'),
            gonder: (f) => api(`/api/transferler/${x.id}`, { yontem: 'PUT', govde: formVerisi(f) }) });
          if (r === 'sil') { await api(`/api/transferler/${x.id}`, { yontem: 'DELETE' }); toast('Transfer silindi'); return yenile(); }
          break;
        }
      }
      if (r) { toast('Kaydedildi'); yenile(); }
    } catch (err) { hataGoster(err); }
  });
}

// ============================================================
export async function sayfa({ param, tur }) {
  const sekme = param[0] || 'yolcular';
  if (!['yolcular', 'kafile', 'odalama', 'ucus', 'evrak', 'uyarilar'].includes(sekme)) return (await import('./yakinda.js')).sayfa({ yol: 'operasyon', param, tur });
  if (!tur) {
    return { baslik: 'Operasyon', html: `<div class="kart"><div class="bos">${ikon('tur', 32)}<h2>Tur seçilmedi</h2><p>Üstten bir tur seçin veya <a href="#/turlar">Turlar</a> ekranından yeni tur oluşturun.</p></div></div>` };
  }
  if (sekme === 'odalama') return (await import('./odalama.js')).sayfa({ tur });
  if (sekme === 'ucus') return (await import('./ucus.js')).sayfa({ tur });
  if (sekme === 'evrak') return (await import('./evrak.js')).sayfa({ tur });
  if (sekme === 'uyarilar') return (await import('./uyarilar.js')).sayfa({ tur });
  const v = await api(`/api/turlar/${tur.id}/operasyon`);
  return {
    baslik: `${v.tur.ad} · Operasyon`,
    html: turBasligi(v) + `<div data-govde>${sekme === 'yolcular' ? yolcularHtml(v) : kafileHtml(v)}</div>`,
    sonra: (el, yenile) => {
      const govde = el.querySelector('[data-govde]');
      // Arama yazarken sayfa yeniden çizilmesin diye yalnızca tablo yenilenir
      const yerelYenile = (sadeceTablo) => {
        if (!sadeceTablo) return yenile();
        const odak = document.activeElement?.dataset?.f;
        govde.innerHTML = yolcularHtml(v);
        if (odak) { const i = govde.querySelector(`[data-f=${odak}]`); i.focus(); i.setSelectionRange?.(i.value.length, i.value.length); }
        bagla();
      };
      const bagla = () => {
        // Her yeniden çizimde yeni bir kap kullan: dinleyiciler birikmesin
        const kap = govde.firstElementChild;
        if (sekme === 'yolcular') yolcularBagla(kap, v, yerelYenile); else kafileBagla(kap, v, yenile);
      };
      bagla();
    },
  };
}
