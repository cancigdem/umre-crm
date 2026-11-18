// ============================================================
//  YOLCU KARTI (CRM) — kimlik, geçmiş turlar, ödemeler, görüşmeler, talepler, mesajlar
// ============================================================
import { D, api, esc, ikon, trTarih, trZaman, para, rozet, basHarf, toast, modalAc, hataGoster, formVerisi, ETIKET, bugun, gunFarki } from '../ortak.js';
import { yolcuFormuAc } from '../yolcu-formu.js';
import { turaKaydet } from '../tur-kaydi-formu.js';

let aktifSekme = 'turlar';
let sonYolcu = null;
const ZAMAN = { gecmis: ['Geçmiş tur', 'gri'], yolda: ['Şu an yolda', 'yesil'], gelecek: ['Gelecek tur', 'mavi'] };

const satir = (etiket, deger) => `<div class="bilgi-satir"><span>${esc(etiket)}</span><span>${deger}</span></div>`;
const yasHesap = (d) => (d ? Math.floor(gunFarki(d, bugun()) / 365.25) : null);

function kimlikKarti(v) {
  const y = v.yolcu;
  const yas = yasHesap(y.dogum_tarihi);
  return `<section class="kart">
    <div class="kart-bas"><h2>Kimlik ve iletişim</h2>${y.anonim ? '' : `<button class="dugme kucuk" data-is="duzenle">Düzenle</button>`}</div>
    <div class="kart-ic sik">
      ${satir('Kayıt no', `<span class="kod">${esc(y.kayit_no)}</span>`)}
      ${satir('Cinsiyet', esc(ETIKET.cinsiyet[y.cinsiyet] || '—'))}
      ${satir('Doğum tarihi', y.dogum_tarihi ? `${trTarih(y.dogum_tarihi)} <span class="soluk">(${yas} yaş)</span>` : '—')}
      ${satir('Uyruk', esc(y.uyruk || '—'))}
      ${satir('Pasaport', y.pasaport_maske ? `<span class="kod" id="pasaport-deger">${esc(y.pasaport_maske)}</span> <button class="baglanti-dugme" data-is="pasaport">Göster</button>` : '<span class="soluk">Girilmemiş</span>')}
      ${satir('Pasaport bitiş', y.pasaport_bitis ? `${trTarih(y.pasaport_bitis)}${v.pasaport_uyari ? ` ${rozet('Süre yetersiz', 'kirmizi')}` : ''}` : '—')}
      ${satir('Telefon', y.telefon ? `<a href="tel:${esc(y.telefon.replace(/\s/g, ''))}">${esc(y.telefon)}</a>` : '—')}
      ${satir('E-posta', y.eposta ? `<a href="mailto:${esc(y.eposta)}">${esc(y.eposta)}</a>` : '—')}
      ${satir('Adres', esc(y.adres || '—'))}
      ${satir('Acil durum', y.acil_ad ? `${esc(y.acil_ad)}${y.acil_yakinlik ? ` (${esc(y.acil_yakinlik)})` : ''}<br><span class="soluk">${esc(y.acil_tel || '')}</span>` : '—')}
      ${satir('Mesaj izni', y.iletisim_izni ? rozet(`Var · ${trTarih(y.iletisim_izin_tarihi)}`, 'yesil') : rozet('Yok — mesaj gönderilmez', 'kirmizi'))}
      ${satir('KVKK bildirimi', y.kvkk_onay_tarihi ? trTarih(y.kvkk_onay_tarihi) : rozet('Kayıtlı değil', 'altin'))}
      ${y.notlar ? `<div class="not-kutu">${esc(y.notlar)}</div>` : ''}
    </div></section>`;
}

function turlarHtml(v) {
  if (!v.turlar.length) return `<div class="bos">${ikon('tur', 28)}<p>Bu yolcu henüz bir tura kaydedilmedi.</p>${v.yolcu.anonim ? '' : `<button class="dugme ana-dugme" data-is="tura-kaydet">${ikon('arti', 15, 2)}Tura kaydet</button>`}</div>`;
  return v.turlar.map((k) => {
    const [zAd, zRenk] = ZAMAN[k.zaman];
    const o = k.odeme;
    return `<article class="tur-kayit ${k.durum === 'iptal' ? 'iptal' : ''}">
      <div class="tur-kayit-bas"><div><b>${esc(k.tur_ad)}</b><small class="soluk blok">${esc(k.tur_kod)} · ${trTarih(k.baslangic)} – ${trTarih(k.bitis)}${k.kafile_ad ? ` · ${esc(k.kafile_ad)}` : ''}</small></div>
        <div class="rozetler">${rozet(zAd, zRenk)} ${k.durum !== 'kesin' ? rozet(ETIKET.kayitDurum[k.durum], k.durum === 'iptal' ? 'kirmizi' : 'altin') : ''}</div></div>
      <div class="tur-kayit-ic">
        <div><span>Oda</span><b>${k.oda_tipi} kişilik</b></div>
        <div><span>Ödeme</span><b>${esc(ETIKET.odemeTuru[k.odeme_turu])}</b></div>
        <div><span>Tutar</span><b>${para(o.fiyat, o.para_birimi)}</b></div>
        <div><span>Ödenen</span><b>${para(o.odenen, o.para_birimi)}</b></div>
        <div><span>Kalan</span><b class="${o.kalan > 0 ? 'kirmizi-yazi' : 'yesil-yazi'}">${para(Math.max(0, o.kalan), o.para_birimi)}</b></div>
      </div>
      <div class="rozetler">${rozet(ETIKET.odemeDurum[o.durum], ETIKET.odemeRenk[o.durum])}
        ${k.eksik_evrak ? rozet(`${k.eksik_evrak} eksik evrak`, 'kirmizi') : rozet('Evrak tam', 'yesil')}
        ${k.vize_durum ? rozet(ETIKET.vize[k.vize_durum], ETIKET.vizeRenk[k.vize_durum]) : ''}
        ${k.nusuk_durum ? rozet(ETIKET.nusuk[k.nusuk_durum], k.nusuk_durum === 'kayitli' ? 'yesil' : k.nusuk_durum === 'hatali' ? 'kirmizi' : 'gri') : ''}
        ${k.albaraka_durum ? rozet(`Albaraka: ${ETIKET.albaraka[k.albaraka_durum]} (elle girildi)`, 'altin') : ''}
        <a class="dugme kucuk" href="#/finans/${k.id}">${ikon('finans', 14)}Ödemeler</a></div>
    </article>`;
  }).join('');
}

function gorusmelerHtml(v) {
  const ekle = v.yolcu.anonim ? '' : `<div class="sekme-eylem"><button class="dugme kucuk ana-dugme" data-is="gorusme">${ikon('arti', 15, 2)}Görüşme ekle</button></div>`;
  if (!v.gorusmeler.length) return `${ekle}<div class="bos">${ikon('mesaj', 28)}<p>Kayıtlı görüşme yok.</p></div>`;
  return `${ekle}<ol class="zaman-cizgisi">${v.gorusmeler.map((g) => `<li>
    <div class="zc-bas"><b>${esc(g.konu)}</b><span class="soluk">${trZaman(g.zaman)}</span></div>
    <div class="rozetler">${rozet(ETIKET.kanal[g.kanal], 'mavi')} ${rozet(g.yon === 'giden' ? 'Biz aradık' : 'Yolcu ulaştı', 'gri')} ${g.tur_ad ? rozet(g.tur_ad, 'gri') : ''}
      ${g.sonraki_takip ? rozet(`Takip: ${trTarih(g.sonraki_takip)}`, g.sonraki_takip < bugun() ? 'kirmizi' : 'altin') : ''}</div>
    ${g.ozet ? `<p>${esc(g.ozet)}</p>` : ''}<small class="soluk">${esc(g.personel)}</small></li>`).join('')}</ol>`;
}

function taleplerHtml(v) {
  const ekle = v.yolcu.anonim ? '' : `<div class="sekme-eylem"><button class="dugme kucuk ana-dugme" data-is="talep">${ikon('arti', 15, 2)}Talep ekle</button></div>`;
  if (!v.talepler.length) return `${ekle}<div class="bos">${ikon('talep', 28)}<p>Kayıtlı talep yok.</p></div>`;
  const B = bugun();
  return `${ekle}<div class="liste">${v.talepler.map((t) => `<div class="liste-oge">
    <div class="zc-bas"><b>${esc(t.kategori)}</b>${rozet(ETIKET.talepDurum[t.durum], ETIKET.talepDurumRenk[t.durum])}</div>
    <p>${esc(t.aciklama)}</p>
    <div class="rozetler">${rozet(`Öncelik: ${ETIKET.oncelik[t.oncelik]}`, ETIKET.oncelikRenk[t.oncelik])}
      ${t.son_tarih ? rozet(`Son tarih: ${trTarih(t.son_tarih)}`, t.son_tarih < B && ['acik', 'islemde'].includes(t.durum) ? 'kirmizi' : 'gri') : ''}
      ${t.tur_ad ? rozet(t.tur_ad, 'gri') : ''} <span class="soluk">Sorumlu: ${esc(t.atanan_ad || '—')} · Açan: ${esc(t.olusturan)}, ${trTarih(t.olusturma)}</span></div>
    ${['acik', 'islemde'].includes(t.durum) ? `<div class="eylemler">
      ${t.durum === 'acik' ? `<button class="dugme kucuk" data-is="talep-durum" data-id="${t.id}" data-durum="islemde">İşleme al</button>` : ''}
      <button class="dugme kucuk" data-is="talep-durum" data-id="${t.id}" data-durum="cozuldu">Çözüldü</button>
      <button class="dugme kucuk" data-is="talep-durum" data-id="${t.id}" data-durum="iptal">İptal</button></div>` : ''}
  </div>`).join('')}</div>`;
}

function mesajlarHtml(v) {
  if (!v.mesajlar.length) return `<div class="bos">${ikon('mesaj', 28)}<p>Bu yolcuya hazırlanmış mesaj yok.</p><small>Otomatik mesaj taslakları Aşama 8 ile gelecek.</small></div>`;
  return `<div class="liste">${v.mesajlar.map((m) => `<div class="liste-oge"><div class="zc-bas"><b>${esc(ETIKET.kanal[m.kanal] || m.kanal)}</b>${rozet(ETIKET.mesajDurum[m.durum], m.durum === 'gonderildi' ? 'yesil' : 'gri')}</div>
    <p>${esc(m.metin)}</p><small class="soluk">${trZaman(m.planlanan)}${m.gonderen ? ` · ${esc(m.gonderen)}` : ''}</small></div>`).join('')}</div>`;
}

function islemlerHtml(v) {
  return `<div class="tablo-kap"><table class="tablo"><thead><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th></tr></thead><tbody>
    ${v.islemler.map((r) => `<tr><td class="soluk">${trZaman(r.zaman)}</td><td class="kod">${esc(r.kullanici_adi)}</td><td>${esc(r.islem)}${r.ozet ? `<small class="soluk blok">${esc(r.ozet)}</small>` : ''}</td></tr>`).join('')}
    </tbody></table></div>`;
}

function sekmeler(v) {
  const l = [['turlar', `Turlar (${v.turlar.length})`, turlarHtml], ['gorusmeler', `Görüşmeler (${v.gorusmeler.length})`, gorusmelerHtml],
    ['talepler', `Talepler (${v.talepler.filter((t) => ['acik', 'islemde'].includes(t.durum)).length} açık)`, taleplerHtml], ['mesajlar', 'Mesajlar', mesajlarHtml]];
  if (v.islemler) l.push(['islemler', 'İşlem geçmişi', islemlerHtml]);
  return l;
}

function sagPanel(v) {
  const l = sekmeler(v);
  if (!l.some(([k]) => k === aktifSekme)) aktifSekme = 'turlar';
  return `<nav class="ic-sekmeler" role="tablist">${l.map(([k, ad]) => `<button role="tab" aria-selected="${k === aktifSekme}" class="${k === aktifSekme ? 'aktif' : ''}" data-sekme="${k}">${esc(ad)}</button>`).join('')}</nav>
    <div class="kart sekme-govde">${l.find(([k]) => k === aktifSekme)[2](v)}</div>`;
}

// ---------- Formlar ----------
const turSecenek = (v) => `<option value="">Genel (tura bağlı değil)</option>${v.turlar.filter((k) => k.durum !== 'iptal').map((k) => `<option value="${k.id}">${esc(k.tur_ad)} · ${trTarih(k.baslangic)}</option>`).join('')}`;

function gorusmeFormu(v) {
  return modalAc({
    baslik: 'Görüşme kaydı',
    icerik: `<div class="form">
      <div class="satir"><label class="alan"><span>Kanal</span><select name="kanal">${Object.entries(ETIKET.kanal).map(([k, a]) => `<option value="${k}">${a}</option>`).join('')}</select></label>
        <label class="alan"><span>Yön</span><select name="yon"><option value="gelen">Yolcu bize ulaştı</option><option value="giden">Biz ulaştık</option></select></label></div>
      <label class="alan"><span>Konu *</span><input type="text" name="konu" required maxlength="120" placeholder="Ör. oda tercihi, ödeme, evrak"></label>
      <label class="alan"><span>Görüşme özeti</span><textarea name="ozet" rows="3" maxlength="2000"></textarea></label>
      <div class="satir"><label class="alan"><span>İlgili tur</span><select name="tur_kayit_id">${turSecenek(v)}</select></label>
        <label class="alan"><span>Sonraki takip tarihi</span><input type="date" name="sonraki_takip"></label></div></div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
    gonder: async (f) => api(`/api/yolcular/${v.yolcu.id}/gorusmeler`, { yontem: 'POST', govde: formVerisi(f) }),
  });
}

function talepFormu(v) {
  const kategoriler = ['Oda / konaklama', 'Uçuş', 'Sağlık / özel ihtiyaç', 'Ödeme', 'Evrak / vize', 'Şikâyet', 'Diğer'];
  return modalAc({
    baslik: 'Yeni talep',
    icerik: `<div class="form">
      <div class="satir"><label class="alan"><span>Kategori *</span><select name="kategori">${kategoriler.map((k) => `<option>${k}</option>`).join('')}</select></label>
        <label class="alan"><span>Öncelik</span><select name="oncelik">${Object.entries(ETIKET.oncelik).map(([k, a]) => `<option value="${k}" ${k === 'normal' ? 'selected' : ''}>${a}</option>`).join('')}</select></label></div>
      <label class="alan"><span>Açıklama *</span><textarea name="aciklama" rows="3" required maxlength="2000"></textarea></label>
      <div class="satir"><label class="alan"><span>Sorumlu</span><select name="atanan_id"><option value="">—</option>${v.kullanicilar.map((k) => `<option value="${k.id}" ${k.id === D.kullanici.id ? 'selected' : ''}>${esc(k.ad_soyad)}</option>`).join('')}</select></label>
        <label class="alan"><span>Son tarih</span><input type="date" name="son_tarih"></label></div>
      <label class="alan"><span>İlgili tur</span><select name="tur_kayit_id">${turSecenek(v)}</select></label></div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
    gonder: async (f) => api(`/api/yolcular/${v.yolcu.id}/talepler`, { yontem: 'POST', govde: formVerisi(f) }),
  });
}

function anonimFormu(v) {
  return modalAc({
    baslik: 'Kişisel verileri anonimleştir (KVKK)',
    icerik: `<div class="bilgi-kutu kirmizi">Bu işlem <b>geri alınamaz</b>. Ad, iletişim, pasaport ve doğum bilgileri ile görüşme/talep/mesaj içerikleri silinir.
      Mali kayıtlar (tutar, tarih, makbuz) yasal saklama yükümlülüğü için kişiye bağlanmadan kalır.</div>
      <label class="alan"><span>Onaylamak için kayıt numarasını yazın: <b class="kod">${esc(v.yolcu.kayit_no)}</b></span><input type="text" name="onay" autocomplete="off" required></label>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Anonimleştir', gonder: true, sinif: 'tehlike' }],
    gonder: async (f) => api(`/api/yolcular/${v.yolcu.id}/anonimlestir`, { yontem: 'POST', govde: formVerisi(f) }),
  });
}

// ---------- Sayfa ----------
export async function sayfa({ param }) {
  if (sonYolcu !== param[0]) { aktifSekme = 'turlar'; sonYolcu = param[0]; }
  const v = await api(`/api/yolcular/${encodeURIComponent(param[0] || '')}`);
  const y = v.yolcu;
  const yonetici = D.kullanici.rol === 'yonetici';
  const acikTalep = v.talepler.filter((t) => ['acik', 'islemde'].includes(t.durum)).length;
  const kalanBorc = v.turlar.filter((k) => k.durum !== 'iptal' && k.zaman !== 'gecmis' && k.odeme.kalan > 0);

  const html = `
    <a class="geri" href="#/yolcular">← Yolcular</a>
    <div class="yolcu-bas kart">
      <span class="avatar buyuk">${esc(basHarf(y.ad_soyad))}</span>
      <div class="yolcu-bas-ad"><h1>${esc(y.ad_soyad)}</h1>
        <div class="rozetler"><span class="kod soluk">${esc(y.kayit_no)}</span>
          ${y.demo ? rozet('Demo kayıt', 'gri') : ''}${y.anonim ? rozet(`Anonimleştirildi · ${trTarih(y.anonim_tarihi)}`, 'kirmizi') : ''}
          ${v.turlar.length > 1 ? rozet(`${v.turlar.length}. turu`, 'altin') : ''}
          ${acikTalep ? rozet(`${acikTalep} açık talep`, 'altin') : ''}
          ${kalanBorc.length ? rozet(`Borç: ${kalanBorc.map((k) => para(k.odeme.kalan, k.odeme.para_birimi)).join(' + ')}`, 'kirmizi') : ''}
          ${v.pasaport_uyari ? rozet(v.pasaport_uyari, 'kirmizi') : ''}</div></div>
      <div class="eylemler">
        ${y.anonim ? '' : `<button class="dugme ana-dugme" data-is="tura-kaydet">${ikon('tur', 16)}Tura kaydet</button><button class="dugme" data-is="gorusme">${ikon('mesaj', 16)}Görüşme</button><button class="dugme" data-is="talep">${ikon('talep', 16)}Talep</button>`}
        ${yonetici && !y.anonim && !v.turlar.length ? `<button class="dugme tehlike" data-is="sil">Sil</button>` : ''}
        ${yonetici && !y.anonim && !v.turlar.some((k) => k.zaman !== 'gecmis' && k.durum !== 'iptal') ? `<button class="dugme tehlike" data-is="anonim">Anonimleştir</button>` : ''}
      </div>
    </div>
    <div class="kart-izgara">${kimlikKarti(v)}<section class="sag-panel" id="sag-panel">${sagPanel(v)}</section></div>`;

  return {
    baslik: y.ad_soyad,
    html,
    sonra: (el, yenile) => {
      el.addEventListener('click', async (e) => {
        const sek = e.target.closest('[data-sekme]');
        if (sek) { aktifSekme = sek.dataset.sekme; el.querySelector('#sag-panel').innerHTML = sagPanel(v); return; }
        const b = e.target.closest('[data-is]');
        if (!b) return;
        try {
          switch (b.dataset.is) {
            case 'duzenle': if (await yolcuFormuAc(y)) { toast('Yolcu bilgileri güncellendi'); yenile(); } break;
            case 'pasaport': {
              const r = await api(`/api/yolcular/${y.id}/pasaport`, { yontem: 'POST' });
              el.querySelector('#pasaport-deger').textContent = r.pasaport_no;
              b.remove();
              toast('Pasaport numarası gösterildi; bu işlem kayıt altına alındı');
              break;
            }
            case 'tura-kaydet': {
              const r = await turaKaydet({ yolcu: { id: y.id, ad_soyad: y.ad_soyad } });
              if (r) { aktifSekme = 'turlar'; toast(r.uyarilar?.length ? `Tura kaydedildi. Uyarı: ${r.uyarilar.join('; ')}` : 'Yolcu tura kaydedildi', r.uyarilar?.length ? 'hata' : 'ok'); yenile(); }
              break;
            }
            case 'gorusme': if (await gorusmeFormu(v)) { aktifSekme = 'gorusmeler'; toast('Görüşme kaydedildi'); yenile(); } break;
            case 'talep': if (await talepFormu(v)) { aktifSekme = 'talepler'; toast('Talep oluşturuldu'); yenile(); } break;
            case 'talep-durum':
              await api(`/api/talepler/${b.dataset.id}`, { yontem: 'PUT', govde: { durum: b.dataset.durum } });
              toast(`Talep: ${ETIKET.talepDurum[b.dataset.durum]}`); yenile(); break;
            case 'anonim': if (await anonimFormu(v)) { toast('Kişisel veriler anonimleştirildi'); yenile(); } break;
            case 'sil': {
              const ok = await modalAc({ baslik: 'Yolcu kaydını sil', icerik: `<p><b>${esc(y.ad_soyad)}</b> kaydı silinecek. Yalnızca yanlışlıkla açılmış, hiç tura kaydedilmemiş kayıtlar silinebilir.</p>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Sil', deger: true, sinif: 'tehlike' }] });
              if (ok) { await api(`/api/yolcular/${y.id}`, { yontem: 'DELETE' }); toast('Kayıt silindi'); location.hash = '#/yolcular'; }
              break;
            }
          }
        } catch (err) { hataGoster(err); }
      });
    },
  };
}
