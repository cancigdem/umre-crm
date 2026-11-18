// ============================================================
//  PANEL — günün özeti, uyarılar ve yaklaşan turlar
// ============================================================
import { D, api, esc, ikon, trTarih, para, sayiBicim, kisaAy, bugun, gunFarki, rozet } from '../ortak.js';

const DURUM_RENK = { planlama: 'gri', satista: 'mavi', hazirlik: 'altin', yolda: 'yesil', tamamlandi: 'gri', iptal: 'kirmizi' };

function uyari(renk, ik, baslik, aciklama, sayi, adres) {
  return `<a class="uyari" href="${adres}"><span class="nokta ${renk}">${ikon(ik, 18, 2)}</span>
    <div><b>${esc(baslik)}</b><small>${esc(aciklama)}</small></div><b class="say">${sayiBicim(sayi)}</b></a>`;
}

export async function sayfa() {
  const v = await api('/api/panel');
  const s = v.sayilar, u = v.uyarilar;
  const B = bugun();
  const saat = new Date().getHours();
  const selam = saat < 12 ? 'Günaydın' : saat < 18 ? 'İyi günler' : 'İyi akşamlar';

  const uyarilar = [
    s.mesajTaslak && uyari('yesil', 'mesaj', 'Gönderilmeyi bekleyen mesaj', 'Hazır taslaklar (elle gönderim)', s.mesajTaslak, '#/mesajlar'),
    u.eksikEvrak && uyari('kirmizi', 'evrak', 'Eksik evrak', 'Belgesi tamamlanmamış yolcu', u.eksikEvrak, '#/operasyon/evrak'),
    u.pasaportSuresi && uyari('kirmizi', 'pasaport', 'Pasaport geçerliliği', 'Dönüşten sonra 6 aydan az geçerli veya girilmemiş', u.pasaportSuresi, '#/operasyon/uyarilar'),
    u.gecikenTaksit && uyari('altin', 'saat', 'Geciken taksit', 'Vadesi geçmiş ödeme planı', u.gecikenTaksit, '#/finans'),
    u.borclu && uyari('altin', 'finans', 'Kalan borç', `Toplam ${para(u.borcToplam)} (TL kayıtlar)`, u.borclu, '#/finans'),
    u.vizeBekleyen && uyari('altin', 'kalkan', 'Vize bekleyen', '30 gün içinde yola çıkacak', u.vizeBekleyen, '#/operasyon/evrak'),
    u.ucussuz && uyari('altin', 'ucak', 'Uçuşu eksik yolcu', '30 gün içinde; gidiş veya dönüş uçuşu atanmamış', u.ucussuz, '#/operasyon/ucus'),
    u.odasiz && uyari('altin', 'yatak', 'Odası belirlenmemiş', '30 gün içindeki turlarda, otel başına', u.odasiz, '#/operasyon/odalama'),
  ].filter(Boolean);

  const turlar = v.yaklasan.map((t) => {
    const yuzde = Math.min(100, Math.round((t.yolcu / t.kapasite) * 10) * 10);
    const kalan = gunFarki(B, t.baslangic);
    const ne = t.baslangic > B ? `${kalan} gün sonra hareket` : t.bitis >= B ? 'Yolda' : 'Döndü';
    return `<div class="tur-karti">
      <div class="tarih"><b>${t.baslangic.slice(8, 10)}</b><small>${kisaAy(t.baslangic)}</small></div>
      <div class="orta"><b>${esc(t.ad)}</b><small>${esc(t.kod)} · ${trTarih(t.baslangic)} – ${trTarih(t.bitis)} · ${esc(ne)}</small></div>
      <div class="doluluk" title="${t.yolcu}/${t.kapasite} kişi"><i class="d${yuzde}"></i></div>
      <span class="soluk">${t.yolcu}/${t.kapasite}</span>
      ${rozet(v.durumlar[t.durum] || t.durum, DURUM_RENK[t.durum])}
    </div>`;
  }).join('');

  return {
    baslik: 'Panel',
    html: `
    <div class="sayfa-bas"><div><h1>${selam}, ${esc(D.kullanici.ad_soyad.split(' ')[0])}</h1><p>${trTarih(B)} · Bugünün özeti</p></div></div>
    <section class="izgara dort" aria-label="Özet">
      <a class="kart kpi baglanti" href="#/yolcular"><span>Kayıtlı yolcu</span><b>${sayiBicim(s.yolcu)}</b></a>
      <div class="kart kpi"><span>Aktif / yaklaşan tur</span><b>${sayiBicim(s.aktifTur)}</b></div>
      <div class="kart kpi altin"><span>14 gün içinde hareket</span><b>${sayiBicim(s.yaklasanHareket)}</b></div>
      <a class="kart kpi baglanti" href="#/yolcular/talepler"><span>Açık talep</span><b>${sayiBicim(s.acikTalep)}</b></a>
    </section>
    <section class="izgara iki">
      <div class="kart"><div class="kart-bas"><h2>Uyarılar</h2><span class="eylemler">${uyarilar.length ? rozet(`${uyarilar.length} konu`, 'altin') : ''}<a href="#/operasyon/uyarilar">Seçili turun ayrıntılı uyarıları</a></span></div>
        <div class="uyari-listesi">${uyarilar.join('') || `<div class="bos">${ikon('kalkan', 28)}<p>Bekleyen uyarı yok.</p></div>`}</div></div>
      <div class="kart"><div class="kart-bas"><h2>Yaklaşan turlar</h2><a href="#/turlar">Tümü</a></div>
        <div>${turlar || '<div class="bos"><p>Yaklaşan tur yok.</p></div>'}</div></div>
    </section>`,
  };
}
