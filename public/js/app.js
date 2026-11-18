// ============================================================
//  UYGULAMA: giriş, yerleşim (sol menü + üst çubuk + sekmeler), sayfa geçişleri
// ============================================================
import { D, api, esc, ikon, basHarf, modalAc, toast, hataGoster, formVerisi, trTarih } from './ortak.js';

const kok = document.getElementById('kok');

// Sol menü: [yol, ad, simge, roller]
const MENU = [
  ['panel', 'Panel', 'panel'],
  ['yolcular', 'Yolcular (CRM)', 'yolcu'],
  ['turlar', 'Turlar', 'tur'],
  ['operasyon', 'Operasyon', 'operasyon'],
  ['finans', 'Finans', 'finans'],
  ['mesajlar', 'Mesajlar', 'mesaj'],
  ['raporlar', 'Raporlar', 'rapor'],
];

// Operasyon ekranının üst sekmeleri (seçili tura göre çalışır)
export const OPERASYON_SEKMELERI = [
  ['yolcular', 'Tur Yolcuları', 'yolcu'],
  ['odalama', 'Otel ve Odalama', 'yatak'],
  ['ucus', 'Uçuş', 'ucak'],
  ['evrak', 'Evrak · Vize · Nusuk', 'evrak'],
  ['kafile', 'Kafile · Rehber · Otobüs', 'otobus'],
  ['uyarilar', 'Uyarılar', 'uyari'],
];

const SAYFALAR = {
  panel: () => import('./sayfalar/panel.js'),
  yolcular: () => import('./sayfalar/yolcular.js'),
  yolcu: () => import('./sayfalar/yolcu-karti.js'),
  turlar: () => import('./sayfalar/turlar.js'),
  operasyon: () => import('./sayfalar/operasyon.js'),
  finans: () => import('./sayfalar/finans.js'),
  mesajlar: () => import('./sayfalar/mesajlar.js'),
  raporlar: () => import('./sayfalar/raporlar.js'),
  ayarlar: () => import('./sayfalar/ayarlar.js'),
};
const yakinda = () => import('./sayfalar/yakinda.js');

const depo = {
  oku(k) { try { return localStorage.getItem(k); } catch { return null; } },
  yaz(k, v) { try { localStorage.setItem(k, v); } catch {} },
};

// ---------- Giriş ekranı ----------
function girisEkrani(mesaj = '') {
  kok.innerHTML = `<main class="giris">
    <form class="giris-kart" id="giris-form" novalidate>
      <div class="marka"><span class="marka-ikon">${ikon('tur', 22, 2)}</span><div><b>Umre CRM</b><small>Operasyon Yönetim Sistemi</small></div></div>
      ${mesaj ? `<div class="bilgi-kutu">${esc(mesaj)}</div>` : ''}
      <label class="alan"><span>Kullanıcı adı</span><input type="text" name="kullanici_adi" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
      <label class="alan"><span>Şifre</span><input type="password" name="sifre" autocomplete="current-password" required></label>
      <p class="hata-metni gizli" id="giris-hata"></p>
      <button class="dugme ana-dugme tam" type="submit">Giriş Yap</button>
      <p class="giris-not">Yalnızca yetkili personel içindir. Tüm girişler kayıt altına alınır.</p>
    </form></main>`;
  const form = document.getElementById('giris-form');
  form.querySelector('input').focus();
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('button');
    const h = document.getElementById('giris-hata');
    btn.disabled = true; h.classList.add('gizli');
    try {
      const { kullanici } = await api('/api/giris', { yontem: 'POST', govde: formVerisi(form) });
      D.kullanici = kullanici;
      await basla();
    } catch (err) {
      h.textContent = err.message; h.classList.remove('gizli'); btn.disabled = false;
      form.sifre.value = ''; form.sifre.focus();
    }
  });
}

// ---------- Şifre değiştirme (zorunlu veya isteğe bağlı) ----------
const SIFRE_ALANLARI = `
  <label class="alan"><span>Mevcut şifre</span><input type="password" name="mevcut" autocomplete="current-password" required></label>
  <label class="alan"><span>Yeni şifre</span><input type="password" name="yeni" autocomplete="new-password" required minlength="10"><small>En az 10 karakter; en az bir harf ve bir rakam.</small></label>
  <label class="alan"><span>Yeni şifre (tekrar)</span><input type="password" name="tekrar" autocomplete="new-password" required></label>`;

function zorunluSifreEkrani() {
  kok.innerHTML = `<main class="giris"><form class="giris-kart" id="sifre-form" novalidate>
      <div class="marka"><span class="marka-ikon">${ikon('kilit', 20, 2)}</span><div><b>Yeni şifre belirleyin</b><small>${esc(D.kullanici.ad_soyad)}</small></div></div>
      <div class="bilgi-kutu">Hesabınız geçici bir şifreyle açıldı. Devam etmek için kendi şifrenizi belirleyin.</div>
      ${SIFRE_ALANLARI}
      <p class="hata-metni gizli" id="sifre-hata"></p>
      <button class="dugme ana-dugme tam" type="submit">Şifreyi Kaydet</button>
      <button class="dugme tam" type="button" id="sifre-cikis">Çıkış Yap</button>
    </form></main>`;
  const form = document.getElementById('sifre-form');
  form.querySelector('input').focus();
  document.getElementById('sifre-cikis').addEventListener('click', cikis);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const h = document.getElementById('sifre-hata');
    try {
      await api('/api/sifre', { yontem: 'POST', govde: formVerisi(form) });
      toast('Şifreniz değiştirildi');
      D.kullanici.sifre_degismeli = false;
      await basla();
    } catch (err) { h.textContent = err.message; h.classList.remove('gizli'); }
  });
}

async function cikis() {
  try { await api('/api/cikis', { yontem: 'POST' }); } catch {}
  D.kullanici = null;
  location.hash = '';
  girisEkrani();
}

// ---------- Yerleşim ----------
function yerlesim() {
  const k = D.kullanici;
  const turSecenekleri = turSecenekHtml();
  kok.innerHTML = `<div class="uygulama">
    <aside class="yan" id="yan" aria-label="Ana menü">
      <a class="marka" href="#/panel"><span class="marka-ikon">${ikon('tur', 20, 2)}</span><div><b>Umre CRM</b><small>Operasyon Yönetimi</small></div></a>
      <nav class="menu" id="menu">
        ${MENU.map(([yol, ad, ik]) => `<a href="#/${yol}" data-yol="${yol}">${ikon(ik)}${esc(ad)}</a>`).join('')}
        ${k.rol === 'yonetici' ? `<div class="ayrac"></div><a href="#/ayarlar" data-yol="ayarlar">${ikon('ayar')}Ayarlar</a>` : ''}
      </nav>
      <div class="yan-alt"><b>Demo sürüm</b><br>Ekrandaki yolcu bilgileri sahtedir.</div>
    </aside>
    <div class="ana">
      <header class="ust">
        <button class="dugme kucuk menu-ac" id="menu-ac" aria-label="Menüyü aç" aria-controls="yan" aria-expanded="false">${ikon('menu', 18, 2)}</button>
        <div class="tur-sec"><label for="tur-sec">Tur</label>
          <select id="tur-sec">${turSecenekleri || '<option value="">Henüz tur yok</option>'}</select></div>
        <div class="bosluk"></div>
        <div class="arama">${ikon('ara', 16, 2)}<input type="search" id="genel-arama" placeholder="Yolcu ara (ad, telefon, kayıt no)" aria-label="Yolcu ara"></div>
        <div class="kullanici">
          <button class="kullanici-btn" id="kullanici-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="kullanici-menu">
            <span class="avatar">${esc(basHarf(k.ad_soyad))}</span><span><b>${esc(k.ad_soyad)}</b><small>${esc(k.rol_adi)}</small></span></button>
          <div class="acilir gizli" id="kullanici-menu" role="menu">
            <button type="button" role="menuitem" data-is="profil">${ikon('kisi', 16, 2)}Profilim</button>
            <button type="button" role="menuitem" data-is="sifre">${ikon('kilit', 16, 2)}Şifre Değiştir</button>
            <button type="button" role="menuitem" data-is="cikis" class="tehlike">${ikon('cikis', 16, 2)}Çıkış Yap</button>
          </div>
        </div>
      </header>
      <nav class="sekmeler gizli" id="sekmeler" aria-label="Operasyon sekmeleri"></nav>
      <main class="icerik" id="icerik" tabindex="-1"></main>
    </div>
  </div>`;

  document.getElementById('tur-sec').addEventListener('change', (e) => {
    D.seciliTur = Number(e.target.value) || null;
    depo.yaz('seciliTur', String(D.seciliTur || ''));
    goster();
  });
  const yan = document.getElementById('yan');
  const menuAc = document.getElementById('menu-ac');
  const yanKapat = () => { yan.classList.remove('acik'); menuAc.setAttribute('aria-expanded', 'false'); document.querySelector('.perde-yan')?.remove(); };
  menuAc.addEventListener('click', () => {
    yan.classList.add('acik'); menuAc.setAttribute('aria-expanded', 'true');
    const p = document.createElement('div'); p.className = 'perde-yan'; p.addEventListener('click', yanKapat); document.body.append(p);
  });
  document.getElementById('menu').addEventListener('click', yanKapat);

  const kBtn = document.getElementById('kullanici-btn');
  const kMenu = document.getElementById('kullanici-menu');
  const kMenuAc = (ac) => { kMenu.classList.toggle('gizli', !ac); kBtn.setAttribute('aria-expanded', String(ac)); };
  kBtn.addEventListener('click', (e) => { e.stopPropagation(); kMenuAc(kMenu.classList.contains('gizli')); });
  document.addEventListener('click', (e) => { if (!e.target.closest('.kullanici')) kMenuAc(false); });
  kMenu.addEventListener('click', (e) => {
    const is = e.target.closest('[data-is]')?.dataset.is;
    if (is === 'cikis') cikis();
    if (is === 'sifre') sifreDegistir();
    if (is === 'profil') profil();
  });
  document.getElementById('genel-arama').addEventListener('keydown', (e) => {
    const v = e.target.value.trim();
    if (e.key === 'Enter') location.hash = v ? `#/yolcular/ara/${encodeURIComponent(v)}` : '#/yolcular';
  });
}

async function sifreDegistir() {
  const ok = await modalAc({
    baslik: 'Şifre Değiştir', icerik: `<div class="form">${SIFRE_ALANLARI}</div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
    gonder: async (f) => { await api('/api/sifre', { yontem: 'POST', govde: formVerisi(f) }); return true; },
  });
  if (ok) toast('Şifreniz değiştirildi. Diğer cihazlardaki oturumlar kapatıldı.');
}

async function profil() {
  const k = D.kullanici;
  const sonuc = await modalAc({
    baslik: 'Profilim',
    icerik: `<div class="form">
      <label class="alan"><span>Kullanıcı adı</span><input type="text" value="${esc(k.kullanici_adi)}" disabled></label>
      <label class="alan"><span>Ad soyad</span><input type="text" name="ad_soyad" value="${esc(k.ad_soyad)}" required maxlength="80"></label>
      <label class="alan"><span>E-posta</span><input type="email" name="eposta" value="${esc(k.eposta || '')}" maxlength="200"></label>
      <label class="alan"><span>Rol</span><input type="text" value="${esc(k.rol_adi)}" disabled></label></div>`,
    dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
    gonder: async (f) => (await api('/api/profil', { yontem: 'PUT', govde: formVerisi(f) })).kullanici,
  });
  if (sonuc) { D.kullanici = sonuc; yerlesim(); goster(); toast('Profil güncellendi'); }
}

// ---------- Sayfa gösterimi ----------
async function goster() {
  const parca = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const [yol = 'panel', ...param] = parca;
  const icerik = document.getElementById('icerik');
  if (!icerik) return;

  const menuYol = yol === 'yolcu' ? 'yolcular' : yol;
  document.querySelectorAll('#menu a').forEach((a) => a.classList.toggle('aktif', a.dataset.yol === menuYol));
  const sekmeler = document.getElementById('sekmeler');
  if (yol === 'operasyon') {
    const aktif = param[0] || OPERASYON_SEKMELERI[0][0];
    sekmeler.innerHTML = OPERASYON_SEKMELERI.map(([s, ad, ik]) => `<a href="#/operasyon/${s}" class="${s === aktif ? 'aktif' : ''}">${ikon(ik, 16)}${esc(ad)}</a>`).join('');
    sekmeler.classList.remove('gizli');
    // Mobilde aktif sekme ekran dışında kalmasın
    const aktifSekme = sekmeler.querySelector('.aktif');
    if (aktifSekme) sekmeler.scrollLeft = aktifSekme.offsetLeft - (sekmeler.clientWidth - aktifSekme.offsetWidth) / 2;
  } else sekmeler.classList.add('gizli');

  if (yol === 'ayarlar' && D.kullanici.rol !== 'yonetici') { location.hash = '#/panel'; return; }
  const modul = await (SAYFALAR[yol] || yakinda)();
  try {
    const s = await modul.sayfa({ yol, param, tur: D.turlar.find((t) => t.id === D.seciliTur) || null });
    // Her gösterimde yeni bir kap: eski olay dinleyicileri birikmez
    const kap = document.createElement('div');
    kap.className = 'sayfa';
    kap.innerHTML = s.html;
    icerik.replaceChildren(kap);
    document.title = `${s.baslik || 'Umre CRM'} · Umre CRM`;
    s.sonra?.(kap, goster);
  } catch (e) {
    if (e.durum === 401) return;
    icerik.innerHTML = `<div class="kart"><div class="bos">${ikon('uyari', 30)}<h2>Sayfa yüklenemedi</h2><p>${esc(e.message)}</p></div></div>`;
  }
}

function turSecenekHtml() {
  if (!D.turlar.length) return '<option value="">Henüz tur yok</option>';
  return D.turlar.map((t) => `<option value="${t.id}" ${t.id === D.seciliTur ? 'selected' : ''}>${esc(t.ad)} · ${trTarih(t.baslangic)}</option>`).join('');
}

async function turlariYukle(sec = null) {
  const { turlar, durumlar } = await api('/api/turlar/ozet');
  D.turlar = turlar; D.turDurumlari = durumlar;
  const istenen = sec ?? D.seciliTur ?? Number(depo.oku('seciliTur'));
  D.seciliTur = turlar.some((t) => t.id === istenen) ? istenen : turlar[0]?.id ?? null;
  depo.yaz('seciliTur', String(D.seciliTur || ''));
}

// Turlar eklendiğinde/değiştiğinde üstteki tur seçicisi yenilenir; istenirse bir tur seçilip bir sayfaya gidilir
window.addEventListener('turlar-degisti', async (e) => {
  await turlariYukle(e.detail?.sec ?? null);
  const s = document.getElementById('tur-sec');
  if (s) s.innerHTML = turSecenekHtml();
  if (e.detail?.git && location.hash !== e.detail.git) location.hash = e.detail.git;
  else goster();
});

async function basla() {
  if (D.kullanici.sifre_degismeli) return zorunluSifreEkrani();
  await turlariYukle();
  yerlesim();
  await goster();
}

window.addEventListener('hashchange', () => { if (D.kullanici && !D.kullanici.sifre_degismeli) goster(); });
window.addEventListener('oturum-bitti', () => { if (D.kullanici) { D.kullanici = null; girisEkrani('Oturumunuzun süresi doldu. Lütfen tekrar giriş yapın.'); } });
window.addEventListener('sifre-degismeli', () => { if (D.kullanici) { D.kullanici.sifre_degismeli = true; zorunluSifreEkrani(); } });

(async () => {
  try {
    const { kullanici } = await api('/api/ben');
    D.kullanici = kullanici;
    await basla();
  } catch { girisEkrani(); }
})();
