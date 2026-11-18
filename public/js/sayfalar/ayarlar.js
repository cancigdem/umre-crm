// ============================================================
//  AYARLAR (yalnızca yönetici): kullanıcılar, işlem geçmişi, yedekler, genel
// ============================================================
import { D, api, esc, ikon, trZaman, trTarih, boyutBicim, modalAc, toast, hataGoster, formVerisi, rozet } from '../ortak.js';

const BOLUMLER = [['kullanicilar', 'Kullanıcılar'], ['gecmis', 'İşlem Geçmişi'], ['yedekler', 'Yedekler'], ['kvkk', 'KVKK'], ['evrak', 'Evrak türleri'], ['genel', 'Genel']];
const filtre = { sayfa: 1, kullanici: '', ara: '', bas: '', bit: '' };

function sekmeler(aktif) {
  return `<div class="eylemler" role="tablist">${BOLUMLER.map(([k, ad]) => `<a role="tab" aria-selected="${k === aktif}" class="dugme kucuk ${k === aktif ? 'ana-dugme' : ''}" href="#/ayarlar/${k}">${ad}</a>`).join('')}</div>`;
}

function geciciSifreGoster(baslik, kullaniciAdi, sifre) {
  return modalAc({
    baslik,
    icerik: `<p>Aşağıdaki geçici şifreyi <b>${esc(kullaniciAdi)}</b> kullanıcısına güvenli bir yoldan iletin. Bu şifre bir daha gösterilmeyecek; ilk girişte değiştirilmesi istenecek.</p>
      <div class="gizli-deger">${esc(sifre)}</div>`,
    dugmeler: [{ ad: 'Tamam', deger: true, sinif: 'ana-dugme' }],
  });
}

// ---------- Kullanıcılar ----------
async function kullanicilar() {
  const { satirlar, roller } = await api('/api/kullanicilar');
  const rolSec = (secili) => Object.entries(roller).map(([k, ad]) => `<option value="${k}" ${k === secili ? 'selected' : ''}>${esc(ad)}</option>`).join('');
  const html = `<div class="kart"><div class="kart-bas"><h2>Kullanıcılar</h2><button class="dugme ana-dugme kucuk" data-is="yeni">${ikon('arti', 16, 2)}Yeni kullanıcı</button></div>
    <div class="bilgi-kutu yesil kart-ic-not">Yönetici her şeyi yönetir. Personel operasyon ve CRM işlerini yapar; kullanıcı, yedek ve ayar ekranlarına erişemez.</div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Ad soyad</th><th>Kullanıcı adı</th><th>Rol</th><th>Durum</th><th>Son giriş</th><th></th></tr></thead><tbody>
    ${satirlar.map((k) => `<tr><td><b>${esc(k.ad_soyad)}</b>${k.id === D.kullanici.id ? ' <span class="soluk">(siz)</span>' : ''}</td>
      <td class="kod">${esc(k.kullanici_adi)}</td><td>${rozet(roller[k.rol], k.rol === 'yonetici' ? 'altin' : 'yesil')}</td>
      <td>${k.aktif ? rozet('Aktif', 'yesil') : rozet('Pasif', 'gri')}</td><td class="soluk">${trZaman(k.son_giris)}</td>
      <td class="sag">${k.id === D.kullanici.id ? '' : `<button class="dugme kucuk" data-is="duzenle" data-id="${k.id}">Düzenle</button> <button class="dugme kucuk" data-is="sifirla" data-id="${k.id}">Şifre sıfırla</button>`}</td></tr>`).join('')}
    </tbody></table></div></div>`;

  const sonra = (el, yenile) => el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-is]');
    if (!b) return;
    const k = satirlar.find((x) => x.id === Number(b.dataset.id));
    if (b.dataset.is === 'yeni') {
      const s = await modalAc({
        baslik: 'Yeni kullanıcı',
        icerik: `<div class="form">
          <label class="alan"><span>Ad soyad</span><input type="text" name="ad_soyad" required maxlength="80"></label>
          <label class="alan"><span>Kullanıcı adı</span><input type="text" name="kullanici_adi" required pattern="[a-z0-9._-]{3,32}" autocapitalize="none" spellcheck="false"><small>Küçük harf, rakam, nokta veya tire (3–32)</small></label>
          <label class="alan"><span>Rol</span><select name="rol">${rolSec('personel')}</select></label></div>`,
        dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Oluştur', gonder: true, sinif: 'ana-dugme' }],
        gonder: async (f) => { const v = formVerisi(f); return { ...v, ...(await api('/api/kullanicilar', { yontem: 'POST', govde: v })) }; },
      });
      if (s) { await geciciSifreGoster('Kullanıcı oluşturuldu', s.kullanici_adi, s.gecici_sifre); yenile(); }
    }
    if (b.dataset.is === 'duzenle' && k) {
      const s = await modalAc({
        baslik: `${k.ad_soyad} · Düzenle`,
        icerik: `<div class="form">
          <label class="alan"><span>Ad soyad</span><input type="text" name="ad_soyad" value="${esc(k.ad_soyad)}" required maxlength="80"></label>
          <label class="alan"><span>Rol</span><select name="rol">${rolSec(k.rol)}</select></label>
          <label class="onay"><input type="checkbox" name="aktif" ${k.aktif ? 'checked' : ''}> Hesap aktif</label>
          <small class="soluk">Rol değişince veya hesap pasif yapılınca kullanıcının açık oturumları kapatılır.</small></div>`,
        dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
        gonder: async (f) => { const v = formVerisi(f); await api(`/api/kullanicilar/${k.id}`, { yontem: 'PUT', govde: { ad_soyad: v.ad_soyad, rol: v.rol, aktif: v.aktif === 'on' } }); return true; },
      });
      if (s) { toast('Kullanıcı güncellendi'); yenile(); }
    }
    if (b.dataset.is === 'sifirla' && k) {
      const onay = await modalAc({ baslik: 'Şifre sıfırla', icerik: `<p><b>${esc(k.ad_soyad)}</b> için yeni geçici şifre üretilecek ve açık oturumları kapatılacak. Devam edilsin mi?</p>`, dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Sıfırla', deger: true, sinif: 'ana-dugme' }] });
      if (!onay) return;
      try { const r = await api(`/api/kullanicilar/${k.id}/sifre-sifirla`, { yontem: 'POST' }); await geciciSifreGoster('Şifre sıfırlandı', k.kullanici_adi, r.gecici_sifre); } catch (err) { hataGoster(err); }
    }
  });
  return { html, sonra };
}

// ---------- İşlem geçmişi ----------
async function gecmis() {
  const q = new URLSearchParams(Object.entries(filtre).filter(([, v]) => v !== '' && v !== null));
  const v = await api(`/api/islem-gecmisi?${q}`);
  const sayfaSayisi = Math.max(1, Math.ceil(v.toplam / v.boyut));
  const html = `<div class="kart"><div class="kart-bas"><h2>İşlem geçmişi</h2><span class="soluk">${v.toplam} kayıt · değiştirilemez ve silinemez</span></div>
    <form class="filtre" id="gecmis-filtre">
      <input type="search" name="ara" placeholder="İşlem veya özette ara" value="${esc(filtre.ara)}" aria-label="Ara">
      <select name="kullanici" aria-label="Kullanıcı"><option value="">Tüm kullanıcılar</option>${v.kullanicilar.map((k) => `<option ${k === filtre.kullanici ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select>
      <input type="date" name="bas" value="${esc(filtre.bas)}" aria-label="Başlangıç">
      <input type="date" name="bit" value="${esc(filtre.bit)}" aria-label="Bitiş">
      <button class="dugme kucuk" type="submit">Filtrele</button>
    </form>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Zaman</th><th>Kullanıcı</th><th>İşlem</th><th>Ayrıntı</th><th>IP</th></tr></thead><tbody>
    ${v.satirlar.map((r) => `<tr><td class="soluk">${trZaman(r.zaman)}</td><td class="kod">${esc(r.kullanici_adi)}</td><td>${esc(r.islem)}</td><td class="soluk">${esc(r.ozet || '')}</td><td class="kod soluk">${esc(r.ip || '')}</td></tr>`).join('') || '<tr><td colspan="5" class="soluk">Kayıt yok</td></tr>'}
    </tbody></table></div>
    <div class="sayfalama"><span>Sayfa ${v.sayfa} / ${sayfaSayisi}</span><span class="eylemler">
      <button class="dugme kucuk" data-sayfa="${v.sayfa - 1}" ${v.sayfa <= 1 ? 'disabled' : ''}>Önceki</button>
      <button class="dugme kucuk" data-sayfa="${v.sayfa + 1}" ${v.sayfa >= sayfaSayisi ? 'disabled' : ''}>Sonraki</button></span></div></div>`;
  const sonra = (el, yenile) => {
    el.querySelector('#gecmis-filtre').addEventListener('submit', (e) => { e.preventDefault(); Object.assign(filtre, formVerisi(e.target), { sayfa: 1 }); yenile(); });
    el.addEventListener('click', (e) => { const b = e.target.closest('[data-sayfa]'); if (b && !b.disabled) { filtre.sayfa = Number(b.dataset.sayfa); yenile(); } });
  };
  return { html, sonra };
}

// ---------- Yedekler ----------
async function yedekler() {
  const v = await api('/api/yedekler');
  const html = `<div class="kart"><div class="kart-bas"><h2>Yedekler</h2><button class="dugme ana-dugme kucuk" data-is="yedek">${ikon('yedek', 16, 2)}Şimdi yedek al</button></div>
    <div class="kart-ic">
      <div class="bilgi-kutu yesil">Yedekler <b>şifrelidir</b> (AES-256-GCM) ve her yedek alındıktan sonra açılıp bütünlüğü doğrulanır.
        Veri anahtarı olmadan açılamaz; anahtarı yedeklerden <b>ayrı</b> ve güvenli bir yerde saklayın.
        Otomatik yedek: ${v.otomatik ? `açık, her ${v.aralikSaat} saatte bir; ${v.saklaGun} günden eski otomatik yedekler silinir (en yeni 7 yedek her zaman kalır)` : 'kapalı'}.</div>
      <p class="soluk">Klasör: <span class="kod">${esc(v.klasor)}</span></p>
      <p class="soluk">Geri yükleme için sunucuyu durdurup terminalde: <span class="kod">npm run geri-yukle -- &lt;dosya&gt;</span></p>
    </div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Zaman</th><th>Tür</th><th>Dosya</th><th class="sag">Boyut</th></tr></thead><tbody>
    ${v.yedekler.map((y) => `<tr><td>${esc(y.zaman)}</td><td>${rozet(y.etiket === 'otomatik' ? 'Otomatik' : y.etiket === 'elle' ? 'Elle' : y.etiket, y.etiket === 'otomatik' ? 'gri' : 'altin')}</td><td class="kod soluk">${esc(y.ad)}</td><td class="sag">${boyutBicim(y.boyut)}</td></tr>`).join('') || '<tr><td colspan="4" class="soluk">Henüz yedek yok</td></tr>'}
    </tbody></table></div></div>`;
  const sonra = (el, yenile) => el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-is=yedek]');
    if (!b) return;
    b.disabled = true;
    try { const y = await api('/api/yedekler', { yontem: 'POST' }); toast(`Yedek alındı ve doğrulandı: ${y.ad}`); yenile(); } catch (err) { hataGoster(err); b.disabled = false; }
  });
  return { html, sonra };
}

// ---------- Genel ----------
async function genel() {
  const a = await api('/api/ayarlar');
  const html = `<div class="kart"><div class="kart-bas"><h2>Genel ayarlar</h2></div>
    <form class="kart-ic form" id="ayar-form" novalidate>
      <label class="alan"><span>Acente adı</span><input type="text" name="acente_adi" value="${esc(a.acente_adi)}" maxlength="120" required><small>Mesajların sonunda imza olarak kullanılır.</small></label>
      <label class="alan"><span>Google yorum bağlantısı</span><input type="text" name="google_yorum_adresi" value="${esc(a.google_yorum_adresi)}" placeholder="https://g.page/r/..." maxlength="300">
        <small>Dönüşten 3 gün sonraki mesajda herkese aynı şekilde gösterilir (puana göre ayrım yapılmaz).</small></label>
      <label class="alan"><span>Kişisel veri saklama süresi (ay)</span><input type="number" name="kvkk_saklama_ay" value="${esc(a.kvkk_saklama_ay)}" min="1" max="120">
        <small>Son turu bu süreden önce biten yolcular Ayarlar › KVKK listesinde görünür.</small></label>
      <div><button class="dugme ana-dugme" type="submit">Kaydet</button></div>
    </form></div>`;
  const sonra = (el) => el.querySelector('#ayar-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try { await api('/api/ayarlar', { yontem: 'PUT', govde: formVerisi(e.target) }); toast('Ayarlar kaydedildi'); } catch (err) { hataGoster(err); }
  });
  return { html, sonra };
}

// ---------- KVKK: saklama süresi dolan yolcular ----------
async function kvkk() {
  const v = await api('/api/kvkk/saklama');
  const html = `<div class="kart"><div class="kart-bas"><h2>Saklama süresi dolan kişisel veriler</h2><span class="soluk">${v.satirlar.length} yolcu</span></div>
    <div class="kart-ic"><div class="bilgi-kutu">Saklama süresi <b>${esc(v.ay)} ay</b> (Genel ayarlardan değiştirilebilir). Son turu <b>${trTarih(v.sinir)}</b> tarihinden önce bitmiş
      ya da hiç tura katılmamış ve bu tarihten önce kaydedilmiş yolcular listelenir. Anonimleştirme yolcu kartından, kayıt numarası yazılarak yapılır;
      mali kayıtlar yasal saklama için kişiye bağlanmadan korunur.</div></div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Yolcu</th><th>Son dönüş</th><th>Kayıt tarihi</th></tr></thead><tbody>
    ${v.satirlar.map((y) => `<tr><td><a class="ad-link" href="#/yolcu/${y.id}">${esc(y.ad_soyad)}</a> <span class="kod soluk">${esc(y.kayit_no)}</span></td><td>${trTarih(y.son_donus)}</td><td class="soluk">${trTarih(y.olusturma)}</td></tr>`).join('')
      || '<tr><td colspan="3" class="soluk">Saklama süresi dolan kayıt yok.</td></tr>'}
    </tbody></table></div></div>`;
  return { html };
}

// ---------- Evrak türleri ----------
async function evrak() {
  const { satirlar } = await api('/api/evrak-turleri');
  const html = `<div class="kart"><div class="kart-bas"><h2>Evrak türleri</h2><button class="dugme ana-dugme kucuk" data-is="yeni">${ikon('arti', 16, 2)}Evrak türü</button></div>
    <div class="bilgi-kutu yesil kart-ic-not">Yeni eklenen tür, devam eden turların yolcularına da “eksik” olarak eklenir. Pasif yapılan tür listelerde görünmez; geçmiş kayıtları silinmez. Zorunlu olmayan evrak uyarı üretmez.</div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Evrak</th><th>Zorunlu</th><th>Durum</th><th></th></tr></thead><tbody>
    ${satirlar.map((e) => `<tr class="${e.aktif ? '' : 'iptal-satir'}"><td><b>${esc(e.ad)}</b></td><td>${e.zorunlu ? rozet('Zorunlu', 'altin') : rozet('İsteğe bağlı', 'gri')}</td><td>${e.aktif ? rozet('Aktif', 'yesil') : rozet('Pasif', 'gri')}</td>
      <td class="sag"><button class="dugme kucuk" data-is="duzenle" data-kod="${esc(e.kod)}">Düzenle</button></td></tr>`).join('')}
    </tbody></table></div></div>`;
  const form = (e = {}) => `<div class="form"><label class="alan"><span>Evrak adı *</span><input type="text" name="ad" value="${esc(e.ad)}" required maxlength="80"></label>
    <label class="onay"><input type="checkbox" name="zorunlu" ${e.zorunlu === 0 ? '' : 'checked'}> Zorunlu (eksikse uyarı üretir)</label>
    ${e.kod ? `<label class="onay"><input type="checkbox" name="aktif" ${e.aktif ? 'checked' : ''}> Aktif</label>` : ''}</div>`;
  const sonra = (el, yenile) => el.addEventListener('click', async (ev) => {
    const b = ev.target.closest('[data-is]');
    if (!b) return;
    const e = satirlar.find((x) => x.kod === b.dataset.kod);
    const r = await modalAc({ baslik: e ? e.ad : 'Yeni evrak türü', icerik: form(e), dugmeler: [{ ad: 'Vazgeç', deger: null }, { ad: 'Kaydet', gonder: true, sinif: 'ana-dugme' }],
      gonder: (f) => { const g = formVerisi(f); const govde = { ad: g.ad, zorunlu: g.zorunlu === 'on', aktif: e ? g.aktif === 'on' : true };
        return e ? api(`/api/evrak-turleri/${encodeURIComponent(e.kod)}`, { yontem: 'PUT', govde }) : api('/api/evrak-turleri', { yontem: 'POST', govde }); } });
    if (r) { toast('Evrak türü kaydedildi'); yenile(); }
  });
  return { html, sonra };
}

const BOLUM_FN = { kullanicilar, gecmis, yedekler, kvkk, evrak, genel };

export async function sayfa({ param }) {
  const aktif = BOLUM_FN[param[0]] ? param[0] : 'kullanicilar';
  const b = await BOLUM_FN[aktif]();
  return {
    baslik: 'Ayarlar',
    html: `<div class="sayfa-bas"><div><h1>Ayarlar</h1><p>Yalnızca yönetici görür</p></div>${sekmeler(aktif)}</div><div id="bolum">${b.html}</div>`,
    sonra: (el, yenile) => b.sonra?.(el.querySelector('#bolum'), yenile),
  };
}
