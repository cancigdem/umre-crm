// ============================================================
//  TURA KAYIT FORMU — yolcu kartından veya Operasyon › Tur Yolcuları'ndan açılır
//  Yolcu bilgisi yeniden girilmez: mevcut yolcu seçilir (veya yeni yolcu bir kez kaydedilir).
// ============================================================
import { D, api, esc, ikon, modalAc, para, trTarih, ETIKET } from './ortak.js';
import { yolcuFormuAc } from './yolcu-formu.js';

const ODEME_ACIKLAMA = {
  pesin: 'Tamamı tek seferde veya kayıtla birlikte ödenir.',
  taksit: 'Vade planı Finans ekranında oluşturulur; borcu yalnızca gerçek tahsilat düşürür.',
  albaraka: 'İsteğe bağlı Albaraka finansmanı. Başvuru durumu elle takip edilir; banka bağlantısı yoktur.',
};

function turSecimHtml(turlar, seciliId) {
  if (!turlar.length) return '<div class="bilgi-kutu">Kayıt alınan (planlama, satışta veya hazırlık durumunda) gelecek tarihli tur yok.</div>';
  return `<label class="alan"><span>Tur *</span><select name="tur_id" required>
    <option value="">Tur seçin</option>
    ${turlar.map((t) => {
      const dolu = t.yolcu >= t.kapasite;
      const engel = t.kayitli ? ' — zaten kayıtlı' : dolu ? ' — kontenjan dolu' : '';
      return `<option value="${t.id}" ${t.id === seciliId ? 'selected' : ''} ${engel ? 'disabled' : ''}>${esc(t.ad)} · ${trTarih(t.baslangic)} (${t.yolcu}/${t.kapasite})${engel}</option>`;
    }).join('')}</select></label>`;
}

function detayHtml(t) {
  if (!t) return '';
  const yonetici = D.kullanici.rol === 'yonetici';
  return `
    <div class="alan"><span>Oda tipi *</span><div class="secim-kutulari">
      ${[2, 3, 4].map((tip) => {
        const f = t.fiyatlar.find((x) => x.oda_tipi === tip);
        return `<label class="secim-kutu ${f ? '' : 'pasif'}"><input type="radio" name="oda_tipi" value="${tip}" ${f ? '' : 'disabled'} data-fiyat="${f?.fiyat ?? ''}">
          <b>${tip} kişilik</b><small>${f ? para(f.fiyat, f.para_birimi) : 'Satışta değil'}</small></label>`;
      }).join('')}</div></div>
    ${yonetici ? `<label class="alan"><span>Fiyat (${esc(t.fiyatlar[0]?.para_birimi || 'TRY')})</span><input type="number" name="fiyat" min="0" step="1" placeholder="Oda tipi seçince liste fiyatı gelir">
      <small>Liste fiyatından farklı bir fiyat yalnızca yönetici tarafından girilebilir ve işlem geçmişine yazılır.</small></label>` : ''}
    <div class="alan"><span>Ödeme şekli *</span><div class="secim-kutulari">
      ${Object.entries(ETIKET.odemeTuru).map(([k, ad], i) => `<label class="secim-kutu"><input type="radio" name="odeme_turu" value="${k}" ${i === 0 ? 'checked' : ''}><b>${ad}</b><small>${ODEME_ACIKLAMA[k]}</small></label>`).join('')}
    </div></div>
    <div class="satir">
      <label class="alan"><span>Kafile</span><select name="kafile_id"><option value="">Sonra belirlenecek</option>${t.kafileler.map((k) => `<option value="${k.id}">${esc(k.ad)}</option>`).join('')}</select></label>
      <label class="alan"><span>Kayıt durumu</span><select name="durum"><option value="on_kayit">Ön kayıt</option><option value="kesin">Kesin kayıt</option></select></label>
    </div>
    <label class="alan"><span>Beraber kalmak istediği kişiler</span><input type="text" name="beraber_tercih" maxlength="300" placeholder="Ör. eşi Ahmet Kaya ile aynı odada"><small>Odalama (Aşama 4) yapılırken gösterilir.</small></label>
    <label class="alan"><span>Not</span><textarea name="notlar" rows="2" maxlength="1000"></textarea></label>`;
}

/**
 * Tura kayıt penceresini açar.
 *  yolcu: { id, ad_soyad } verilirse yolcu sabittir; verilmezse aranarak seçilir.
 *  turId: verilirse tur sabittir.
 * Kayıt olursa { id, uyarilar, yolcu_id } döner.
 */
export async function turaKaydet({ yolcu = null, turId = null } = {}) {
  const { satirlar: turlar } = await api(`/api/kayit-acik-turlar${yolcu ? `?yolcu=${yolcu.id}` : ''}`);
  let secili = yolcu;
  const sabitTur = turId ? turlar.find((t) => t.id === turId) : null;
  if (turId && !sabitTur) throw new Error('Bu tura şu anda kayıt alınmıyor (tur durumu veya tarihi uygun değil)');

  return modalAc({
    baslik: sabitTur ? `${sabitTur.ad} · Yolcu ekle` : `${yolcu.ad_soyad} · Tura kaydet`,
    genis: true,
    icerik: `<div class="form">
      ${yolcu ? '' : `<div class="alan"><span>Yolcu *</span>
        <div class="yolcu-ara"><input type="search" data-ara placeholder="Ad, soyad, telefon, kayıt no veya pasaport no" autocomplete="off" aria-label="Yolcu ara">
          <button type="button" class="dugme" data-is="yeni-yolcu">${ikon('arti', 15, 2)}Yeni yolcu</button></div>
        <div class="arama-sonuc" data-sonuc></div>
        <div data-secili></div>
        <small class="soluk">Yolcu sistemde kayıtlıysa bilgileri yeniden girilmez; listeden seçin.</small></div>`}
      ${sabitTur ? `<input type="hidden" name="tur_id" value="${sabitTur.id}">` : turSecimHtml(turlar, null)}
      <div class="form" data-detay>${sabitTur ? detayHtml(sabitTur) : ''}</div>
    </div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Tura kaydet', gonder: true, sinif: 'ana-dugme' }],
    hazir: (form) => {
      const detay = form.querySelector('[data-detay]');
      const turBul = () => turlar.find((t) => t.id === Number(form.elements.tur_id?.value));
      form.querySelector('select[name=tur_id]')?.addEventListener('change', () => { detay.innerHTML = detayHtml(turBul()); });
      form.addEventListener('change', (e) => {
        if (e.target.name === 'oda_tipi' && form.elements.fiyat) form.elements.fiyat.value = e.target.dataset.fiyat;
      });
      if (yolcu) return;
      // Yolcu arama
      const ara = form.querySelector('[data-ara]');
      const sonuc = form.querySelector('[data-sonuc]');
      const seciliEl = form.querySelector('[data-secili]');
      const sec = (y) => {
        secili = y;
        sonuc.innerHTML = ''; ara.value = '';
        seciliEl.innerHTML = `<div class="secili-yolcu">${ikon('kisi', 16, 2)}<b>${esc(y.ad_soyad)}</b><span class="kod soluk">${esc(y.kayit_no || '')}</span>
          <button type="button" class="baglanti-dugme" data-is="degistir">Değiştir</button></div>`;
        ara.closest('.yolcu-ara').classList.add('gizli');
      };
      let zaman, son = [];
      ara.addEventListener('input', () => {
        clearTimeout(zaman);
        zaman = setTimeout(async () => {
          const q = ara.value.trim();
          if (q.length < 2) { sonuc.innerHTML = ''; return; }
          const v = await api(`/api/yolcular?ara=${encodeURIComponent(q)}`);
          son = v.satirlar.slice(0, 8);
          sonuc.innerHTML = son.length ? son.map((y, i) => `<button type="button" class="sonuc-oge" data-i="${i}"><b>${esc(y.ad_soyad)}</b>
            <span class="soluk">${esc(y.kayit_no)}${y.dogum_tarihi ? ` · ${trTarih(y.dogum_tarihi)}` : ''}${y.telefon ? ` · ${esc(y.telefon)}` : ''}</span></button>`).join('')
            : '<p class="soluk">Bulunamadı. Yolcu ilk kez geliyorsa “Yeni yolcu” ile bir kez kaydedin.</p>';
        }, 200);
      });
      sonuc.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) sec(son[Number(b.dataset.i)]); });
      form.addEventListener('click', async (e) => {
        const is = e.target.closest('[data-is]')?.dataset.is;
        if (is === 'degistir') { secili = null; seciliEl.innerHTML = ''; ara.closest('.yolcu-ara').classList.remove('gizli'); ara.focus(); }
        if (is === 'yeni-yolcu') {
          const r = await yolcuFormuAc();
          if (r) { const v = await api(`/api/yolcular/${r.id}`); sec({ id: r.id, ad_soyad: v.yolcu.ad_soyad, kayit_no: v.yolcu.kayit_no }); }
        }
      });
    },
    gonder: async (form) => {
      const f = form.elements;
      if (!secili) throw new Error('Yolcu seçin');
      const turIdSec = Number(f.tur_id?.value);
      if (!turIdSec) throw new Error('Tur seçin');
      if (!f.oda_tipi?.value) throw new Error('Oda tipini seçin');
      const govde = {
        yolcu_id: secili.id, oda_tipi: Number(f.oda_tipi.value), odeme_turu: f.odeme_turu.value, kafile_id: f.kafile_id.value || null,
        durum: f.durum.value, beraber_tercih: f.beraber_tercih.value, notlar: f.notlar.value,
      };
      if (f.fiyat && f.fiyat.value !== '') govde.fiyat = Number(f.fiyat.value);
      const r = await api(`/api/turlar/${turIdSec}/kayitlar`, { yontem: 'POST', govde });
      return { ...r, yolcu_id: secili.id };
    },
  });
}
