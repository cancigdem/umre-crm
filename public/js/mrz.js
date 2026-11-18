// ============================================================
//  PASAPORT MRZ ÇÖZÜMLEYİCİ (ICAO 9303, TD3: 2 satır × 44 karakter)
//  Saf JavaScript; tarayıcıda ve testlerde (Node) aynı kod çalışır.
//
//  Satır 1: P<ÜLKE SOYAD<<AD<İKİNCİ<AD<<<<<
//  Satır 2: BELGE_NO(9) K UYRUK(3) DOĞUM(6) K CİNSİYET BİTİŞ(6) K KİŞİSEL(14) K BİLEŞİK_K
//  K = kontrol hanesi (ağırlıklar 7-3-1). Kontrol haneleri sayesinde yazı tanıma hataları yakalanır.
//  TAHMİN YAPILMAZ: yalnızca kesin dönüşümler uygulanır (rakam olması gereken yerde O→0 gibi).
//  Kontrol hanesi tutmayan alan işaretlenir ve personel pasaporttan kontrol eder.
//  (Tek karakteri değiştirip kontrol hanesini tutturmak yanlış numara üretebilir; bileşik
//  kontrol hanesi de aynı ağırlıkları kullandığı için bunu yakalayamaz.)
// ============================================================

const DEGER = (c) => (c === '<' ? 0 : c >= '0' && c <= '9' ? c.charCodeAt(0) - 48 : c >= 'A' && c <= 'Z' ? c.charCodeAt(0) - 55 : -1);
const AGIRLIK = [7, 3, 1];

/** Kontrol hanesini hesaplar; geçersiz karakter varsa -1 döner */
export function kontrolHanesi(metin) {
  let t = 0;
  for (let i = 0; i < metin.length; i++) {
    const d = DEGER(metin[i]);
    if (d < 0) return -1;
    t += d * AGIRLIK[i % 3];
  }
  return t % 10;
}
const kontrolTutar = (alan, hane) => (hane === '<' ? /^<*$/.test(alan) || kontrolHanesi(alan) === 0 : kontrolHanesi(alan) === DEGER(hane) && /\d/.test(hane));

// Yazı tanımanın sık karıştırdığı karakterler
const HARFTEN_RAKAMA = { O: '0', Q: '0', D: '0', U: '0', I: '1', L: '1', T: '1', Z: '2', S: '5', B: '8', G: '6' };
const RAKAMDAN_HARFE = { 0: 'O', 1: 'I', 2: 'Z', 5: 'S', 8: 'B', 6: 'G' };

const rakamYap = (s) => s.replace(/[A-Z]/g, (c) => HARFTEN_RAKAMA[c] || c);
const harfYap = (s) => s.replace(/\d/g, (c) => RAKAMDAN_HARFE[c] || c);

/** Ham yazı tanıma çıktısını MRZ karakter kümesine indirger */
export function satirTemizle(s) {
  return String(s || '').toUpperCase()
    .replace(/[«‹(\[{]/g, '<')
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9<]/g, '');
}

/** Metindeki olası MRZ satır çiftini bulur (alt alta iki uzun satır, ilki P ile başlar) */
export function mrzSatirlariniBul(metin) {
  const satirlar = String(metin || '').split(/\r?\n/).map(satirTemizle).filter((s) => s.length >= 30);
  for (let i = satirlar.length - 2; i >= 0; i--) {
    if (/^P/.test(satirlar[i]) && satirlar[i + 1].length >= 38) return [satirlar[i], satirlar[i + 1]];
  }
  if (satirlar.length >= 2) return satirlar.slice(-2);
  return null;
}

const ULKE_DUZELT = { 'D<<': 'DEU' };
// ISO 3166-1 alfa-3 ülke kodları ve ICAO'nun özel kodları (uyruk / veren ülke doğrulaması için)
const ULKELER = new Set(`AFG ALA ALB DZA ASM AND AGO AIA ATA ATG ARG ARM ABW AUS AUT AZE BHS BHR BGD BRB BLR BEL BLZ BEN BMU BTN BOL BES BIH BWA BVT BRA IOT BRN BGR BFA BDI CPV KHM CMR CAN CYM CAF TCD CHL CHN CXR CCK COL COM COG COD COK CRI CIV HRV CUB CUW CYP CZE DNK DJI DMA DOM ECU EGY SLV GNQ ERI EST SWZ ETH FLK FRO FJI FIN FRA GUF PYF ATF GAB GMB GEO DEU GHA GIB GRC GRL GRD GLP GUM GTM GGY GIN GNB GUY HTI HMD VAT HND HKG HUN ISL IND IDN IRN IRQ IRL IMN ISR ITA JAM JPN JEY JOR KAZ KEN KIR PRK KOR KWT KGZ LAO LVA LBN LSO LBR LBY LIE LTU LUX MAC MDG MWI MYS MDV MLI MLT MHL MTQ MRT MUS MYT MEX FSM MDA MCO MNG MNE MSR MAR MOZ MMR NAM NRU NPL NLD NCL NZL NIC NER NGA NIU NFK MKD MNP NOR OMN PAK PLW PSE PAN PNG PRY PER PHL PCN POL PRT PRI QAT REU ROU RUS RWA BLM SHN KNA LCA MAF SPM VCT WSM SMR STP SAU SEN SRB SYC SLE SGP SXM SVK SVN SLB SOM ZAF SGS SSD ESP LKA SDN SUR SJM SWE CHE SYR TWN TJK TZA THA TLS TGO TKL TON TTO TUN TUR TKM TCA TUV UGA UKR ARE GBR USA UMI URY UZB VUT VEN VNM VGB VIR WLF ESH YEM ZMB ZWE RKS GBD GBN GBO GBP GBS UNO UNA UNK XOM XXA XXB XXC XXX EUE UTO`.split(/\s+/));
const ulke = (k) => ULKE_DUZELT[k] || k.replace(/</g, '');
export const ulkeGecerli = (k) => ULKELER.has(k);

function tarih(yymmdd, tur, bugunYil = new Date().getFullYear()) {
  if (!/^\d{6}$/.test(yymmdd)) return null;
  const yy = Number(yymmdd.slice(0, 2)), ay = Number(yymmdd.slice(2, 4)), gun = Number(yymmdd.slice(4, 6));
  const yuzyil = Math.floor(bugunYil / 100) * 100;
  // Doğum tarihi gelecekte olamaz; geçerlilik bitişi en fazla ~20 yıl ileride olabilir
  let yil = yuzyil + yy;
  if (tur === 'dogum' && yil > bugunYil) yil -= 100;
  if (tur === 'bitis' && yil < bugunYil - 50) yil += 100;
  const d = new Date(Date.UTC(yil, ay - 1, gun));
  if (d.getUTCMonth() !== ay - 1 || d.getUTCDate() !== gun) return null;
  return `${yil}-${String(ay).padStart(2, '0')}-${String(gun).padStart(2, '0')}`;
}

/** "AYSE<NUR" → "Ayse Nur" (MRZ'de Türkçe karakter yoktur; personel düzeltir) */
const isim = (s) => s.split('<').filter(Boolean).map((p) => p[0] + p.slice(1).toLowerCase()).join(' ');

/**
 * İki MRZ satırını çözümler.
 * Dönen nesne: { alanlar, kontroller, gecerli, duzeltmeler[], uyarilar[], satirlar[] }
 * gecerli: tüm kontrol haneleri tuttu (gerekirse otomatik düzeltmeyle).
 */
export function mrzCoz(s1, s2, { bugun = new Date() } = {}) {
  let a = satirTemizle(s1), b = satirTemizle(s2);
  const uyarilar = [], duzeltmeler = [];

  if (!a.startsWith('P')) uyarilar.push('Birinci satır "P" ile başlamıyor; belge pasaport olmayabilir veya satır yanlış okundu.');
  // 1. satır: sondaki dolgu karakterleri eksik/fazla okunabilir
  if (a.length < 44) a = a.padEnd(44, '<');
  if (a.length > 44) a = a.slice(0, 44);
  if (b.length !== 44) uyarilar.push(`İkinci satır ${b.length} karakter okundu (olması gereken 44). Lütfen satırı kontrol edin.`);
  b = b.padEnd(44, '<').slice(0, 44);

  // Konuma göre karakter türü düzeltmesi (rakam olması gereken yerde harf vb.)
  const rakamAlan = (ham, etiket) => { const r = rakamYap(ham); if (r !== ham) duzeltmeler.push(`${etiket}: "${ham}" → "${r}"`); return r; };
  const p = {
    no: b.slice(0, 9), noK: b[9], uyruk: harfYap(b.slice(10, 13)), dogum: rakamAlan(b.slice(13, 19), 'Doğum tarihi'), dogumK: rakamYap(b[19]),
    cins: b[20], bitis: rakamAlan(b.slice(21, 27), 'Geçerlilik tarihi'), bitisK: rakamYap(b[27]), kisisel: b.slice(28, 42), kisiselK: b[42] === '<' ? '<' : rakamYap(b[42]), bilesikK: rakamYap(b[43]),
  };
  p.noK = p.noK === '<' ? '<' : rakamYap(p.noK);
  if (!['M', 'F', '<'].includes(p.cins)) { uyarilar.push('Cinsiyet okunamadı.'); p.cins = '<'; }

  const kontroller = {
    belge_no: kontrolTutar(p.no, p.noK),
    dogum: kontrolTutar(p.dogum, p.dogumK),
    bitis: kontrolTutar(p.bitis, p.bitisK),
  };
  kontroller.kisisel = kontrolTutar(p.kisisel, p.kisiselK);
  const bilesik = p.no + p.noK + p.dogum + p.dogumK + p.bitis + p.bitisK + p.kisisel + p.kisiselK;
  kontroller.bilesik = kontrolTutar(bilesik, p.bilesikK);

  // Ad / soyad: SOYAD<<AD<İKİNCİ<AD<<<dolgu. Adlar ilk "<<"den sonra başlar, bir sonraki "<<" ile biter.
  // Dolgudaki "<" işaretleri K/C/L olarak okunabilir: adın sonundaki 1–3 harflik bu tür artıklar atılır.
  const ulkeKod = harfYap(a.slice(2, 5));
  const isimBolum = harfYap(a.slice(5));
  const ilk = isimBolum.indexOf('<<');
  const soyadHam = ilk >= 0 ? isimBolum.slice(0, ilk) : isimBolum.replace(/<+$/, '');
  let kalan = ilk >= 0 ? isimBolum.slice(ilk + 2) : '';
  const ikinci = kalan.indexOf('<<');
  if (ikinci >= 0) kalan = kalan.slice(0, ikinci);
  const adParcalari = kalan.split('<').filter(Boolean);
  while (adParcalari.length > 1 && /^[KCL]{1,3}$/.test(adParcalari[adParcalari.length - 1])) adParcalari.pop();
  if (adParcalari.length === 1 && /^[KCL]{4,}$/.test(adParcalari[0])) adParcalari.pop();
  const soyad = isim(soyadHam);
  const ad = isim(adParcalari.join('<'));
  if (!soyad) uyarilar.push('Soyad okunamadı.');
  if (!ad) uyarilar.push('Ad okunamadı.');

  let uyrukKod = ulke(p.uyruk), ulkeKodu = ulke(ulkeKod);
  if (!ULKELER.has(uyrukKod)) { uyarilar.push(`Uyruk kodu (${uyrukKod || '—'}) tanınmadı; ikinci satır kaymış okunmuş olabilir.`); uyrukKod = null; }
  if (!ULKELER.has(ulkeKodu)) { uyarilar.push(`Veren ülke kodu (${ulkeKodu || '—'}) tanınmadı.`); ulkeKodu = null; }
  const dogumTarihi = tarih(p.dogum, 'dogum', bugun.getFullYear());
  const bitisTarihi = tarih(p.bitis, 'bitis', bugun.getFullYear());
  if (!dogumTarihi) uyarilar.push('Doğum tarihi geçerli bir tarih değil.');
  if (!bitisTarihi) uyarilar.push('Geçerlilik tarihi geçerli bir tarih değil.');
  const bugunIso = bugun.toISOString().slice(0, 10);
  if (bitisTarihi && bitisTarihi < bugunIso) uyarilar.push('Pasaportun süresi dolmuş.');
  else if (bitisTarihi) {
    const alti = new Date(bugun); alti.setMonth(alti.getMonth() + 6);
    if (bitisTarihi < alti.toISOString().slice(0, 10)) uyarilar.push('Pasaportun geçerliliği 6 aydan az.');
  }
  if (Object.entries(kontroller).some(([k, v]) => !v && k !== 'kisisel')) uyarilar.push('Bazı kontrol haneleri tutmadı: işaretli alanları pasaporttan kontrol edin.');

  return {
    alanlar: {
      soyad, ad, pasaport_no: p.no.replace(/<+$/, ''), pasaport_ulke: ulkeKodu, uyruk: uyrukKod,
      dogum_tarihi: dogumTarihi, pasaport_bitis: bitisTarihi, cinsiyet: { M: 'E', F: 'K' }[p.cins] || null,
    },
    kontroller,
    gecerli: kontroller.belge_no && kontroller.dogum && kontroller.bitis && kontroller.bilesik,
    duzeltmeler,
    uyarilar,
    // Düzeltmeler uygulanmış satırlar (personel inceleme ekranında görür ve gerekirse elle düzeltir)
    satirlar: [a, p.no + p.noK + p.uyruk + p.dogum + p.dogumK + p.cins + p.bitis + p.bitisK + p.kisisel + p.kisiselK + p.bilesikK],
  };
}

/**
 * Aynı pasaportun birden çok okumasını alan alan birleştirir.
 * Kontrol hanesi tutan alan hangi okumadaysa oradan alınır; ad satırı için dolgusu en temiz okuma seçilir.
 */
export function mrzBirlestir(sonuclar, secenek = {}) {
  const l = sonuclar.filter(Boolean);
  if (!l.length) return null;
  if (l.length === 1) return l[0];
  const satir1Puan = (s) => (s.match(/</g) || []).length - (s.slice(5).match(/[KCL]{2,}/g) || []).length * 3 + (s.startsWith('P<') ? 5 : 0);
  const s1 = l.map((r) => r.satirlar[0]).sort((x, y) => satir1Puan(y) - satir1Puan(x))[0];
  // Kontrol hanesi tutan okumalar arasında en çok tekrar eden değer (şans eseri tutan tek okumaya karşı)
  const parca = (kontrol, bas, son) => {
    const say = new Map();
    for (const r of l) if (r.kontroller[kontrol]) { const v = r.satirlar[1].slice(bas, son); say.set(v, (say.get(v) || 0) + 1); }
    return say.size ? [...say].sort((x, y) => y[1] - x[1])[0][0] : l[0].satirlar[1].slice(bas, son);
  };
  const ilkUygun = (bas, son, desen) => (l.find((r) => desen.test(r.satirlar[1].slice(bas, son))) || l[0]).satirlar[1].slice(bas, son);
  const govde = parca('belge_no', 0, 10) + ilkUygun(10, 13, /^[A-Z<]{3}$/) + parca('dogum', 13, 20) + ilkUygun(20, 21, /^[MF]$/)
    + parca('bitis', 21, 28) + parca('kisisel', 28, 43);
  // Bileşik kontrol hanesi: okumalardan hangisi tutuyorsa
  let enIyi = null;
  for (const r of l) {
    const aday = mrzCoz(s1, govde + r.satirlar[1][43], secenek);
    if (!enIyi || (aday.kontroller.bilesik && !enIyi.kontroller.bilesik)) enIyi = aday;
    if (aday.gecerli) break;
  }
  return enIyi;
}
