// ============================================================
//  TURLAR — tur listesi, oluşturma, düzenleme ve oda tipine göre fiyatlar
//  Bir turun yolcu/kafile/otobüs işleri Operasyon ekranında yapılır (aynı ekran tekrarlanmaz).
// ============================================================
import { D, api, esc, ikon, trTarih, para, rozet, toast, modalAc, hataGoster, formVerisi, bugun, gunFarki } from '../ortak.js';

export const TUR_DURUM = { planlama: ['Planlama', 'gri'], satista: ['Satışta', 'mavi'], hazirlik: ['Hazırlık', 'altin'], yolda: ['Yolda', 'yesil'], tamamlandi: ['Tamamlandı', 'gri'], iptal: ['İptal', 'kirmizi'] };
let gecmisGoster = false;

/** Tur seçicisini günceller; istenirse turu seçip bir adrese gider */
export function turlarDegisti(sec = null, git = null) {
  window.dispatchEvent(new CustomEvent('turlar-degisti', { detail: { sec, git } }));
}

function turFormu(t = null, fiyatlar = []) {
  const f = (tip) => fiyatlar.find((x) => x.oda_tipi === tip)?.fiyat ?? '';
  const pb = fiyatlar[0]?.para_birimi || 'TRY';
  const v = t || { durum: 'planlama', kapasite: 45, bulusma_saati: '' };
  return `<div class="form">
    <label class="alan"><span>Tur adı *</span><input type="text" name="ad" value="${esc(v.ad)}" required maxlength="120" placeholder="Ör. Şubat Umresi · 14 Gün"></label>
    <div class="satir uc">
      <label class="alan"><span>Gidiş tarihi *</span><input type="date" name="baslangic" value="${esc(v.baslangic)}" required></label>
      <label class="alan"><span>Dönüş tarihi *</span><input type="date" name="bitis" value="${esc(v.bitis)}" required></label>
      <label class="alan"><span>Kontenjan *</span><input type="number" name="kapasite" value="${esc(v.kapasite)}" min="1" max="1000" required></label>
    </div>
    <div class="satir uc">
      <label class="alan"><span>Durum</span><select name="durum">${Object.entries(TUR_DURUM).map(([k, [ad]]) => `<option value="${k}" ${k === v.durum ? 'selected' : ''}>${ad}</option>`).join('')}</select></label>
      <label class="alan"><span>Evrak son teslim</span><input type="date" name="evrak_son_teslim" value="${esc(v.evrak_son_teslim)}"></label>
      <label class="alan"><span>Buluşma saati</span><input type="text" name="bulusma_saati" value="${esc(v.bulusma_saati)}" placeholder="06:30" maxlength="5"></label>
    </div>
    <label class="alan"><span>Buluşma yeri</span><input type="text" name="bulusma_yeri" value="${esc(v.bulusma_yeri)}" maxlength="200" placeholder="Ör. İstanbul Havalimanı, dış hatlar gidiş, acente masası"></label>
    <fieldset class="grup"><legend>Kişi başı fiyat (oda tipine göre)</legend>
      <div class="satir dort">
        <label class="alan"><span>Para birimi</span><select name="para_birimi">${['TRY', 'USD', 'EUR', 'SAR'].map((p) => `<option ${p === pb ? 'selected' : ''}>${p}</option>`).join('')}</select></label>
        ${[2, 3, 4].map((tip) => `<label class="alan"><span>${tip} kişilik oda</span><input type="number" name="fiyat_${tip}" value="${esc(f(tip))}" min="0" step="1" placeholder="Satılmıyor"></label>`).join('')}
      </div>
      <small class="soluk">Boş bırakılan oda tipi satışa kapalıdır. ${t ? 'Fiyat değişikliği yalnızca yeni kayıtlara uygulanır; mevcut yolcuların fiyatı değişmez.' : ''}</small>
    </fieldset>
    <label class="alan"><span>Notlar</span><textarea name="notlar" rows="2" maxlength="2000">${esc(v.notlar)}</textarea></label>
  </div>`;
}

const formGovde = (f) => {
  const v = formVerisi(f);
  return { ...v, kapasite: Number(v.kapasite), fiyatlar: [2, 3, 4].map((tip) => ({ oda_tipi: tip, fiyat: v[`fiyat_${tip}`], para_birimi: v.para_birimi })) };
};

async function turDuzenle(t) {
  const { fiyatlar } = await api(`/api/turlar/${t.id}`);
  return modalAc({
    baslik: `${t.ad} · Düzenle`, genis: true, icerik: turFormu(t, fiyatlar),
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
    gonder: async (f) => {
      const govde = formGovde(f);
      try { return await api(`/api/turlar/${t.id}`, { yontem: 'PUT', govde }); } catch (e) {
        if (!e.veri?.onay_gerekli) throw e;
        const onay = await modalAc({ baslik: 'Turu iptal et', icerik: `<p>${esc(e.message)}</p>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Turu iptal et', deger: true, sinif: 'tehlike' }] });
        if (!onay) throw new Error('İptal edilmedi');
        return api(`/api/turlar/${t.id}`, { yontem: 'PUT', govde: { ...govde, iptal_onay: true } });
      }
    },
  });
}

export async function sayfa() {
  const { satirlar } = await api('/api/turlar');
  const yonetici = D.kullanici.rol === 'yonetici';
  const B = bugun();
  const aktif = satirlar.filter((t) => !['tamamlandi', 'iptal'].includes(t.durum));
  const gecmis = satirlar.filter((t) => ['tamamlandi', 'iptal'].includes(t.durum));
  const kart = (t) => {
    const [dAd, dRenk] = TUR_DURUM[t.durum];
    const gun = gunFarki(t.baslangic, t.bitis) + 1;
    const yuzde = Math.min(100, Math.round((t.yolcu / t.kapasite) * 10) * 10);
    const ne = t.baslangic > B ? `${gunFarki(B, t.baslangic)} gün sonra` : t.bitis >= B ? 'Şu an yolda' : 'Döndü';
    return `<article class="kart tur-kart">
      <div class="tur-kart-bas"><div><h2>${esc(t.ad)}</h2><span class="kod soluk">${esc(t.kod)}</span></div>${rozet(dAd, dRenk)}</div>
      <div class="tur-kart-bilgi">
        <div><span>Tarih</span><b>${trTarih(t.baslangic)} – ${trTarih(t.bitis)}</b><small class="soluk">${gun} gün · ${ne}</small></div>
        <div><span>Doluluk</span><b>${t.yolcu} / ${t.kapasite}</b><div class="doluluk"><i class="d${yuzde}"></i></div>${t.on_kayit ? `<small class="soluk">${t.on_kayit} ön kayıt</small>` : ''}</div>
        <div><span>Fiyat (kişi başı)</span>${t.fiyatlar.length ? t.fiyatlar.map((f) => `<small><b>${f.oda_tipi}'li:</b> ${para(f.fiyat, f.para_birimi)}</small>`).join('') : '<small class="soluk">—</small>'}</div>
      </div>
      <div class="eylemler">
        <button class="dugme kucuk ana-dugme" data-is="operasyon" data-id="${t.id}">${ikon('operasyon', 15, 2)}Operasyona git</button>
        ${yonetici ? `<button class="dugme kucuk" data-is="duzenle" data-id="${t.id}">Düzenle</button>` : ''}
        ${yonetici && !t.yolcu ? `<button class="dugme kucuk tehlike" data-is="sil" data-id="${t.id}">Sil</button>` : ''}
      </div></article>`;
  };
  return {
    baslik: 'Turlar',
    html: `<div class="sayfa-bas"><div><h1>Turlar</h1><p>Tur tarihleri, kontenjan ve fiyatlar. Yolcu, kafile ve otobüs işleri Operasyon ekranındadır.</p></div>
      <div class="eylemler">${yonetici ? `<button class="dugme ana-dugme" data-is="yeni">${ikon('arti', 16, 2)}Yeni tur</button>` : ''}</div></div>
      <section class="tur-izgara">${aktif.map(kart).join('') || `<div class="kart"><div class="bos">${ikon('tur', 30)}<h2>Aktif tur yok</h2>${yonetici ? '<p>“Yeni tur” ile başlayın.</p>' : ''}</div></div>`}</section>
      ${gecmis.length ? `<button class="baglanti-dugme hizala-sol" data-is="gecmis">${gecmisGoster ? 'Geçmiş ve iptal edilen turları gizle' : `Geçmiş ve iptal edilen turlar (${gecmis.length})`}</button>
        ${gecmisGoster ? `<section class="tur-izgara">${gecmis.map(kart).join('')}</section>` : ''}` : ''}`,
    sonra: (el, yenile) => el.addEventListener('click', async (e) => {
      const b = e.target.closest('[data-is]');
      if (!b) return;
      const t = satirlar.find((x) => x.id === Number(b.dataset.id));
      try {
        if (b.dataset.is === 'gecmis') { gecmisGoster = !gecmisGoster; yenile(); }
        if (b.dataset.is === 'operasyon') turlarDegisti(t.id, '#/operasyon/yolcular');
        if (b.dataset.is === 'yeni') {
          const r = await modalAc({ baslik: 'Yeni tur', genis: true, icerik: turFormu(), dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Oluştur', gonder: true, sinif: 'ana-dugme' }],
            gonder: (f) => api('/api/turlar', { yontem: 'POST', govde: formGovde(f) }) });
          if (r) { toast('Tur oluşturuldu'); turlarDegisti(r.id); }
        }
        if (b.dataset.is === 'duzenle' && t) { if (await turDuzenle(t)) { toast('Tur güncellendi'); turlarDegisti(); } }
        if (b.dataset.is === 'sil' && t) {
          const ok = await modalAc({ baslik: 'Turu sil', icerik: `<p><b>${esc(t.ad)}</b> silinecek. Yalnızca hiç yolcu kaydı olmayan turlar silinebilir.</p>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Sil', deger: true, sinif: 'tehlike' }] });
          if (ok) { await api(`/api/turlar/${t.id}`, { yontem: 'DELETE' }); toast('Tur silindi'); turlarDegisti(); }
        }
      } catch (err) { hataGoster(err); }
    }),
  };
}
