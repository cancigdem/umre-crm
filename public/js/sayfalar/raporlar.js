// ============================================================
//  RAPORLAR — tur bazında Excel / PDF raporlar ve turlar arası genel özet
//  Raporlarda pasaport numarası yer almaz. Odalama ve uçuş listeleri kendi ekranlarından alınır.
// ============================================================
import { D, api, esc, ikon, trTarih, para, rozet, toast, hataGoster, bugun } from '../ortak.js';
import { xlsxOlustur, pdfOlustur, dosyaIndir, dosyaAdi } from '../disa-aktar.js';
import { turlarDegisti } from './turlar.js';

const ODEME = { pesin: 'Peşin', taksit: 'Taksitli', albaraka: 'Albaraka' };
const EVRAK = { eksik: 'Eksik', teslim: 'Teslim', kontrol: 'Tamam', red: 'Reddedildi' };
const VIZE = { bekliyor: 'Bekliyor', basvuruldu: 'Başvuruldu', onaylandi: 'Onaylandı', reddedildi: 'Reddedildi' };
const NUSUK = { bekliyor: 'Bekliyor', kayitli: 'Kayıtlı', hatali: 'Hatalı' };
const DURUM = { planlama: 'Planlama', satista: 'Satışta', hazirlik: 'Hazırlık', yolda: 'Yolda', tamamlandi: 'Tamamlandı', iptal: 'İptal' };
const durum = { tur: null, bas: `${bugun().slice(0, 4)}-01-01`, bit: `${bugun().slice(0, 4)}-12-31` };
const tl = (n, pb) => para(n, pb);
const yuzde = (a, b) => (b ? `%${Math.round((a / b) * 100)}` : '—');

// ---------- Rapor tanımları: her biri tablo bölümleri döndürür ----------
function bilgiTablosu(baslik, satirlar, ek = {}) {
  return { baslik, basliklar: ['Bilgi', 'Değer'], satirlar, genislikler: [200, '*'], ...ek };
}

export const RAPORLAR = {
  ozet: {
    ad: 'Tur özeti', aciklama: 'Doluluk, yolcu profili, oda ve ödeme dağılımı, konaklama, uçuş, kafileler, finans ve memnuniyet',
    bolumler: (r) => {
      const o = r.ozet, t = r.tur;
      const fin = Object.entries(r.finans).flatMap(([pb, f]) => [[`Toplam satış (${pb})`, tl(f.toplam, pb)], [`Tahsil edilen (${pb})`, `${tl(f.odenen, pb)} · ${yuzde(f.odenen, f.toplam)}`], [`Kalan borç (${pb})`, tl(f.kalan, pb)], [`Vadesi geçen (${pb})`, tl(f.geciken, pb)]]);
      return [
        bilgiTablosu(`Tur özeti · ${t.ad}`, [
          ['Tur', `${t.ad} (${t.kod})`], ['Tarih', `${trTarih(t.baslangic)} – ${trTarih(t.bitis)}`], ['Durum', DURUM[t.durum]],
          ['Doluluk', `${o.yolcu} / ${o.kapasite} (${yuzde(o.yolcu, o.kapasite)})`], ['Ön kayıt / iptal', `${o.on_kayit} / ${o.iptal}`],
          ['Cinsiyet', `${o.kadin} kadın · ${o.erkek} erkek`], ['Yaş', o.yas_ort != null ? `ort. ${o.yas_ort} (${o.yas_min}–${o.yas_max}) · 65 yaş üstü ${o.yas_65_ustu}` : '—'],
          ['Oda tipi tercihi', [2, 3, 4].map((x) => `${x}'li: ${o.oda_tipi[x]}`).join(' · ')],
          ['Ödeme şekli', Object.entries(o.odeme_turu).map(([k, n]) => `${ODEME[k]}: ${n}`).join(' · ')],
          ...fin,
          ['Memnuniyet', r.anket.yanit ? `${r.anket.ortalama} / 5 · ${r.anket.yanit} yanıt (${yuzde(r.anket.yanit, r.anket.gonderilen)})` : r.anket.gonderilen ? `${r.anket.gonderilen} anket gönderildi, yanıt yok` : '—'],
        ], { bilgiler: [`Acente: ${r.acente}`, `Rapor tarihi: ${r.olusturma.slice(0, 16)}`] }),
        { baslik: 'Konaklama', ayniSayfa: true, basliklar: ['Şehir', 'Otel', 'Giriş', 'Çıkış', 'Oda', 'Yerleşen'], satirlar: r.konaklamalar.map((k) => [k.sehir === 'mekke' ? 'Mekke' : 'Medine', k.otel_ad, trTarih(k.giris), trTarih(k.cikis), k.oda, `${k.yerlesen} / ${o.yolcu}`]) },
        { baslik: 'Uçuşlar', ayniSayfa: true, basliklar: ['Yön', 'Havayolu', 'Uçuş', 'Güzergâh', 'Tarih', 'Saat', 'PNR', 'Yolcu'], satirlar: r.ucuslar.map((u) => [u.yon === 'gidis' ? 'Gidiş' : 'Dönüş', u.havayolu, u.ucus_no, `${u.kalkis_yeri} – ${u.varis_yeri}`, trTarih(u.tarih), [u.kalkis_saati, u.varis_saati].filter(Boolean).join(' – '), u.pnr || '', `${u.yolcu} / ${o.yolcu}`]) },
        { baslik: 'Kafileler', ayniSayfa: true, basliklar: ['Kafile', 'Rehber', 'Rehber telefonu', 'Yolcu'], satirlar: r.kafileler.map((k) => [k.ad, k.rehber || '—', k.rehber_tel || '', k.yolcu]) },
      ];
    },
  },
  yolcu: {
    ad: 'Yolcu listesi', aciklama: 'İletişim, kafile, oda ve uçuş bilgileriyle (pasaport numarası olmadan)',
    bolumler: (r) => [{ baslik: `Yolcu listesi · ${r.tur.ad}`, bilgiler: [`${r.yolcular.length} yolcu · ${trTarih(r.tur.baslangic)} – ${trTarih(r.tur.bitis)}`],
      basliklar: ['#', 'Ad soyad', 'Kayıt no', 'Telefon', 'C.', 'Yaş', 'Kafile', 'Mekke odası', 'Medine odası', 'Gidiş', 'Dönüş'],
      genislikler: [18, 88, 60, 78, 16, 22, 50, '*', '*', 42, 42],
      satirlar: r.yolcular.map((y, i) => [i + 1, y.ad_soyad, y.kayit_no, y.telefon || '', y.cinsiyet || '', y.yas ?? '', y.kafile || '', y.mekke_oda, y.medine_oda, y.gidis, y.donus]),
      altBilgi: ['Pasaport numaraları bu raporda yer almaz; havayolu için Operasyon › Uçuş listesini kullanın.'] }],
  },
  finans: {
    ad: 'Finans raporu', aciklama: 'Yolcu bazında tutar, ödenen ve kalan; ödeme yöntemi dağılımı; tahsilat hareketleri',
    bolumler: (r) => {
      const toplamlar = Object.entries(r.finans).map(([pb, f]) => `${pb}: satış ${tl(f.toplam, pb)} · tahsil ${tl(f.odenen, pb)} (${yuzde(f.odenen, f.toplam)}) · kalan ${tl(f.kalan, pb)} · vadesi geçen ${tl(f.geciken, pb)}`);
      return [
        { baslik: `Finans raporu · ${r.tur.ad}`, bilgiler: [...toplamlar, `Ödeme yöntemine göre (iadeler düşülmüş): ${Object.entries(r.yontem_dagilimi).map(([k, v]) => `${k} ${v.toLocaleString('tr-TR')}`).join(' · ') || '—'}`],
          basliklar: ['Yolcu', 'Ödeme şekli', 'Para birimi', 'Tutar', 'Ödenen', 'Kalan', 'Vadesi geçen'], genislikler: ['*', 70, 50, 80, 80, 80, 80],
          satirlar: r.yolcular.map((y) => [y.ad_soyad, ODEME[y.odeme_turu], y.para_birimi, y.fiyat, y.odenen, Math.max(0, y.kalan), y.geciken || '']),
          altBilgi: ['Kalan borç yalnızca kaydedilen tahsilatlardan hesaplanır. Albaraka bilgileri elle girilmiştir; banka bağlantısı yoktur.'] },
        { baslik: 'Tahsilat ve iade hareketleri', ayniSayfa: true, basliklar: ['Makbuz', 'Tarih', 'Yolcu', 'Tür', 'Yöntem', 'Tutar', 'Döviz', 'Durum'], genislikler: [64, 56, '*', 40, 90, 64, 90, 90],
          satirlar: r.tahsilatlar.map((h) => [h.makbuz_no, trTarih(h.tarih), h.ad_soyad, h.tur === 'iade' ? 'İade' : 'Tahsilat', h.yontem, (h.tur === 'iade' ? -1 : 1) * h.tutar, h.islem, h.durum === 'iptal' ? `İptal: ${h.iptal_nedeni || ''}` : 'Geçerli']) },
      ];
    },
  },
  evrak: {
    ad: 'Evrak, vize ve Nusuk', aciklama: 'Yolcu bazında evrak durumları, vize ve Nusuk',
    bolumler: (r) => [{ baslik: `Evrak, vize ve Nusuk · ${r.tur.ad}`, bilgiler: [`Evrak son teslim: ${trTarih(r.tur.evrak_son_teslim)}`],
      basliklar: ['Yolcu', ...r.evrak_turleri.map((t) => t.ad.split(' (')[0]), 'Vize', 'Nusuk'],
      satirlar: r.yolcular.map((y) => [y.ad_soyad, ...r.evrak_turleri.map((t) => EVRAK[y.evrak[t.kod] || 'eksik']), VIZE[y.vize], NUSUK[y.nusuk]]),
      altBilgi: [r.evrak_turleri.map((t) => `${t.ad.split(' (')[0]}: ${r.yolcular.filter((y) => y.evrak[t.kod] === 'kontrol').length}/${r.yolcular.length}`).join(' · '),
        `Vize onaylı: ${r.yolcular.filter((y) => y.vize === 'onaylandi').length}/${r.yolcular.length} · Nusuk kayıtlı: ${r.yolcular.filter((y) => y.nusuk === 'kayitli').length}/${r.yolcular.length}`] }],
  },
  memnuniyet: {
    ad: 'Memnuniyet', aciklama: 'Anket yanıt oranı, puan dağılımı ve yorumlar (isimsiz)',
    bolumler: (r) => {
      const a = r.anket;
      return [
        bilgiTablosu(`Memnuniyet · ${r.tur.ad}`, [['Gönderilen anket', a.gonderilen], ['Yanıt', `${a.yanit} (${yuzde(a.yanit, a.gonderilen)})`], ['Ortalama puan', a.ortalama ?? '—'],
          ...[5, 4, 3, 2, 1].map((p) => [`${p} puan`, a.dagilim[p - 1]]), ['Aranacak (1–3 puan)', a.aranacak]]),
        { baslik: 'Yorum ve öneriler', ayniSayfa: true, basliklar: ['Puan', 'Yorum', 'Öneri', 'Tarih'], genislikler: [34, '*', '*', 70],
          satirlar: a.yorumlar.map((y) => [y.puan, y.yorum || '', y.oneri || '', trTarih(y.zaman?.slice(0, 10))]), altBilgi: ['Yorumlar kişiyle eşleştirilmeden (isimsiz) listelenir.'] },
      ];
    },
  },
  transfer: {
    ad: 'Otobüs ve transfer planı', aciklama: 'Tarih sırasıyla güzergâh, kafile, firma, plaka, şoför',
    bolumler: (r) => [{ baslik: `Otobüs ve transfer planı · ${r.tur.ad}`, basliklar: ['Tarih', 'Saat', 'Güzergâh', 'Kafile', 'Firma', 'Plaka', 'Şoför', 'Telefon', 'Kapasite'],
      genislikler: [56, 34, '*', 60, 80, 56, 70, 70, 44],
      satirlar: r.transferler.map((t) => [trTarih(t.tarih), t.saat || '', t.guzergah, t.kafile_ad || 'Tüm tur', t.firma || '', t.arac_plaka || '', t.sofor_ad || '', t.sofor_tel || '', t.kapasite || '']),
      altBilgi: r.transferler.length ? [] : ['Transfer kaydı yok.'] }],
  },
};

async function raporAl(turId, anahtarlar, bicim) {
  const r = await api(`/api/turlar/${turId}/rapor?amac=disa&bicim=${bicim}&rapor=${encodeURIComponent(anahtarlar.join(','))}`);
  const bolumler = anahtarlar.flatMap((k) => RAPORLAR[k].bolumler(r).map((b, i) => ({ ...b, sayfa: i ? b.baslik : RAPORLAR[k].ad })));
  const ad = `${anahtarlar.length > 1 ? 'Tur-raporu' : dosyaAdi(RAPORLAR[anahtarlar[0]].ad)}-${dosyaAdi(r.tur.ad)}`;
  if (bicim === 'xlsx') {
    dosyaIndir(xlsxOlustur(bolumler.map((b) => ({ ad: b.sayfa, ustBilgi: [b.baslik, ...(b.bilgiler || [])], basliklar: b.basliklar, satirlar: b.satirlar, altBilgi: b.altBilgi || [] }))), `${ad}.xlsx`);
  } else {
    // PDF'te sayılar para biçimiyle yazılır
    const pb = Object.keys(r.finans)[0] || 'TRY';
    const pdfB = bolumler.map((b, i) => {
      const pbSutun = b.basliklar.indexOf('Para birimi'); // satırın kendi para birimi varsa onu kullan
      return { ...b, ayniSayfa: i > 0 && b.ayniSayfa, satirlar: b.satirlar.map((s) => s.map((h, c) => (typeof h === 'number' && /Tutar|Ödenen|Kalan|Vadesi/.test(b.basliklar[c]) ? tl(h, pbSutun >= 0 ? s[pbSutun] : pb) : h))) };
    });
    await pdfOlustur({ dosya: ad, ustBaslik: `${r.acente} · ${r.tur.ad}`, altNot: `Rapor tarihi: ${r.olusturma.slice(0, 16)}`, bolumler: pdfB });
  }
  toast(`${bicim === 'pdf' ? 'PDF' : 'Excel'} raporu indirildi`);
}

// ============================================================
export async function sayfa({ tur }) {
  const [{ satirlar: turlar }, genel] = await Promise.all([api('/api/turlar'), api(`/api/raporlar/genel?bas=${durum.bas}&bit=${durum.bit}`)]);
  if (!turlar.some((t) => t.id === durum.tur)) durum.tur = tur?.id ?? turlar[0]?.id ?? null;
  const r = durum.tur ? await api(`/api/turlar/${durum.tur}/rapor`) : null;

  const onizleme = r ? (() => {
    const fin = Object.entries(r.finans)[0];
    const eksikEvrak = r.yolcular.filter((y) => r.evrak_turleri.some((t) => t.zorunlu && ['eksik', 'red'].includes(y.evrak[t.kod] || 'eksik'))).length;
    return `<section class="izgara dort">
      <div class="kart kpi"><span>Doluluk</span><b>${r.ozet.yolcu} / ${r.ozet.kapasite}</b></div>
      <div class="kart kpi"><span>Tahsil oranı</span><b>${fin ? yuzde(fin[1].odenen, fin[1].toplam) : '—'}</b></div>
      <div class="kart kpi altin"><span>Evrakı eksik yolcu</span><b>${eksikEvrak}</b></div>
      <div class="kart kpi"><span>Memnuniyet</span><b>${r.anket.ortalama ?? '—'}${r.anket.ortalama ? ' / 5' : ''}</b></div></section>`;
  })() : '';

  const kartlar = Object.entries(RAPORLAR).map(([k, x]) => `<article class="kart rapor-kart"><div><h3>${esc(x.ad)}</h3><p class="soluk">${esc(x.aciklama)}</p></div>
    <div class="eylemler"><button class="dugme kucuk" data-rapor="${k}" data-bicim="xlsx">${ikon('rapor', 14)}Excel</button><button class="dugme kucuk" data-rapor="${k}" data-bicim="pdf">${ikon('evrak', 14)}PDF</button></div></article>`).join('');

  const genelHtml = `<div class="kart"><div class="kart-bas"><h2>Turlar arası genel özet</h2>
      <form class="eylemler" id="genel-form"><input type="date" name="bas" value="${durum.bas}" aria-label="Başlangıç"><input type="date" name="bit" value="${durum.bit}" aria-label="Bitiş">
        <button class="dugme kucuk" type="submit">Göster</button><button class="dugme kucuk" type="button" data-is="genel-excel">${ikon('rapor', 14)}Excel</button></form></div>
    <div class="tablo-kap"><table class="tablo"><thead><tr><th>Tur</th><th>Tarih</th><th>Durum</th><th class="sag">Yolcu</th><th class="sag">Satış</th><th class="sag">Tahsil</th><th class="sag">Kalan</th><th class="sag">Memnuniyet</th></tr></thead><tbody>
    ${genel.turlar.map((t) => { const f = Object.entries(t.finans); return `<tr><td><b>${esc(t.ad)}</b><small class="blok kod soluk">${esc(t.kod)}</small></td><td>${trTarih(t.baslangic)}</td><td>${rozet(DURUM[t.durum], 'gri')}</td>
      <td class="sag">${t.yolcu}/${t.kapasite}</td><td class="sag">${f.map(([pb, x]) => tl(x.toplam, pb)).join('<br>') || '—'}</td><td class="sag">${f.map(([pb, x]) => tl(x.odenen, pb)).join('<br>') || '—'}</td>
      <td class="sag">${f.map(([pb, x]) => tl(x.kalan, pb)).join('<br>') || '—'}</td><td class="sag">${t.anket_ort ?? '—'}${t.anket_yanit ? ` <small class="soluk">(${t.anket_yanit})</small>` : ''}</td></tr>`; }).join('')
      || '<tr><td colspan="8" class="soluk">Bu dönemde tur yok.</td></tr>'}
    </tbody>${genel.turlar.length ? `<tfoot><tr><td colspan="3"><b>Toplam</b></td><td class="sag"><b>${genel.yolcu}</b></td>
      <td class="sag"><b>${Object.entries(genel.toplam).map(([pb, x]) => tl(x.toplam, pb)).join('<br>')}</b></td><td class="sag"><b>${Object.entries(genel.toplam).map(([pb, x]) => tl(x.odenen, pb)).join('<br>')}</b></td>
      <td class="sag"><b>${Object.entries(genel.toplam).map(([pb, x]) => tl(x.kalan, pb)).join('<br>')}</b></td><td></td></tr></tfoot>` : ''}</table></div></div>`;

  return {
    baslik: 'Raporlar',
    html: `<div class="sayfa-bas"><div><h1>Raporlar</h1><p>Tur bazında Excel ve PDF raporlar. Raporlarda pasaport numarası yer almaz; alınan her rapor işlem geçmişine yazılır.</p></div></div>
      <div class="kart rapor-secim">
        <label class="alan"><span>Rapor alınacak tur</span><select data-rapor-tur>${turlar.map((t) => `<option value="${t.id}" ${t.id === durum.tur ? 'selected' : ''}>${esc(t.ad)} · ${trTarih(t.baslangic)} (${DURUM[t.durum]})</option>`).join('')}</select></label>
        <div class="eylemler">${r ? `<button class="dugme ana-dugme" data-hepsi="xlsx">${ikon('rapor', 15)}Tüm raporlar · Excel</button><button class="dugme ana-dugme" data-hepsi="pdf">${ikon('evrak', 15)}Tüm raporlar · PDF</button>` : ''}</div>
      </div>
      ${r ? `${onizleme}<section class="rapor-izgara">${kartlar}
        <article class="kart rapor-kart"><div><h3>Odalama listesi</h3><p class="soluk">Otel, oda tipi ve aynı odadakiler (otele gönderilir)</p></div><div class="eylemler"><button class="dugme kucuk" data-git="odalama">Odalama ekranına git ›</button></div></article>
        <article class="kart rapor-kart"><div><h3>Uçuş listesi</h3><p class="soluk">Havayoluna gönderilecek liste (isteğe bağlı tam pasaport no)</p></div><div class="eylemler"><button class="dugme kucuk" data-git="ucus">Uçuş ekranına git ›</button></div></article>
      </section>` : '<div class="kart"><div class="bos"><p>Henüz tur yok.</p></div></div>'}
      ${genelHtml}`,
    sonra: (el, yenile) => {
      el.querySelector('[data-rapor-tur]')?.addEventListener('change', (e) => { durum.tur = Number(e.target.value); yenile(); });
      el.querySelector('#genel-form').addEventListener('submit', (e) => { e.preventDefault(); durum.bas = e.target.bas.value; durum.bit = e.target.bit.value; yenile(); });
      el.addEventListener('click', async (e) => {
        try {
          const b = e.target.closest('[data-rapor], [data-hepsi], [data-git], [data-is]');
          if (!b) return;
          b.disabled = true;
          if (b.dataset.rapor) await raporAl(durum.tur, [b.dataset.rapor], b.dataset.bicim);
          if (b.dataset.hepsi) await raporAl(durum.tur, Object.keys(RAPORLAR), b.dataset.hepsi);
          if (b.dataset.git) turlarDegisti(durum.tur, `#/operasyon/${b.dataset.git}`);
          if (b.dataset.is === 'genel-excel') {
            const pbler = Object.keys(genel.toplam);
            dosyaIndir(xlsxOlustur([{ ad: 'Genel özet', ustBilgi: ['Turlar arası genel özet', `${trTarih(genel.bas)} – ${trTarih(genel.bit)}`],
              basliklar: ['Tur', 'Kod', 'Başlangıç', 'Bitiş', 'Durum', 'Yolcu', 'Kontenjan', ...pbler.flatMap((pb) => [`Satış ${pb}`, `Tahsil ${pb}`, `Kalan ${pb}`]), 'Anket yanıtı', 'Ortalama puan'],
              satirlar: genel.turlar.map((t) => [t.ad, t.kod, trTarih(t.baslangic), trTarih(t.bitis), DURUM[t.durum], t.yolcu, t.kapasite, ...pbler.flatMap((pb) => [t.finans[pb]?.toplam ?? 0, t.finans[pb]?.odenen ?? 0, t.finans[pb]?.kalan ?? 0]), t.anket_yanit, t.anket_ort ?? '']) }]), `Genel-ozet-${genel.bas}-${genel.bit}.xlsx`);
          }
          b.disabled = false;
        } catch (err) { hataGoster(err); e.target.closest('button') && (e.target.closest('button').disabled = false); }
      });
    },
  };
}
