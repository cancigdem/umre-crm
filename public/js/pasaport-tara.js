// ============================================================
//  PASAPORT TARAMA (kamera veya görsel → MRZ → kontrol ekranı)
//  Görüntü YALNIZCA bu tarayıcıda işlenir: sunucuya gönderilmez, saklanmaz.
//  Yazı tanıma (tesseract.js) projeyle birlikte gelir; internetten yüklenmez.
// ============================================================
import { esc, ikon, modalAc, trTarih } from './ortak.js';
import { mrzCoz, mrzSatirlariniBul, mrzBirlestir } from './mrz.js';

const VENDOR = '/vendor/tesseract';
let betikSozu = null;

function tesseractYukle() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  betikSozu ??= new Promise((coz, reddet) => {
    const s = document.createElement('script');
    s.src = `${VENDOR}/tesseract.min.js`;
    s.onload = () => coz(window.Tesseract);
    s.onerror = () => { betikSozu = null; reddet(new Error('Yazı tanıma bileşeni yüklenemedi')); };
    document.head.append(s);
  });
  return betikSozu;
}

async function okuyucuAc(ilerleme) {
  const T = await tesseractYukle();
  const w = await T.createWorker('eng', 1 /* yalnızca LSTM */, {
    workerPath: `${VENDOR}/worker.min.js`, corePath: `${VENDOR}/core`, langPath: `${VENDOR}/lang`,
    gzip: true, workerBlobURL: false, cacheMethod: 'none',
    logger: (m) => ilerleme?.(m),
  });
  await w.setParameters({
    tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<',
    tessedit_pageseg_mode: '6', // tek metin bloğu
  });
  return w;
}

// ---------- Görüntü hazırlama ----------
/** Alt kısmı kırpar, büyütür, griye çevirir, kontrastı açar ve isteğe bağlı siyah-beyaz yapar */
function hazirla(kaynak, { ustOran = 0.6, esik = true, genislik = 1800 } = {}) {
  const sw = kaynak.videoWidth || kaynak.width, sh = kaynak.videoHeight || kaynak.height;
  const y0 = Math.floor(sh * ustOran);
  const kh = sh - y0;
  const olcek = genislik / sw;
  const c = document.createElement('canvas');
  c.width = Math.round(sw * olcek); c.height = Math.round(kh * olcek);
  const x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingQuality = 'high';
  x.drawImage(kaynak, 0, y0, sw, kh, 0, 0, c.width, c.height);
  const veri = x.getImageData(0, 0, c.width, c.height);
  const p = veri.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < p.length; i += 4) { const g = (p[i] * 299 + p[i + 1] * 587 + p[i + 2] * 114) / 1000 | 0; p[i] = g; hist[g]++; }
  // %2–%98 aralığına göre kontrast germe
  const n = c.width * c.height;
  let alt = 0, ust = 255, t = 0;
  for (let i = 0; i < 256; i++) { t += hist[i]; if (t > n * 0.02) { alt = i; break; } }
  t = 0;
  for (let i = 255; i >= 0; i--) { t += hist[i]; if (t > n * 0.02) { ust = i; break; } }
  const aralik = Math.max(1, ust - alt);
  // Otsu eşiği
  let esikDeger = 128;
  if (esik) {
    const h2 = new Uint32Array(256);
    for (let i = 0; i < p.length; i += 4) h2[Math.min(255, Math.max(0, ((p[i] - alt) * 255 / aralik) | 0))]++;
    let toplam = 0; for (let i = 0; i < 256; i++) toplam += i * h2[i];
    let sB = 0, wB = 0, enIyi = 0;
    for (let i = 0; i < 256; i++) {
      wB += h2[i]; if (!wB) continue;
      const wF = n - wB; if (!wF) break;
      sB += i * h2[i];
      const fark = wB * wF * ((sB / wB) - ((toplam - sB) / wF)) ** 2;
      if (fark > enIyi) { enIyi = fark; esikDeger = i; }
    }
  }
  for (let i = 0; i < p.length; i += 4) {
    let g = Math.min(255, Math.max(0, ((p[i] - alt) * 255 / aralik) | 0));
    if (esik) g = g > esikDeger ? 255 : 0;
    p[i] = p[i + 1] = p[i + 2] = g;
  }
  x.putImageData(veri, 0, 0);
  return c;
}

const puan = (r) => (r ? Object.values(r.kontroller).filter(Boolean).length + (r.gecerli ? 10 : 0) + (r.alanlar.soyad ? 1 : 0) : -1);

/** Görüntüden MRZ okur: birkaç farklı kırpma/iyileştirme dener, en iyi sonucu döndürür */
async function goruntudenOku(kaynak, ilerleme) {
  const okuyucu = await okuyucuAc(ilerleme);
  const denemeler = [{ ustOran: 0.62 }, { ustOran: 0.5, esik: false }, { ustOran: 0.55, genislik: 2400 }, { ustOran: 0.45 }, { ustOran: 0.6, esik: false, genislik: 1400 }, { ustOran: 0 }];
  const okumalar = [];
  let enIyi = null;
  const tuvaller = [];
  try {
    for (const [i, d] of denemeler.entries()) {
      ilerleme?.({ status: `okunuyor (${i + 1}/${denemeler.length})` });
      const c = hazirla(kaynak, d);
      tuvaller.push(c);
      const { data } = await okuyucu.recognize(c);
      const satirlar = mrzSatirlariniBul(data.text);
      if (!satirlar) continue;
      okumalar.push(mrzCoz(...satirlar));
      // Her alanı, kontrol hanesinin tuttuğu okumadan al
      const birlesik = mrzBirlestir(okumalar);
      enIyi = [birlesik, ...okumalar].reduce((x, y) => (puan(y) > puan(x) ? y : x), null);
      if (enIyi?.gecerli) break;
    }
  } finally {
    await okuyucu.terminate();
    for (const c of tuvaller) { c.width = 0; c.height = 0; } // görüntü belleğini bırak
  }
  return enIyi;
}

// ---------- Kontrol ekranı ----------
const ALAN_ETIKET = [
  ['soyad', 'Soyad', null], ['ad', 'Ad', null], ['pasaport_no', 'Pasaport no', 'belge_no'], ['dogum_tarihi', 'Doğum tarihi', 'dogum'],
  ['cinsiyet', 'Cinsiyet', null], ['uyruk', 'Uyruk', null], ['pasaport_ulke', 'Veren ülke', null], ['pasaport_bitis', 'Geçerlilik bitişi', 'bitis'],
];
function sonucHtml(r) {
  const deger = (k, v) => (!v ? '<span class="soluk">okunamadı</span>' : k.endsWith('tarihi') || k === 'pasaport_bitis' ? trTarih(v) : k === 'cinsiyet' ? (v === 'E' ? 'Erkek' : 'Kadın') : esc(v));
  return `
    <div class="mrz-durum ${r.gecerli ? 'iyi' : 'dikkat'}">${ikon(r.gecerli ? 'kalkan' : 'uyari', 18, 2)}
      <b>${r.gecerli ? 'Kontrol haneleri doğrulandı' : 'Bazı alanlar doğrulanamadı — pasaporttan kontrol edin'}</b></div>
    <div class="mrz-alanlar">${ALAN_ETIKET.map(([k, ad, kontrol]) => `<div class="${kontrol && !r.kontroller[kontrol] ? 'hatali' : ''}">
      <span>${ad}${kontrol ? (r.kontroller[kontrol] ? ' ✓' : ' ⚠') : ''}</span><b>${deger(k, r.alanlar[k])}</b></div>`).join('')}</div>
    ${r.duzeltmeler.length ? `<div class="bilgi-kutu yesil"><b>Otomatik düzeltilen okuma hataları:</b> ${r.duzeltmeler.map(esc).join('; ')}</div>` : ''}
    ${r.uyarilar.length ? `<div class="bilgi-kutu"><ul class="duz-liste">${r.uyarilar.map((u) => `<li>${esc(u)}</li>`).join('')}</ul></div>` : ''}
    <div class="bilgi-kutu yesil">MRZ'de Türkçe karakter bulunmaz (Ş→S, Ğ→G, İ→I…). Forma aktardıktan sonra ad ve soyadı pasaporttaki yazılışa göre düzeltin.</div>`;
}

// ---------- Tarama penceresi ----------
/**
 * Pasaport tarama penceresini açar. Personel sonucu onaylarsa forma aktarılacak alanları döndürür,
 * vazgeçerse null döner.
 */
export function pasaportTara() {
  let akis = null; // kamera akışı
  const kameraKapat = () => { akis?.getTracks().forEach((t) => t.stop()); akis = null; };
  const kameraVar = !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

  return modalAc({
    baslik: 'Pasaport tara',
    genis: true,
    icerik: `<div class="tarayici" data-adim="sec">
      <section data-bolum="sec" class="form">
        <div class="bilgi-kutu yesil">${ikon('kilit', 15, 2)} Görüntü yalnızca bu cihazda işlenir; sunucuya gönderilmez ve saklanmaz.</div>
        <ul class="duz-liste ipucu">
          <li>Pasaportun <b>fotoğraflı sayfasını</b> düz bir zemine koyun.</li>
          <li>Alttaki iki satır (<span class="kod">P&lt;TUR…&lt;&lt;&lt;</span>) net, parlamasız ve tam görünsün.</li>
          <li>Telefonla çekerken sayfayı ekranı dolduracak şekilde yaklaşın.</li></ul>
        <div class="tarama-secim">
          ${kameraVar ? `<button type="button" class="dugme ana-dugme" data-is="kamera">${ikon('pasaport', 18, 2)}Kamerayı aç</button>` : ''}
          <label class="dugme ${kameraVar ? '' : 'ana-dugme'}">${ikon('evrak', 18, 2)}Fotoğraf / görsel seç
            <input type="file" accept="image/*" capture="environment" data-dosya hidden></label>
        </div>
        ${kameraVar ? '' : '<small class="soluk">Kamera yalnızca güvenli bağlantıda (https veya bu bilgisayarda localhost) açılabilir. Telefonda “Fotoğraf seç” kamerayı açar.</small>'}
        <button type="button" class="baglanti-dugme hizala-sol" data-is="elle">MRZ satırlarını elle yazmak istiyorum</button>
      </section>
      <section data-bolum="kamera" class="form">
        <div class="kamera-kap"><video playsinline muted autoplay></video><div class="kamera-cerceve"><span>MRZ satırları bu alana gelsin</span></div></div>
        <div class="eylemler hizala-orta"><button type="button" class="dugme" data-is="geri">Vazgeç</button><button type="button" class="dugme ana-dugme" data-is="cek">${ikon('pasaport', 18, 2)}Çek ve oku</button></div>
      </section>
      <section data-bolum="isleniyor"><div class="bos"><div class="donen" aria-hidden="true"></div><h2>Pasaport okunuyor…</h2><p data-ilerleme>Yazı tanıma hazırlanıyor</p>
        <small class="soluk">İlk kullanımda bileşenlerin yüklenmesi birkaç saniye sürebilir.</small></div></section>
      <section data-bolum="sonuc" class="form">
        <div data-sonuc></div>
        <label class="alan"><span>Okunan MRZ satırları (gerekirse düzeltin; değişiklikte yeniden doğrulanır)</span>
          <textarea class="mrz-metin" rows="2" spellcheck="false" autocapitalize="characters" data-mrz></textarea></label>
        <div class="eylemler"><button type="button" class="dugme" data-is="geri">Yeniden tara</button></div>
      </section>
    </div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Forma aktar', gonder: true, sinif: 'ana-dugme' }],
    kapaninca: kameraKapat,
    hazir: (form) => {
      const kap = form.querySelector('.tarayici');
      const aktarBtn = form.querySelector('button[type=submit]');
      const adim = (a) => { kap.dataset.adim = a; aktarBtn.disabled = a !== 'sonuc'; };
      adim('sec');
      const video = form.querySelector('video');
      const ilerlemeEl = form.querySelector('[data-ilerleme]');
      const mrzEl = form.querySelector('[data-mrz]');
      const goster = (r) => {
        form._sonuc = r;
        form.querySelector('[data-sonuc]').innerHTML = sonucHtml(r);
        if (document.activeElement !== mrzEl) mrzEl.value = r.satirlar.join('\n');
        adim('sonuc');
      };
      const ilerleme = (m) => {
        const durumlar = { 'loading tesseract core': 'Yazı tanıma motoru yükleniyor', 'initializing tesseract': 'Hazırlanıyor', 'loading language traineddata': 'Dil verisi yükleniyor', 'initializing api': 'Hazırlanıyor', 'recognizing text': 'Metin okunuyor' };
        ilerlemeEl.textContent = (durumlar[m.status] || m.status) + (m.progress && m.progress < 1 ? ` · %${Math.round(m.progress * 100)}` : '');
      };
      const oku = async (kaynak) => {
        adim('isleniyor');
        try {
          const r = await goruntudenOku(kaynak, ilerleme);
          if (!r) { adim('sec'); throw new Error('Görüntüde MRZ satırları bulunamadı. Daha net ve yakın bir fotoğrafla tekrar deneyin veya satırları elle yazın.'); }
          goster(r);
        } catch (e) {
          adim('sec');
          const h = form.querySelector('[data-hata]'); h.textContent = e.message; h.classList.remove('gizli');
        } finally { kaynak.close?.(); }
      };

      form.querySelector('[data-dosya]').addEventListener('change', async (e) => {
        const dosya = e.target.files[0];
        e.target.value = '';
        if (!dosya) return;
        form.querySelector('[data-hata]').classList.add('gizli');
        try { await oku(await createImageBitmap(dosya, { imageOrientation: 'from-image' })); }
        catch { const h = form.querySelector('[data-hata]'); h.textContent = 'Görsel açılamadı. JPG veya PNG bir fotoğraf seçin.'; h.classList.remove('gizli'); }
      });
      mrzEl.addEventListener('input', () => {
        const [a = '', b = ''] = mrzEl.value.split(/\r?\n/);
        goster(mrzCoz(a, b));
      });
      kap.addEventListener('click', async (e) => {
        const is = e.target.closest('[data-is]')?.dataset.is;
        if (!is) return;
        form.querySelector('[data-hata]').classList.add('gizli');
        if (is === 'kamera') {
          try {
            akis = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
            video.srcObject = akis;
            adim('kamera');
          } catch {
            const h = form.querySelector('[data-hata]'); h.textContent = 'Kameraya erişilemedi. Tarayıcı iznini kontrol edin veya fotoğraf seçin.'; h.classList.remove('gizli');
          }
        }
        if (is === 'cek') {
          const c = document.createElement('canvas');
          c.width = video.videoWidth; c.height = video.videoHeight;
          c.getContext('2d').drawImage(video, 0, 0);
          kameraKapat();
          video.srcObject = null;
          await oku(c);
          c.width = 0; c.height = 0;
        }
        if (is === 'geri') { kameraKapat(); video.srcObject = null; adim('sec'); }
        if (is === 'elle') { mrzEl.value = ''; goster(mrzCoz('', '')); mrzEl.focus(); }
      });
    },
    gonder: async (form) => {
      const r = form._sonuc;
      if (!r) throw new Error('Önce pasaportu tarayın');
      if (!r.alanlar.soyad || !r.alanlar.pasaport_no) throw new Error('Soyad ve pasaport numarası okunamadı; satırları düzeltin veya yeniden tarayın');
      return { ...r.alanlar, _gecerli: r.gecerli };
    },
  });
}
