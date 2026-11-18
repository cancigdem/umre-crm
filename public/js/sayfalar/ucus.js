// ============================================================
//  OPERASYON › UÇUŞ
//  Gidiş ve dönüş uçuşları ayrı. Yolcular uçuşa atanır; yolcuya özel PNR girilebilir.
//  KAPI (GATE) ALANI YOKTUR. Uçuş listesi Excel ve PDF olarak alınır.
// ============================================================
import { api, esc, ikon, trTarih, rozet, toast, modalAc, hataGoster, formVerisi } from '../ortak.js';
import { xlsxOlustur, pdfOlustur, dosyaIndir, dosyaAdi } from '../disa-aktar.js';

const YON = { gidis: 'Gidiş', donus: 'Dönüş' };
const HAVALIMANI = { IST: 'İstanbul', SAW: 'Sabiha Gökçen', ESB: 'Ankara Esenboğa', ADB: 'İzmir', AYT: 'Antalya', JED: 'Cidde', MED: 'Medine', TIF: 'Taif' };
const durum = { secili: new Set(), filtre: 'tum' };

function ucusFormu(tur, u = null, yon = 'gidis') {
  const v = u || { yon, havayolu: 'Türk Hava Yolları', kalkis_yeri: yon === 'gidis' ? 'IST' : 'MED', varis_yeri: yon === 'gidis' ? 'JED' : 'IST', tarih: yon === 'gidis' ? tur.baslangic : tur.bitis };
  return `<div class="form">
    <div class="satir uc">
      <label class="alan"><span>Yön</span><select name="yon">${Object.entries(YON).map(([k, a]) => `<option value="${k}" ${k === v.yon ? 'selected' : ''}>${a}</option>`).join('')}</select></label>
      <label class="alan"><span>Havayolu *</span><input type="text" name="havayolu" value="${esc(v.havayolu)}" list="havayollari" required maxlength="80">
        <datalist id="havayollari">${['Türk Hava Yolları', 'AJet', 'Pegasus', 'Saudia', 'flynas', 'flyadeal'].map((h) => `<option>${h}</option>`).join('')}</datalist></label>
      <label class="alan"><span>Uçuş no *</span><input type="text" name="ucus_no" value="${esc(v.ucus_no)}" required maxlength="10" placeholder="TK 3691" autocapitalize="characters"></label>
    </div>
    <div class="satir dort">
      <label class="alan"><span>Kalkış *</span><input type="text" name="kalkis_yeri" value="${esc(v.kalkis_yeri)}" list="havalimanlari" maxlength="3" required autocapitalize="characters"></label>
      <label class="alan"><span>Varış *</span><input type="text" name="varis_yeri" value="${esc(v.varis_yeri)}" list="havalimanlari" maxlength="3" required autocapitalize="characters"></label>
      <datalist id="havalimanlari">${Object.entries(HAVALIMANI).map(([k, a]) => `<option value="${k}">${a}</option>`).join('')}</datalist>
      <label class="alan"><span>Kalkış saati</span><input type="text" name="kalkis_saati" value="${esc(v.kalkis_saati)}" placeholder="09:40" maxlength="5"></label>
      <label class="alan"><span>Varış saati</span><input type="text" name="varis_saati" value="${esc(v.varis_saati)}" placeholder="13:35" maxlength="5"></label>
    </div>
    <div class="satir">
      <label class="alan"><span>Tarih *</span><input type="date" name="tarih" value="${esc(v.tarih)}" required></label>
      <label class="alan"><span>Grup PNR</span><input type="text" name="pnr" value="${esc(v.pnr)}" maxlength="8" placeholder="Ör. ABC12D" autocapitalize="characters"><small>Yolcuya özel PNR varsa tablodan girilir.</small></label>
    </div>
    <label class="alan"><span>Not</span><input type="text" name="notlar" value="${esc(v.notlar)}" maxlength="500"></label>
    ${u ? '' : '<label class="onay"><input type="checkbox" name="tumunu_ata" checked> Bu yönde henüz uçuşu olmayan tüm yolcuları bu uçuşa ekle</label>'}
  </div>`;
}

const ucusAdi = (u) => `${u.ucus_no} · ${u.kalkis_yeri}→${u.varis_yeri} · ${trTarih(u.tarih)}`;

function ucusKarti(u, toplam) {
  return `<article class="ucus-kart">
    <header><b>${esc(u.ucus_no)}</b><span class="soluk">${esc(u.havayolu)}</span>${rozet(`${u.yolcu} / ${toplam} yolcu`, u.yolcu === toplam ? 'yesil' : 'altin')}</header>
    <div class="ucus-rota"><div><b>${esc(u.kalkis_yeri)}</b><small>${esc(HAVALIMANI[u.kalkis_yeri] || '')}</small><span>${esc(u.kalkis_saati || '—')}</span></div>
      <div class="ucus-cizgi">${ikon('ucak', 18, 1.8)}<small>${trTarih(u.tarih)}</small></div>
      <div class="sag"><b>${esc(u.varis_yeri)}</b><small>${esc(HAVALIMANI[u.varis_yeri] || '')}</small><span>${esc(u.varis_saati || '—')}</span></div></div>
    <div class="rozetler">${u.pnr ? rozet(`Grup PNR: ${u.pnr}`, 'mavi') : rozet('Grup PNR girilmedi', 'gri')}${u.notlar ? `<small class="soluk">${esc(u.notlar)}</small>` : ''}</div>
    <div class="eylemler"><button class="dugme kucuk" data-is="ucus-duzenle" data-id="${u.id}">Düzenle</button>
      <button class="dugme kucuk" data-is="excel" data-id="${u.id}">${ikon('rapor', 14)}Excel</button>
      <button class="dugme kucuk" data-is="pdf" data-id="${u.id}">${ikon('evrak', 14)}PDF</button></div>
  </article>`;
}

function yolcuSecim(k, yon, ucuslar) {
  const l = ucuslar.filter((u) => u.yon === yon);
  const atanan = k[yon];
  if (atanan.length > 1) return `<span class="kucuk-yazi">${atanan.map((a) => esc(ucuslar.find((u) => u.id === a.ucus_id)?.ucus_no)).join(' + ')}</span><small class="blok soluk">aktarmalı</small>`;
  if (!l.length) return '<span class="soluk">—</span>';
  return `<select data-ata="${k.id}" data-yon="${yon}" aria-label="${YON[yon]} uçuşu" class="${atanan.length ? '' : 'eksik-secim'}">
    <option value="">${atanan.length ? 'Uçuştan çıkar' : 'Atanmadı'}</option>
    ${l.map((u) => `<option value="${u.id}" ${atanan[0]?.ucus_id === u.id ? 'selected' : ''}>${esc(u.ucus_no)} · ${trTarih(u.tarih)}</option>`).join('')}</select>`;
}

function ucusHtml(v) {
  const toplam = v.kayitlar.length;
  const eksik = (yon) => v.kayitlar.filter((k) => !k[yon].length).length;
  const pasaportsuz = v.kayitlar.filter((k) => !k.pasaport_var).length;
  let l = v.kayitlar;
  if (durum.filtre === 'gidissiz') l = l.filter((k) => !k.gidis.length);
  if (durum.filtre === 'donussuz') l = l.filter((k) => !k.donus.length);
  const pnrOzet = (k) => {
    const ozel = [...k.gidis, ...k.donus].filter((a) => a.pnr);
    return ozel.length ? ozel.map((a) => `<span class="kod">${esc(a.pnr)}</span>`).join(' ') : '<span class="soluk">Grup</span>';
  };
  const sutun = (yon) => {
    const ucuslar = v.ucuslar.filter((u) => u.yon === yon);
    return `<section class="dikey"><div class="sutun-bas"><h2>${YON[yon]} uçuşları</h2><button class="dugme kucuk ana-dugme" data-is="ucus-ekle" data-yon="${yon}">${ikon('arti', 15, 2)}${YON[yon]} uçuşu</button></div>
      ${ucuslar.map((u) => ucusKarti(u, toplam)).join('') || `<div class="kart"><div class="bos">${ikon('ucak', 26)}<p>${YON[yon]} uçuşu eklenmedi.</p></div></div>`}</section>`;
  };
  const n = durum.secili.size;
  return `
  ${eksik('gidis') || eksik('donus') || pasaportsuz ? `<div class="bilgi-kutu">${[eksik('gidis') && `${eksik('gidis')} yolcunun gidiş uçuşu yok`, eksik('donus') && `${eksik('donus')} yolcunun dönüş uçuşu yok`, pasaportsuz && `${pasaportsuz} yolcunun pasaport numarası girilmemiş (uçuş listesinde boş çıkar)`].filter(Boolean).join(' · ')}</div>` : ''}
  <div class="izgara iki hizala-ust">${sutun('gidis')}${sutun('donus')}</div>
  <div class="kart">
    <div class="kart-bas"><h2>Yolcuların uçuşları</h2>
      <div class="eylemler">${v.ucuslar.length ? `<button class="dugme kucuk" data-is="excel">${ikon('rapor', 14)}Tüm uçuşlar Excel</button><button class="dugme kucuk" data-is="pdf">${ikon('evrak', 14)}Tüm uçuşlar PDF</button>` : ''}</div></div>
    <div class="filtre"><select data-filtre aria-label="Filtre">${[['tum', `Tüm yolcular (${toplam})`], ['gidissiz', `Gidiş uçuşu olmayanlar (${eksik('gidis')})`], ['donussuz', `Dönüş uçuşu olmayanlar (${eksik('donus')})`]].map(([k, a]) => `<option value="${k}" ${k === durum.filtre ? 'selected' : ''}>${a}</option>`).join('')}</select></div>
    <div class="toplu-cubuk ${n ? '' : 'gizli'}"><b>${n}</b> yolcu seçildi ·
      <select data-toplu-ucus aria-label="Uçuş">${v.ucuslar.map((u) => `<option value="${u.id}">${YON[u.yon]} · ${esc(ucusAdi(u))}</option>`).join('')}</select>
      <label class="onay"><input type="checkbox" data-aktarma> Aktarmalı (diğer uçuşu koru)</label>
      <button class="dugme kucuk ana-dugme" data-is="toplu-ata">Uçuşa ata</button></div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th class="sec-hucre"><input type="checkbox" data-tumu aria-label="Tümünü seç"></th><th>Yolcu</th><th class="mobil-gizle">Kafile</th><th>Gidiş</th><th>Dönüş</th><th class="mobil-gizle">PNR</th><th></th></tr></thead><tbody>
    ${l.map((k) => `<tr><td class="sec-hucre"><input type="checkbox" data-sec="${k.id}" ${durum.secili.has(k.id) ? 'checked' : ''} aria-label="${esc(k.ad_soyad)} seç"></td>
      <td><a class="ad-link" href="#/yolcu/${k.yolcu_id}">${esc(k.ad_soyad)}</a>${k.pasaport_var ? '' : '<small class="blok kirmizi-yazi">Pasaport no yok</small>'}</td>
      <td class="mobil-gizle">${esc(k.kafile_ad || '—')}</td>
      <td>${yolcuSecim(k, 'gidis', v.ucuslar)}</td><td>${yolcuSecim(k, 'donus', v.ucuslar)}</td>
      <td class="mobil-gizle">${pnrOzet(k)}</td>
      <td class="sag">${k.gidis.length || k.donus.length ? `<button class="dugme kucuk" data-is="pnr" data-id="${k.id}">PNR</button>` : ''}</td></tr>`).join('')
      || `<tr><td colspan="7"><div class="bos"><p>${toplam ? 'Bu filtrede yolcu yok.' : 'Bu tura kayıtlı yolcu yok.'}</p></div></td></tr>`}
    </tbody></table></div></div>`;
}

// ---------- Dışa aktarma ----------
async function disaAktar(tur, v, ucusId, bicim) {
  const secim = await modalAc({
    baslik: `Uçuş listesi · ${bicim === 'pdf' ? 'PDF' : 'Excel'}`,
    icerik: `<div class="form"><p>${ucusId ? esc(ucusAdi(v.ucuslar.find((u) => u.id === ucusId))) : `Tüm uçuşlar (${v.ucuslar.length}) — her uçuş ayrı sayfa`}</p>
      <label class="onay"><input type="checkbox" name="pasaport" checked> Pasaport numaralarını tam yaz (havayoluna gönderilecek liste için)</label>
      <small class="soluk">Tam pasaport numarası içeren dışa aktarma işlem geçmişine kaydedilir. Kaldırırsanız numaralar maskeli yazılır.</small></div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Listeyi al', gonder: true, sinif: 'ana-dugme' }],
    gonder: async (f) => ({ pasaport: f.elements.pasaport.checked }),
  });
  if (!secim) return;
  const l = await api(`/api/turlar/${tur.id}/ucus-listesi?amac=disa&bicim=${bicim}&pasaport=${secim.pasaport ? 1 : 0}${ucusId ? `&ucus=${ucusId}` : ''}`);
  const cins = { E: 'E', K: 'K' };
  const basliklar = ['#', 'Soyadı', 'Adı', 'Cinsiyet', 'Doğum tarihi', 'Uyruk', 'Pasaport no', 'Pasaport bitiş', 'PNR'];
  const bolumler = l.bolumler.map((b) => ({
    sayfa: `${b.yon} ${b.ucus_no}`,
    baslik: `Uçuş listesi · ${b.yon} · ${b.ucus_no}`,
    bilgiler: [`Tur: ${l.tur.ad} (${l.tur.kod})`, `Havayolu: ${b.havayolu} · Uçuş: ${b.ucus_no}`,
      `Güzergâh: ${b.kalkis_yeri} – ${b.varis_yeri} · Tarih: ${trTarih(b.tarih)}${b.kalkis_saati ? ` · Kalkış ${b.kalkis_saati}` : ''}${b.varis_saati ? ` · Varış ${b.varis_saati}` : ''}`,
      `Grup PNR: ${b.pnr || '—'} · Yolcu sayısı: ${b.yolcular.length}`, `Acente: ${l.acente}`],
    basliklar,
    satirlar: b.yolcular.map((y, i) => [i + 1, y.soyad.toLocaleUpperCase('tr-TR'), y.ad.toLocaleUpperCase('tr-TR'), cins[y.cinsiyet] || '', y.dogum_tarihi ? trTarih(y.dogum_tarihi) : '', y.uyruk || '', y.pasaport_no || '', y.pasaport_bitis ? trTarih(y.pasaport_bitis) : '', y.pnr || '']),
    altBilgi: [b.yolcular.length ? `Toplam ${b.yolcular.length} yolcu` : 'Bu uçuşa henüz yolcu atanmadı.', l.pasaport_tam ? 'Bu liste tam pasaport numaraları içerir; yalnızca havayolu ile paylaşın.' : 'Pasaport numaraları maskelidir.'],
  }));
  const ad = `Ucus-${dosyaAdi(l.tur.ad)}${ucusId ? `-${dosyaAdi(l.bolumler[0].ucus_no)}` : ''}`;
  if (bicim === 'xlsx') dosyaIndir(xlsxOlustur(bolumler.map((b) => ({ ad: b.sayfa, ustBilgi: [b.baslik, ...b.bilgiler], basliklar: b.basliklar, satirlar: b.satirlar, altBilgi: b.altBilgi }))), `${ad}.xlsx`);
  else await pdfOlustur({ dosya: ad, ustBaslik: `${l.acente} · Uçuş listesi`, altNot: `Oluşturma: ${l.olusturma.slice(0, 16)}`, bolumler: bolumler.map((b) => ({ ...b, genislikler: [22, '*', '*', 46, 70, 40, 80, 70, 64] })) });
  toast(`${bicim === 'pdf' ? 'PDF' : 'Excel'} dosyası indirildi`);
}

// ============================================================
export async function sayfa({ tur }) {
  const v = await api(`/api/turlar/${tur.id}/ucuslar`);
  durum.secili = new Set([...durum.secili].filter((id) => v.kayitlar.some((k) => k.id === id)));
  return {
    baslik: `${tur.ad} · Uçuş`,
    html: `<div class="dikey" data-ucus>${ucusHtml(v)}</div>`,
    sonra: (el, yenile) => {
      const yerel = () => { el.querySelector('[data-ucus]').innerHTML = ucusHtml(v); };
      el.addEventListener('change', async (e) => {
        const t = e.target;
        try {
          if (t.matches('[data-filtre]')) { durum.filtre = t.value; return yerel(); }
          if (t.matches('[data-tumu]')) { el.querySelectorAll('[data-sec]').forEach((c) => (t.checked ? durum.secili.add(Number(c.dataset.sec)) : durum.secili.delete(Number(c.dataset.sec)))); return yerel(); }
          if (t.matches('[data-sec]')) { if (t.checked) durum.secili.add(Number(t.dataset.sec)); else durum.secili.delete(Number(t.dataset.sec)); return yerel(); }
          if (t.matches('[data-ata]')) {
            const kid = Number(t.dataset.ata);
            const k = v.kayitlar.find((x) => x.id === kid);
            if (t.value) await api(`/api/ucuslar/${t.value}/yolcular`, { yontem: 'POST', govde: { kayit_idler: [kid], tasi: true } });
            else for (const a of k[t.dataset.yon]) await api(`/api/ucuslar/${a.ucus_id}/yolcular/${kid}`, { yontem: 'DELETE' });
            toast('Uçuş güncellendi'); yenile();
          }
        } catch (err) { hataGoster(err); yenile(); }
      });
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-is]');
        if (!b) return;
        const ucusId = b.dataset.id ? Number(b.dataset.id) : null;
        try {
          switch (b.dataset.is) {
            case 'ucus-ekle': {
              const r = await modalAc({ baslik: `${YON[b.dataset.yon]} uçuşu ekle`, genis: true, icerik: ucusFormu(v.tur, null, b.dataset.yon),
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Ekle', gonder: true, sinif: 'ana-dugme' }],
                gonder: (f) => { const g = formVerisi(f); g.tumunu_ata = g.tumunu_ata === 'on'; return api(`/api/turlar/${tur.id}/ucuslar`, { yontem: 'POST', govde: g }); } });
              if (r) { toast(r.eklenen ? `Uçuş eklendi; ${r.eklenen} yolcu atandı` : 'Uçuş eklendi'); yenile(); }
              break;
            }
            case 'ucus-duzenle': {
              const u = v.ucuslar.find((x) => x.id === ucusId);
              const r = await modalAc({ baslik: `${u.ucus_no} · Düzenle`, genis: true, icerik: ucusFormu(v.tur, u),
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Uçuşu sil', deger: 'sil', sinif: 'tehlike' }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
                gonder: (f) => api(`/api/ucuslar/${u.id}`, { yontem: 'PUT', govde: formVerisi(f) }) });
              if (r === 'sil') {
                try { await api(`/api/ucuslar/${u.id}`, { yontem: 'DELETE' }); } catch (err) {
                  if (!err.veri?.onay_gerekli) throw err;
                  const ok = await modalAc({ baslik: 'Uçuşu sil', icerik: `<div class="bilgi-kutu kirmizi">${esc(err.message)}</div>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Sil', deger: true, sinif: 'tehlike' }] });
                  if (!ok) return;
                  await api(`/api/ucuslar/${u.id}?onay=1`, { yontem: 'DELETE' });
                }
                toast('Uçuş silindi'); yenile();
              } else if (r) { toast('Uçuş güncellendi'); yenile(); }
              break;
            }
            case 'toplu-ata': {
              const hedef = el.querySelector('[data-toplu-ucus]').value;
              const r = await api(`/api/ucuslar/${hedef}/yolcular`, { yontem: 'POST', govde: { kayit_idler: [...durum.secili], tasi: !el.querySelector('[data-aktarma]').checked } });
              durum.secili.clear(); toast(`${r.eklenen} yolcu uçuşa eklendi`); yenile(); break;
            }
            case 'pnr': {
              const k = v.kayitlar.find((x) => x.id === ucusId);
              const atamalar = [...k.gidis, ...k.donus];
              const r = await modalAc({
                baslik: `${k.ad_soyad} · PNR`,
                icerik: `<div class="form">${atamalar.map((a) => { const u = v.ucuslar.find((x) => x.id === a.ucus_id);
                  return `<label class="alan"><span>${YON[u.yon]} · ${esc(ucusAdi(u))}</span><input type="text" name="pnr_${u.id}" value="${esc(a.pnr)}" maxlength="8" placeholder="${u.pnr ? `Grup: ${esc(u.pnr)}` : 'Yok'}" autocapitalize="characters"></label>`; }).join('')}
                  <small class="soluk">Boş bırakılırsa uçuşun grup PNR'ı geçerlidir.</small></div>`,
                dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
                gonder: async (f) => { for (const a of atamalar) await api(`/api/ucuslar/${a.ucus_id}/yolcular/${k.id}`, { yontem: 'PUT', govde: { pnr: f.elements[`pnr_${a.ucus_id}`].value } }); return true; },
              });
              if (r) { toast('PNR kaydedildi'); yenile(); }
              break;
            }
            case 'excel': await disaAktar(tur, v, ucusId, 'xlsx'); break;
            case 'pdf': await disaAktar(tur, v, ucusId, 'pdf'); break;
          }
        } catch (err) { hataGoster(err); }
      });
    },
  };
}
