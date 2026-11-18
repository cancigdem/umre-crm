// ============================================================
//  YOLCU FORMU — yeni kayıt ve düzenleme için tek form
//  Yazarken mükerrer kontrolü yapılır: aynı pasaport kesin engellenir,
//  benzer ad/doğum tarihi/telefon için uyarı gösterilir ve personel onayı istenir.
// ============================================================
import { api, esc, modalAc, ikon, trTarih } from './ortak.js';
import { pasaportTara } from './pasaport-tara.js';

const secili = (a, b) => (String(a ?? '') === String(b) ? 'selected' : '');

function formHtml(y = {}, yeni = !y.id) {
  return `
  <fieldset class="grup"><legend>Kimlik</legend>
    <div class="satir">
      <label class="alan"><span>Ad *</span><input type="text" name="ad" value="${esc(y.ad)}" required maxlength="60" autocomplete="off"></label>
      <label class="alan"><span>Soyad *</span><input type="text" name="soyad" value="${esc(y.soyad)}" required maxlength="60" autocomplete="off"></label>
    </div>
    <div class="satir uc">
      <label class="alan"><span>Cinsiyet</span><select name="cinsiyet"><option value="">—</option><option value="E" ${secili(y.cinsiyet, 'E')}>Erkek</option><option value="K" ${secili(y.cinsiyet, 'K')}>Kadın</option></select></label>
      <label class="alan"><span>Doğum tarihi</span><input type="date" name="dogum_tarihi" value="${esc(y.dogum_tarihi)}"></label>
      <label class="alan"><span>Uyruk</span><input type="text" name="uyruk" value="${esc(yeni ? 'TUR' : y.uyruk)}" maxlength="3" placeholder="TUR"></label>
    </div>
  </fieldset>
  <fieldset class="grup"><legend>Pasaport</legend>
    <div class="tara-satir"><button type="button" class="dugme altin" data-is="tara">${ikon('pasaport', 17, 2)}Pasaporttan doldur (kamera / görsel)</button>
      <small class="soluk">Görüntü yalnızca bu cihazda işlenir.</small></div>
    <div data-tara-not></div>
    <div class="satir uc">
      <label class="alan"><span>Pasaport no</span><input type="text" name="pasaport_no" maxlength="12" autocomplete="off" spellcheck="false"
        placeholder="${y.pasaport_maske ? esc(y.pasaport_maske) : 'U12345678'}"><small>${yeni ? 'Tarayarak veya elle girin.' : 'Değiştirmek için yeni numarayı yazın; boş bırakılırsa aynı kalır.'}</small></label>
      <label class="alan"><span>Veren ülke</span><input type="text" name="pasaport_ulke" value="${esc(yeni ? 'TUR' : y.pasaport_ulke)}" maxlength="3"></label>
      <label class="alan"><span>Geçerlilik bitişi</span><input type="date" name="pasaport_bitis" value="${esc(y.pasaport_bitis)}"></label>
    </div>
  </fieldset>
  <fieldset class="grup"><legend>İletişim</legend>
    <div class="satir">
      <label class="alan"><span>Telefon</span><input type="tel" name="telefon" value="${esc(y.telefon)}" placeholder="0532 123 45 67" autocomplete="off"></label>
      <label class="alan"><span>E-posta</span><input type="email" name="eposta" value="${esc(y.eposta)}" autocomplete="off"></label>
    </div>
    <label class="alan"><span>Adres</span><input type="text" name="adres" value="${esc(y.adres)}" maxlength="300"></label>
    <div class="satir uc">
      <label class="alan"><span>Acil durumda aranacak kişi</span><input type="text" name="acil_ad" value="${esc(y.acil_ad)}" maxlength="80"></label>
      <label class="alan"><span>Yakınlığı</span><input type="text" name="acil_yakinlik" value="${esc(y.acil_yakinlik)}" maxlength="40" placeholder="Oğlu, eşi…"></label>
      <label class="alan"><span>Telefonu</span><input type="tel" name="acil_tel" value="${esc(y.acil_tel)}"></label>
    </div>
  </fieldset>
  <fieldset class="grup"><legend>İzinler ve notlar</legend>
    ${yeni ? '<label class="onay"><input type="checkbox" name="kvkk_onay"> KVKK aydınlatma metni yolcuya bildirildi</label>' : ''}
    <label class="onay"><input type="checkbox" name="iletisim_izni" ${y.iletisim_izni ? 'checked' : ''}> Yolcu WhatsApp/SMS ile bilgilendirme mesajı almayı kabul etti</label>
    <label class="alan"><span>Notlar</span><textarea name="notlar" rows="2" maxlength="1000">${esc(y.notlar)}</textarea></label>
  </fieldset>
  <div data-mukerrer></div>`;
}

function adayHtml(adaylar) {
  if (!adaylar?.length) return '';
  const kesin = adaylar.some((a) => a.kesin);
  return `<div class="mukerrer ${kesin ? 'kesin' : ''}" role="alert">
    <b>${ikon('uyari', 16, 2)} ${kesin ? 'Bu pasaport numarası zaten kayıtlı — yeni kayıt açılamaz' : 'Bu kişi zaten kayıtlı olabilir'}</b>
    <ul>${adaylar.map((a) => `<li><a href="#/yolcu/${a.id}" data-git>${esc(a.ad_soyad)}</a> · <span class="kod">${esc(a.kayit_no)}</span>
      ${a.dogum_tarihi ? ` · ${trTarih(a.dogum_tarihi)}` : ''}${a.telefon ? ` · ${esc(a.telefon)}` : ''} <span class="soluk">(${esc(a.neden)})</span></li>`).join('')}</ul>
    ${kesin ? '<small>Mevcut kaydı açıp kullanın. Yolcu bilgisi her modülde aynı kayıttan gelir.</small>'
      : '<label class="onay"><input type="checkbox" name="mukerrer_onay"> Kontrol ettim, bu farklı bir kişi — yine de yeni kayıt aç</label>'}
  </div>`;
}

// MRZ'de Türkçe karakter yoktur: karşılaştırma için harfleri sadeleştir
const sade = (s) => String(s || '').toLocaleUpperCase('tr-TR').replace(/[ÇĞİÖŞÜ]/g, (c) => ({ Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' }[c])).replace(/[^A-Z]/g, '');

/** Taranan pasaport bilgisini forma yazar. Düzenlemede ad/soyad ezilmez (Türkçe karakterler korunur). */
function taramayiUygula(form, t, yeni) {
  const f = form.elements;
  const yaz = (ad, deger, kosul = true) => {
    if (!deger || !kosul) return;
    f[ad].value = deger;
    f[ad].classList.add('mrz-doldu');
  };
  const bosken = (ad) => !f[ad].value.trim();
  yaz('pasaport_no', t.pasaport_no); yaz('pasaport_ulke', t.pasaport_ulke); yaz('pasaport_bitis', t.pasaport_bitis);
  yaz('ad', t.ad, yeni || bosken('ad')); yaz('soyad', t.soyad, yeni || bosken('soyad'));
  yaz('dogum_tarihi', t.dogum_tarihi, yeni || bosken('dogum_tarihi'));
  yaz('cinsiyet', t.cinsiyet, yeni || bosken('cinsiyet')); yaz('uyruk', t.uyruk, yeni || bosken('uyruk'));
  const notlar = [];
  if (yeni) notlar.push('Ad ve soyad pasaporttan okundu: Türkçe karakterleri (Ş, Ğ, İ, ı, Ö, Ü, Ç) pasaporttaki yazılışa göre düzeltin.');
  else {
    if (sade(`${f.ad.value}${f.soyad.value}`) !== sade(`${t.ad}${t.soyad}`)) notlar.push(`Pasaporttaki ad soyad (${t.ad} ${t.soyad}) kayıttakinden farklı. Doğru pasaportu taradığınızdan emin olun.`);
    if (t.dogum_tarihi && f.dogum_tarihi.value && f.dogum_tarihi.value !== t.dogum_tarihi) notlar.push(`Pasaporttaki doğum tarihi (${trTarih(t.dogum_tarihi)}) kayıttakinden farklı.`);
  }
  if (!t._gecerli) notlar.push('Bazı kontrol haneleri doğrulanamadı; işaretli alanları pasaporttan tek tek kontrol edin.');
  form.querySelector('[data-tara-not]').innerHTML = `<div class="bilgi-kutu ${notlar.length > (yeni ? 1 : 0) ? '' : 'yesil'}">${ikon('pasaport', 15, 2)} Pasaport tarandı. Sarı işaretli alanlar otomatik dolduruldu; kaydetmeden önce kontrol edin.${notlar.map((n) => `<br>• ${esc(n)}`).join('')}</div>`;
  form._kaynak = 'mrz';
}

/**
 * Yolcu formunu açar. Kayıt veya güncelleme olursa { id } döner.
 * secenek.tara: form açılır açılmaz pasaport tarayıcıyı başlatır.
 */
export function yolcuFormuAc(yolcu = null, secenek = {}) {
  const yeni = !yolcu;
  let adaylar = [];
  return modalAc({
    baslik: yeni ? 'Yeni yolcu' : `${yolcu.ad_soyad} · Düzenle`,
    genis: true,
    icerik: `<div class="form">${formHtml(yolcu || {}, yeni)}</div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: yeni ? 'Kaydet' : 'Değişiklikleri kaydet', gonder: true, sinif: 'ana-dugme' }],
    hazir: (form, kapat) => {
      const kutu = form.querySelector('[data-mukerrer]');
      let zamanlayici;
      const kontrol = async () => {
        const f = form.elements;
        if (!f.soyad.value.trim() && !f.pasaport_no.value.trim()) { adaylar = []; kutu.innerHTML = ''; return; }
        try {
          const r = await api('/api/yolcular/mukerrer-kontrol', { yontem: 'POST', govde: {
            ad: f.ad.value, soyad: f.soyad.value, telefon: f.telefon.value, dogum_tarihi: f.dogum_tarihi.value,
            pasaport_no: f.pasaport_no.value, haric_id: yolcu?.id || 0 } });
          adaylar = r.adaylar;
          const onay = form.elements.mukerrer_onay?.checked;
          kutu.innerHTML = adayHtml(adaylar);
          if (onay && form.elements.mukerrer_onay) form.elements.mukerrer_onay.checked = true;
        } catch { /* kontrol yapılamazsa kayıt sırasında sunucu yine denetler */ }
      };
      form.addEventListener('change', (e) => {
        if (['ad', 'soyad', 'telefon', 'dogum_tarihi', 'pasaport_no'].includes(e.target.name)) { clearTimeout(zamanlayici); zamanlayici = setTimeout(kontrol, 200); }
      });
      kutu.addEventListener('click', (e) => { if (e.target.closest('[data-git]')) kapat(null); });
      const tara = async () => {
        const t = await pasaportTara();
        if (!t) return;
        taramayiUygula(form, t, yeni);
        kontrol();
      };
      form.querySelector('[data-is=tara]').addEventListener('click', tara);
      form.addEventListener('input', (e) => e.target.classList.remove('mrz-doldu'));
      if (secenek.tara) setTimeout(tara, 50);
    },
    gonder: async (form) => {
      const f = form.elements;
      const govde = {};
      for (const ad of ['ad', 'soyad', 'cinsiyet', 'dogum_tarihi', 'uyruk', 'pasaport_ulke', 'pasaport_bitis', 'telefon', 'eposta', 'adres', 'acil_ad', 'acil_yakinlik', 'acil_tel', 'notlar']) govde[ad] = f[ad].value;
      if (f.pasaport_no.value.trim() || yeni) govde.pasaport_no = f.pasaport_no.value;
      govde.iletisim_izni = f.iletisim_izni.checked;
      if (yeni) govde.kvkk_onay = f.kvkk_onay.checked;
      if (f.mukerrer_onay?.checked) govde.mukerrer_onay = true;
      if (form._kaynak) govde.kaynak = form._kaynak;
      try {
        if (yeni) return await api('/api/yolcular', { yontem: 'POST', govde });
        await api(`/api/yolcular/${yolcu.id}`, { yontem: 'PUT', govde });
        return { id: yolcu.id };
      } catch (e) {
        if (e.durum === 409 && e.veri?.adaylar) {
          adaylar = e.veri.adaylar;
          form.querySelector('[data-mukerrer]').innerHTML = adayHtml(adaylar);
          form.querySelector('[data-mukerrer]').scrollIntoView({ block: 'nearest' });
          throw new Error(e.veri.kesin ? e.message : 'Benzer kayıt bulundu. Kontrol edip onay kutusunu işaretleyin veya mevcut kaydı açın.');
        }
        throw e;
      }
    },
  });
}
