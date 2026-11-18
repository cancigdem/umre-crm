// ============================================================
//  OPERASYON › OTEL VE ODALAMA
//  Mekke ve Medine konaklamaları ayrı sekmelerde. Personel yolcuları seçip 2/3/4 kişilik oda oluşturur.
//  ODA NUMARASI YOKTUR. Listeler Excel ve PDF olarak alınır.
// ============================================================
import { api, esc, ikon, trTarih, rozet, toast, modalAc, hataGoster, formVerisi } from '../ortak.js';
import { xlsxOlustur, pdfOlustur, dosyaIndir, dosyaAdi } from '../disa-aktar.js';

const SEHIR = { mekke: 'Mekke', medine: 'Medine' };
const durum = { konaklama: {}, secili: new Set(), tercih: 'tum' };

// ---------- Uyarı onaylı istek: sunucu 409 + onay_gerekli dönerse kullanıcıya sorar ----------
async function onayliIstek(yol, govde, onayAlani) {
  try { return await api(yol, { yontem: 'POST', govde }); } catch (e) {
    if (!e.veri?.onay_gerekli) throw e;
    const ok = await modalAc({
      baslik: 'Kontrol edin',
      icerik: `<div class="bilgi-kutu"><ul class="duz-liste">${(e.veri.uyarilar || [e.message]).map((u) => `<li>${esc(u)}</li>`).join('')}</ul></div><p>Yine de devam edilsin mi?</p>`,
      dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Devam et', deger: true, sinif: 'ana-dugme' }],
    });
    if (!ok) return null;
    return api(yol, { yontem: 'POST', govde: { ...govde, [onayAlani]: true } });
  }
}

// ---------- Oteller ve konaklama formları ----------
const otelFormu = (o = {}) => `<div class="form">
  <div class="satir"><label class="alan"><span>Otel adı *</span><input type="text" name="ad" value="${esc(o.ad)}" required maxlength="120"></label>
    <label class="alan"><span>Şehir *</span><select name="sehir">${Object.entries(SEHIR).map(([k, a]) => `<option value="${k}" ${k === o.sehir ? 'selected' : ''}>${a}</option>`).join('')}</select></label></div>
  <div class="satir"><label class="alan"><span>Harem'e mesafe</span><input type="text" name="harem_mesafe" value="${esc(o.harem_mesafe)}" maxlength="40" placeholder="Ör. 350 m"></label>
    <label class="alan"><span>Telefon</span><input type="text" name="telefon" value="${esc(o.telefon)}" maxlength="30"></label></div>
  <label class="alan"><span>Adres</span><input type="text" name="adres" value="${esc(o.adres)}" maxlength="300"></label>
  ${o.id ? `<label class="onay"><input type="checkbox" name="aktif" ${o.aktif ? 'checked' : ''}> Aktif</label>` : ''}</div>`;

async function otellerPenceresi() {
  const ciz = async () => {
    const { satirlar } = await api('/api/oteller');
    return `<div class="tablo-kap"><table class="tablo"><thead><tr><th>Otel</th><th>Şehir</th><th>Harem</th><th></th></tr></thead><tbody>
      ${satirlar.map((o) => `<tr class="${o.aktif ? '' : 'iptal-satir'}"><td><b>${esc(o.ad)}</b></td><td>${SEHIR[o.sehir]}</td><td class="soluk">${esc(o.harem_mesafe || '')}</td>
        <td class="sag"><button type="button" class="dugme kucuk" data-otel="${o.id}">Düzenle</button></td></tr>`).join('') || '<tr><td colspan="4" class="soluk">Kayıtlı otel yok.</td></tr>'}
      </tbody></table></div><button type="button" class="dugme ana-dugme kucuk hizala-sol" data-otel="yeni">${ikon('arti', 15, 2)}Otel ekle</button>`;
  };
  let degisti = false;
  await modalAc({
    baslik: 'Oteller', genis: true, icerik: `<div data-oteller>${await ciz()}</div>`,
    hazir: (form) => form.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-otel]');
      if (!b) return;
      const { satirlar } = await api('/api/oteller');
      const o = satirlar.find((x) => x.id === Number(b.dataset.otel));
      const r = await modalAc({ baslik: o ? `${o.ad} · Otel` : 'Yeni otel', icerik: otelFormu(o), dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
        gonder: (f) => { const g = formVerisi(f); g.aktif = o ? g.aktif === 'on' : true; return o ? api(`/api/oteller/${o.id}`, { yontem: 'PUT', govde: g }) : api('/api/oteller', { yontem: 'POST', govde: g }); } });
      if (r) { degisti = true; form.querySelector('[data-oteller]').innerHTML = await ciz(); }
    }),
  });
  return degisti;
}

async function konaklamaFormu(tur, oteller, k = null) {
  const varsayilanSehir = k?.sehir || 'mekke';
  const otelSecenek = (sehir, secili) => oteller.filter((o) => o.sehir === sehir).map((o) => `<option value="${o.id}" ${o.id === secili ? 'selected' : ''}>${esc(o.ad)}${o.harem_mesafe ? ` · ${esc(o.harem_mesafe)}` : ''}</option>`).join('') || '<option value="">Bu şehirde kayıtlı otel yok</option>';
  return modalAc({
    baslik: k ? `${SEHIR[k.sehir]} konaklaması` : 'Konaklama ekle',
    icerik: `<div class="form">
      <div class="satir"><label class="alan"><span>Şehir</span><select name="sehir">${Object.entries(SEHIR).map(([x, a]) => `<option value="${x}" ${x === varsayilanSehir ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
        <label class="alan"><span>Otel</span><select name="otel_id">${otelSecenek(varsayilanSehir, k?.otel_id)}</select></label></div>
      <div class="satir"><label class="alan"><span>Giriş</span><input type="date" name="giris" value="${esc(k?.giris || tur.baslangic)}" min="${tur.baslangic}" max="${tur.bitis}" required></label>
        <label class="alan"><span>Çıkış</span><input type="date" name="cikis" value="${esc(k?.cikis || tur.bitis)}" min="${tur.baslangic}" max="${tur.bitis}" required></label></div>
      <small class="soluk">Otel listede yoksa önce “Oteller” düğmesinden ekleyin.</small></div>`,
    dugmeler: k ? [{ ad: 'Vazgeç', deger: null }, { ad: 'Konaklamayı sil', deger: 'sil', sinif: 'tehlike' }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }]
      : [{ ad: 'Vazgeç', deger: null }, { ad: 'Ekle', gonder: true, sinif: 'ana-dugme' }],
    hazir: (form) => form.elements.sehir.addEventListener('change', (e) => { form.elements.otel_id.innerHTML = otelSecenek(e.target.value); }),
    gonder: (f) => (k ? api(`/api/konaklamalar/${k.id}`, { yontem: 'PUT', govde: formVerisi(f) }) : api(`/api/turlar/${tur.id}/konaklamalar`, { yontem: 'POST', govde: formVerisi(f) })),
  });
}

// ---------- Görünüm ----------
const cins = (c) => (c === 'K' ? rozet('K', 'altin') : c === 'E' ? rozet('E', 'mavi') : '');

function yolcuSatiri(y) {
  return `<label class="yerlesmemis-oge ${durum.secili.has(y.id) ? 'secili' : ''}">
    <input type="checkbox" data-sec="${y.id}" ${durum.secili.has(y.id) ? 'checked' : ''}>
    <span class="yo-ad"><b>${esc(y.ad_soyad)}</b> ${cins(y.cinsiyet)}${y.yas != null ? `<small class="soluk"> ${y.yas} yaş</small>` : ''}
      <small class="blok soluk">${y.oda_tipi} kişilik tercih${y.kafile_ad ? ` · ${esc(y.kafile_ad)}` : ''}</small>
      ${y.beraber_tercih ? `<small class="blok altin-yazi">↔ ${esc(y.beraber_tercih)}</small>` : ''}</span></label>`;
}

function odaKarti(o) {
  const bos = o.tip - o.kisiler.length;
  return `<article class="oda-kart ${bos ? 'eksik' : 'dolu'} ${o.uyarilar.length ? 'uyarili' : ''}">
    <header><b>${o.tip} kişilik oda</b>${o.etiket ? `<span class="soluk">· ${esc(o.etiket)}</span>` : ''}
      <span class="oda-eylem"><button class="ikon-dugme" data-is="oda-duzenle" data-id="${o.id}" title="Odayı düzenle" aria-label="Odayı düzenle">${ikon('ayar', 15)}</button></span></header>
    <ul>${o.kisiler.map((k) => `<li><span>${esc(k.ad_soyad)} ${cins(k.cinsiyet)}</span>
        <button class="ikon-dugme" data-is="cikar" data-oda="${o.id}" data-kayit="${k.id}" title="Odadan çıkar" aria-label="${esc(k.ad_soyad)} odadan çıkar">${ikon('kapat', 14, 2)}</button></li>`).join('')}
      ${Array.from({ length: bos }, () => '<li class="bos-yer">Boş yer</li>').join('')}</ul>
    ${bos && durum.secili.size ? `<button class="dugme kucuk tam" data-is="buraya" data-id="${o.id}" ${durum.secili.size > bos ? 'disabled' : ''}>${ikon('arti', 14, 2)}Seçilenleri buraya ekle${durum.secili.size > bos ? ` (en fazla ${bos})` : ''}</button>` : ''}
    ${o.uyarilar.map((u) => `<small class="oda-uyari">${ikon('uyari', 13, 2)} ${esc(u)}</small>`).join('')}
    ${o.notlar ? `<small class="soluk">${esc(o.notlar)}</small>` : ''}
  </article>`;
}

function odalamaHtml(v, konaklamalar) {
  const k = v.konaklama;
  const n = durum.secili.size;
  let liste = v.yerlesmemis;
  if (durum.tercih !== 'tum') liste = liste.filter((y) => y.oda_tipi === Number(durum.tercih));
  const odaSay = (tip) => v.odalar.filter((o) => o.tip === tip).length;
  const gereken = (tip) => Math.ceil(v.yerlesmemis.filter((y) => y.oda_tipi === tip).length / tip);
  const digerleri = konaklamalar.filter((x) => x.id !== k.id && x.oda);
  return `
  <div class="kart konaklama-bilgi">
    <div><b>${SEHIR[k.sehir]} · ${esc(k.otel_ad)}</b><span class="soluk">${trTarih(k.giris)} – ${trTarih(k.cikis)}${k.harem_mesafe ? ` · Harem'e ${esc(k.harem_mesafe)}` : ''}</span></div>
    <div class="rozetler">${rozet(`${v.toplam - v.yerlesmemis.length} / ${v.toplam} yerleşti`, v.yerlesmemis.length ? 'altin' : 'yesil')}
      ${[2, 3, 4].map((t) => (odaSay(t) ? rozet(`${t}'li: ${odaSay(t)} oda`, 'gri') : '')).join('')}</div>
    <div class="eylemler">
      <button class="dugme kucuk" data-is="konaklama-duzenle">Düzenle</button>
      ${digerleri.length ? `<button class="dugme kucuk" data-is="kopyala">Diğer otelden kopyala</button>` : ''}
      <button class="dugme kucuk" data-is="excel">${ikon('rapor', 15)}Excel</button>
      <button class="dugme kucuk" data-is="pdf">${ikon('evrak', 15)}PDF</button>
    </div>
  </div>
  <div class="odalama-izgara">
    <section class="kart yerlesmemis">
      <div class="kart-bas"><h2>Odası belirlenmemiş (${v.yerlesmemis.length})</h2></div>
      <div class="secimler">${[['tum', 'Tümü'], ['2', '2 kişilik'], ['3', '3 kişilik'], ['4', '4 kişilik']].map(([x, a]) => `<button class="secim ${durum.tercih === x ? 'aktif' : ''}" data-tercih="${x}">${a}</button>`).join('')}</div>
      <div class="yerlesmemis-liste">${liste.map(yolcuSatiri).join('') || `<div class="bos">${ikon('kalkan', 26)}<p>${v.yerlesmemis.length ? 'Bu filtrede yolcu yok.' : 'Herkes bir odaya yerleşti.'}</p></div>`}</div>
      ${v.yerlesmemis.length ? `<div class="yerlesmemis-alt">
        <span><b>${n}</b> kişi seçildi${n ? ` · <button class="baglanti-dugme" data-is="secim-temizle">Temizle</button>` : ''}</span>
        <div class="oda-yap">${[2, 3, 4].map((t) => `<button class="dugme kucuk ${n && n <= t ? 'ana-dugme' : ''}" data-is="oda-yap" data-tip="${t}" ${!n || n > t ? 'disabled' : ''}>${t}'li oda yap</button>`).join('')}</div>
        ${v.yerlesmemis.length ? `<small class="soluk">Tercihe göre gereken: ${[2, 3, 4].map((t) => `${t}'li ${gereken(t)}`).join(' · ')} oda</small>` : ''}
      </div>` : ''}
    </section>
    <section class="odalar">
      ${[2, 3, 4].map((tip) => { const l = v.odalar.filter((o) => o.tip === tip); return l.length ? `<h3>${tip} kişilik odalar (${l.length})</h3><div class="oda-izgara">${l.map(odaKarti).join('')}</div>` : ''; }).join('')
        || `<div class="kart"><div class="bos">${ikon('yatak', 30)}<h2>Henüz oda yok</h2><p>Soldan kimlerin birlikte kalacağını seçip “2'li / 3'lü / 4'lü oda yap” düğmesine basın.</p></div></div>`}
    </section>
  </div>`;
}

// ---------- Dışa aktarma ----------
async function disaAktar(tur, konaklamalar, seciliId, bicim) {
  const kapsam = konaklamalar.length > 1 ? await modalAc({
    baslik: `Odalama listesi · ${bicim === 'pdf' ? 'PDF' : 'Excel'}`,
    icerik: '<p>Hangi otelin listesi alınsın?</p>',
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Yalnızca bu otel', deger: 'bu' }, { ad: 'Tüm oteller', deger: 'tum', sinif: 'ana-dugme' }],
  }) : 'bu';
  if (!kapsam) return;
  const v = await api(`/api/turlar/${tur.id}/odalama-listesi?amac=disa&bicim=${bicim}${kapsam === 'bu' ? `&konaklama=${seciliId}` : ''}`);
  const yerlesmemis = v.bolumler.reduce((s, b) => s + b.yerlesmemis.length, 0);
  if (yerlesmemis) {
    const ok = await modalAc({ baslik: 'Eksik odalama', icerik: `<div class="bilgi-kutu">${yerlesmemis} yolcunun odası belirlenmemiş; bu kişiler listede yer almaz.</div><p>Yine de liste alınsın mı?</p>`,
      dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Listeyi al', deger: true, sinif: 'ana-dugme' }] });
    if (!ok) return;
  }
  const kisi = (k) => (k ? `${k.ad_soyad}${k.cinsiyet ? ` (${k.cinsiyet})` : ''}` : '');
  const basliklar = ['Oda tipi', '1. kişi', '2. kişi', '3. kişi', '4. kişi', 'Not'];
  const bolumler = v.bolumler.map((b) => {
    const satirlar = b.odalar.map((o) => [`${o.tip} kişilik`, ...[0, 1, 2, 3].map((i) => kisi(o.kisiler[i])), [o.etiket, o.notlar].filter(Boolean).join(' · ')]);
    const say = [2, 3, 4].map((t) => [t, b.odalar.filter((o) => o.tip === t).length]).filter(([, n]) => n);
    return {
      sehir: b.sehir, otel: b.otel,
      baslik: `Odalama listesi · ${b.sehir} · ${b.otel}`,
      bilgiler: [`Tur: ${v.tur.ad} (${v.tur.kod})`, `Otel: ${b.otel}${b.otel_adres ? ` · ${b.otel_adres}` : ''}`, `Giriş: ${trTarih(b.giris)} · Çıkış: ${trTarih(b.cikis)}`, `Acente: ${v.acente}`],
      basliklar, satirlar,
      altBilgi: b.odalar.length
        ? [`${say.map(([t, n]) => `${t} kişilik: ${n} oda`).join(' · ')} · Toplam ${b.odalar.length} oda, ${b.odalar.reduce((s, o) => s + o.kisiler.length, 0)} kişi`, '(K) kadın, (E) erkek']
        : ['Bu otel için henüz oda oluşturulmadı.'],
    };
  });
  const ad = `Odalama-${dosyaAdi(v.tur.ad)}${kapsam === 'bu' ? `-${dosyaAdi(bolumler[0].sehir)}` : ''}`;
  if (bicim === 'xlsx') {
    dosyaIndir(xlsxOlustur(bolumler.map((b) => ({ ad: `${b.sehir} - ${b.otel}`, ustBilgi: [b.baslik, ...b.bilgiler], basliklar: b.basliklar, satirlar: b.satirlar, altBilgi: b.altBilgi }))), `${ad}.xlsx`);
  } else {
    await pdfOlustur({ dosya: ad, ustBaslik: `${v.acente} · Odalama listesi`, altNot: `Oluşturma: ${v.olusturma.slice(0, 16)}`,
      bolumler: bolumler.map((b) => ({ ...b, genislikler: [62, '*', '*', '*', '*', 90] })) });
  }
  toast(`${bicim === 'pdf' ? 'PDF' : 'Excel'} dosyası indirildi`);
}

// ============================================================
export async function sayfa({ tur }) {
  const { konaklamalar, oteller, yolcu } = await api(`/api/turlar/${tur.id}/konaklamalar`);
  const seciliId = konaklamalar.some((k) => k.id === durum.konaklama[tur.id]) ? durum.konaklama[tur.id] : konaklamalar[0]?.id;
  if (durum.sonKonaklama !== seciliId) { durum.secili.clear(); durum.sonKonaklama = seciliId; }
  const v = seciliId ? await api(`/api/konaklamalar/${seciliId}/odalama`) : null;

  const sekmeler = `<div class="konaklama-sekmeler">
    ${konaklamalar.map((k) => `<button class="${k.id === seciliId ? 'aktif' : ''}" data-konaklama="${k.id}"><span><b>${SEHIR[k.sehir]}</b> · ${esc(k.otel_ad)}</span>
      <small>${trTarih(k.giris)} – ${trTarih(k.cikis)} · ${k.yerlesen}/${yolcu} kişi</small></button>`).join('')}
    <button class="ekle" data-is="konaklama-ekle">${ikon('arti', 15, 2)}Konaklama</button>
    <button class="ekle" data-is="oteller">${ikon('tur', 15)}Oteller</button></div>`;

  const govde = v ? odalamaHtml(v, konaklamalar)
    : `<div class="kart"><div class="bos">${ikon('yatak', 32)}<h2>Konaklama tanımlı değil</h2><p>Önce Mekke ve Medine otellerini ve tarihlerini ekleyin.</p>
        <button class="dugme ana-dugme" data-is="konaklama-ekle">${ikon('arti', 15, 2)}Konaklama ekle</button></div></div>`;

  return {
    baslik: `${tur.ad} · Odalama`,
    html: `<div class="dikey">${sekmeler}<div data-odalama class="dikey">${govde}</div></div>`,
    sonra: (el, yenile) => {
      const yerel = () => { el.querySelector('[data-odalama]').innerHTML = odalamaHtml(v, konaklamalar); };
      el.addEventListener('change', (e) => {
        const c = e.target.closest('[data-sec]');
        if (!c) return;
        const kid = Number(c.dataset.sec);
        if (c.checked) durum.secili.add(kid); else durum.secili.delete(kid);
        yerel();
      });
      el.addEventListener('click', async (e) => {
        const tercih = e.target.closest('[data-tercih]');
        if (tercih) { durum.tercih = tercih.dataset.tercih; return yerel(); }
        const ks = e.target.closest('[data-konaklama]');
        if (ks) { durum.konaklama[tur.id] = Number(ks.dataset.konaklama); return yenile(); }
        const b = e.target.closest('[data-is]');
        if (!b) return;
        try {
          switch (b.dataset.is) {
            case 'oteller': if (await otellerPenceresi()) yenile(); break;
            case 'konaklama-ekle': { const r = await konaklamaFormu(tur, oteller); if (r) { durum.konaklama[tur.id] = r.id; toast('Konaklama eklendi'); yenile(); } break; }
            case 'konaklama-duzenle': {
              const k = konaklamalar.find((x) => x.id === seciliId);
              const r = await konaklamaFormu(tur, oteller, k);
              if (r === 'sil') {
                try { await api(`/api/konaklamalar/${k.id}`, { yontem: 'DELETE' }); } catch (err) {
                  if (!err.veri?.onay_gerekli) throw err;
                  const ok = await modalAc({ baslik: 'Konaklamayı sil', icerik: `<div class="bilgi-kutu kirmizi">${esc(err.message)}</div>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Sil', deger: true, sinif: 'tehlike' }] });
                  if (!ok) return;
                  await api(`/api/konaklamalar/${k.id}?onay=1`, { yontem: 'DELETE' });
                }
                toast('Konaklama silindi'); yenile();
              } else if (r) { toast('Konaklama güncellendi'); yenile(); }
              break;
            }
            case 'secim-temizle': durum.secili.clear(); yerel(); break;
            case 'oda-yap': {
              const r = await onayliIstek(`/api/konaklamalar/${seciliId}/odalar`, { tip: Number(b.dataset.tip), kayit_idler: [...durum.secili] }, 'uyari_onay');
              if (r) { durum.secili.clear(); toast(`${b.dataset.tip} kişilik oda oluşturuldu`); yenile(); }
              break;
            }
            case 'buraya': {
              for (const kid of [...durum.secili]) {
                const r = await onayliIstek(`/api/odalar/${b.dataset.id}/yolcular`, { tur_kayit_id: kid }, 'uyari_onay');
                if (!r) break;
                durum.secili.delete(kid);
              }
              yenile(); break;
            }
            case 'cikar': await api(`/api/odalar/${b.dataset.oda}/yolcular/${b.dataset.kayit}`, { yontem: 'DELETE' }); yenile(); break;
            case 'oda-duzenle': {
              const o = v.odalar.find((x) => x.id === Number(b.dataset.id));
              const r = await modalAc({
                baslik: `${o.tip} kişilik oda`,
                icerik: `<div class="form"><label class="alan"><span>Oda tipi</span><select name="tip">${[2, 3, 4].map((t) => `<option value="${t}" ${t === o.tip ? 'selected' : ''} ${t < o.kisiler.length ? 'disabled' : ''}>${t} kişilik</option>`).join('')}</select></label>
                  <label class="alan"><span>Etiket (isteğe bağlı)</span><input type="text" name="etiket" value="${esc(o.etiket)}" maxlength="60" placeholder="Ör. Kaya ailesi"><small>Oda numarası değildir; yalnızca tanımak içindir.</small></label>
                  <label class="alan"><span>Not</span><input type="text" name="notlar" value="${esc(o.notlar)}" maxlength="300" placeholder="Ör. Tekerlekli sandalye, alt kat tercih"></label></div>`,
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Odayı kaldır', deger: 'sil', sinif: 'tehlike' }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
                gonder: (f) => api(`/api/odalar/${o.id}`, { yontem: 'PUT', govde: formVerisi(f) }),
              });
              if (r === 'sil') { await api(`/api/odalar/${o.id}`, { yontem: 'DELETE' }); toast('Oda kaldırıldı; kişiler yerleşmemiş listesine döndü'); }
              if (r) yenile();
              break;
            }
            case 'kopyala': {
              const digerleri = konaklamalar.filter((x) => x.id !== seciliId && x.oda);
              const kaynak = await modalAc({ baslik: 'Odalamayı kopyala', icerik: '<p>Hangi otelin oda düzeni bu otele kopyalansın? Aynı kişiler aynı odada kalır.</p>',
                dugmeler: [{ ad: 'Vazgeç', deger: null }, ...digerleri.map((x) => ({ ad: `${SEHIR[x.sehir]} · ${x.otel_ad}`, deger: x.id, sinif: 'ana-dugme' }))] });
              if (!kaynak) return;
              let r;
              try { r = await api(`/api/konaklamalar/${seciliId}/kopyala`, { yontem: 'POST', govde: { kaynak_id: kaynak } }); } catch (err) {
                if (!err.veri?.onay_gerekli) throw err;
                const ok = await modalAc({ baslik: 'Mevcut odalamanın yerine geçsin mi?', icerik: `<div class="bilgi-kutu">${esc(err.message)}</div>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Değiştir', deger: true, sinif: 'tehlike' }] });
                if (!ok) return;
                r = await api(`/api/konaklamalar/${seciliId}/kopyala`, { yontem: 'POST', govde: { kaynak_id: kaynak, degistir: true } });
              }
              toast(`${r.oda} oda kopyalandı`); yenile(); break;
            }
            case 'excel': await disaAktar(tur, konaklamalar, seciliId, 'xlsx'); break;
            case 'pdf': await disaAktar(tur, konaklamalar, seciliId, 'pdf'); break;
          }
        } catch (err) { hataGoster(err); }
      });
    },
  };
}
