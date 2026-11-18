// ============================================================
//  DIŞA AKTARMA: Excel (.xlsx) ve PDF
//  Dosyalar tarayıcıda üretilir; sunucuya veya internete gönderilmez.
//  Excel üretici dış paket kullanmaz (eski Umre Takip projesindeki kodun çok sayfalı hâli).
//  PDF için yerel pdfmake (public/vendor/pdfmake) kullanılır; Roboto yazı tipi Türkçe karakterleri içerir.
// ============================================================

// ---------- ZIP (sıkıştırmasız, xlsx kabı için) ----------
const CRC_TABLO = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC_TABLO[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

export function zipOlustur(dosyalar, tur = 'application/zip') {
  const enc = new TextEncoder();
  const parcalar = [], merkez = [];
  let konum = 0;
  for (const [ad, icerik] of dosyalar) {
    const adB = enc.encode(ad), veri = typeof icerik === 'string' ? enc.encode(icerik) : icerik, crc = crc32(veri);
    const yerel = new DataView(new ArrayBuffer(30));
    yerel.setUint32(0, 0x04034b50, true); yerel.setUint16(4, 20, true); yerel.setUint16(6, 0x0800, true);
    yerel.setUint32(14, crc, true); yerel.setUint32(18, veri.length, true); yerel.setUint32(22, veri.length, true); yerel.setUint16(26, adB.length, true);
    const m = new DataView(new ArrayBuffer(46));
    m.setUint32(0, 0x02014b50, true); m.setUint16(4, 20, true); m.setUint16(6, 20, true); m.setUint16(8, 0x0800, true);
    m.setUint32(16, crc, true); m.setUint32(20, veri.length, true); m.setUint32(24, veri.length, true); m.setUint16(28, adB.length, true); m.setUint32(42, konum, true);
    parcalar.push(yerel, adB, veri);
    merkez.push(m, adB);
    konum += 30 + adB.length + veri.length;
  }
  const merkezBoyu = merkez.reduce((s, p) => s + p.byteLength, 0);
  const son = new DataView(new ArrayBuffer(22));
  son.setUint32(0, 0x06054b50, true); son.setUint16(8, dosyalar.length, true); son.setUint16(10, dosyalar.length, true);
  son.setUint32(12, merkezBoyu, true); son.setUint32(16, konum, true);
  return new Blob([...parcalar, ...merkez, son], { type: tur });
}

// ---------- Excel (.xlsx) ----------
const x = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
const sutunHarfi = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
// Excel formül enjeksiyonuna karşı: = + - @ ile başlayan metinler formül olarak yorumlanmasın
const guvenliMetin = (v) => (typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);

function sayfaXml({ ustBilgi = [], basliklar, satirlar, altBilgi = [] }) {
  const hucre = (r, c, v, stil = 0) => {
    const ref = `${sutunHarfi(c)}${r}`;
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}" s="${stil}"><v>${v}</v></c>`;
    if (v === null || v === undefined || v === '') return stil ? `<c r="${ref}" s="${stil}"/>` : '';
    return `<c r="${ref}" s="${stil}" t="inlineStr"><is><t xml:space="preserve">${x(guvenliMetin(v))}</t></is></c>`;
  };
  const rows = [], birlesik = [];
  const sonSutun = sutunHarfi(Math.max(0, basliklar.length - 1));
  let r = 1;
  ustBilgi.forEach((satir, i) => {
    rows.push(`<row r="${r}" ht="${i === 0 ? 24 : 17}" customHeight="1">${hucre(r, 0, satir, i === 0 ? 2 : 3)}</row>`);
    if (basliklar.length > 1) birlesik.push(`A${r}:${sonSutun}${r}`);
    r++;
  });
  if (ustBilgi.length) r++;
  const baslikSatiri = r;
  rows.push(`<row r="${r}" ht="24" customHeight="1">${basliklar.map((b, c) => hucre(r, c, b, 1)).join('')}</row>`); r++;
  for (const s of satirlar) { rows.push(`<row r="${r}" ht="20" customHeight="1">${basliklar.map((_, c) => hucre(r, c, s[c], typeof s[c] === 'number' ? 5 : 4)).join('')}</row>`); r++; }
  if (altBilgi.length) r++;
  for (const a of altBilgi) { rows.push(`<row r="${r}">${hucre(r, 0, a, 3)}</row>`); if (basliklar.length > 1) birlesik.push(`A${r}:${sonSutun}${r}`); r++; }
  const genislik = basliklar.map((b, c) => Math.min(48, Math.max(8, String(b).length + 4, ...satirlar.map((s) => String(s[c] ?? '').length + 3))));
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="${baslikSatiri}" topLeftCell="A${baslikSatiri + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
<cols>${genislik.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rows.join('')}</sheetData>
${birlesik.length ? `<mergeCells count="${birlesik.length}">${birlesik.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
}

const STILLER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font><font><b/><sz val="14"/><color rgb="FF0F4C3A"/><name val="Calibri"/></font><font><sz val="10"/><color rgb="FF5E6F67"/><name val="Calibri"/></font></fonts>
<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF0F4C3A"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFDCE4DF"/></left><right style="thin"><color rgb="FFDCE4DF"/></right><top style="thin"><color rgb="FFDCE4DF"/></top><bottom style="thin"><color rgb="FFDCE4DF"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="center"/></xf></cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** sayfalar: [{ ad, ustBilgi[], basliklar[], satirlar[][], altBilgi[] }] → .xlsx Blob */
export function xlsxOlustur(sayfalar) {
  const kullanilan = new Set();
  const adlar = sayfalar.map((s, i) => {
    let ad = String(s.ad || `Liste ${i + 1}`).replace(/[\[\]:*?/\\]/g, ' ').slice(0, 31).trim() || `Liste ${i + 1}`;
    let n = 2;
    while (kullanilan.has(ad.toLocaleLowerCase('tr-TR'))) ad = `${ad.slice(0, 27)} (${n++})`;
    kullanilan.add(ad.toLocaleLowerCase('tr-TR'));
    return ad;
  });
  const dosyalar = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sayfalar.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${adlar.map((ad, i) => `<sheet name="${x(ad)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sayfalar.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sayfalar.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ...sayfalar.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sayfaXml(s)]),
    ['xl/styles.xml', STILLER],
  ];
  return zipOlustur(dosyalar, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
}

export function dosyaIndir(blob, ad) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = ad;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Dosya adı için güvenli metin: "Demo Umre · 14 Gün" → "Demo-Umre-14-Gun" */
export const dosyaAdi = (s) => String(s || 'liste').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/İ/g, 'I')
  .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'liste';

// ---------- PDF ----------
let pdfSozu = null;
function betik(src) {
  return new Promise((coz, reddet) => {
    const s = document.createElement('script');
    s.src = src; s.onload = coz; s.onerror = () => reddet(new Error('PDF bileşeni yüklenemedi'));
    document.head.append(s);
  });
}
function pdfmakeYukle() {
  if (window.pdfMake?.vfs) return Promise.resolve(window.pdfMake);
  pdfSozu ??= betik('/vendor/pdfmake/pdfmake.min.js').then(() => betik('/vendor/pdfmake/vfs_fonts.js')).then(() => window.pdfMake).catch((e) => { pdfSozu = null; throw e; });
  return pdfSozu;
}

/**
 * bolumler: [{ baslik, bilgiler[], basliklar[], satirlar[][], altBilgi[], genislikler? }]
 * Her bölüm yeni sayfada başlar. Yatay A4.
 */
// PDF yazı tipinde (Roboto) bulunmayan işaretler kutu olarak görünmesin
const pdfMetin = (v) => String(v ?? '').replace(/[→⇒⟶➔➜]/g, '–').replace(/[←⇐]/g, '–').replace(/[✓✔]/g, '+').replace(/[★☆]/g, '*');

export async function pdfOlustur({ dosya, ustBaslik, bolumler, altNot }) {
  const pdfMake = await pdfmakeYukle();
  bolumler = bolumler.map((b) => ({ ...b, baslik: pdfMetin(b.baslik), bilgiler: (b.bilgiler || []).map(pdfMetin), altBilgi: (b.altBilgi || []).map(pdfMetin),
    basliklar: b.basliklar.map(pdfMetin), satirlar: b.satirlar.map((s) => s.map((h) => (typeof h === 'number' ? h : pdfMetin(h)))) }));
  const icerik = [];
  bolumler.forEach((b, i) => {
    if (i && !b.ayniSayfa) icerik.push({ text: '', pageBreak: 'before' });
    icerik.push({ text: b.baslik, style: b.ayniSayfa ? 'altBaslik' : 'baslik' });
    for (const s of b.bilgiler || []) icerik.push({ text: s, style: 'bilgi' });
    icerik.push({
      margin: [0, 10, 0, 6],
      table: {
        headerRows: 1,
        widths: b.genislikler || b.basliklar.map(() => '*'),
        body: [b.basliklar.map((h) => ({ text: h, style: 'tabloBaslik' })), ...b.satirlar.map((s) => b.basliklar.map((_, c) => ({ text: String(s[c] ?? ''), style: 'hucre' })))],
      },
      layout: {
        fillColor: (r) => (r === 0 ? '#0F4C3A' : r % 2 === 0 ? '#F4F8F5' : null),
        hLineColor: () => '#DCE4DF', vLineColor: () => '#DCE4DF',
        paddingTop: () => 5, paddingBottom: () => 5,
      },
    });
    for (const s of b.altBilgi || []) icerik.push({ text: s, style: 'bilgi' });
  });
  const tanim = {
    pageSize: 'A4', pageOrientation: 'landscape', pageMargins: [32, 46, 32, 40],
    info: { title: dosya, creator: 'Umre CRM' },
    header: { text: ustBaslik, margin: [32, 18, 32, 0], style: 'ust' },
    footer: (sayfa, toplam) => ({ columns: [{ text: altNot || '', style: 'ust' }, { text: `${sayfa} / ${toplam}`, alignment: 'right', style: 'ust' }], margin: [32, 10, 32, 0] }),
    content: icerik,
    defaultStyle: { font: 'Roboto', fontSize: 10, color: '#15231D' },
    styles: {
      baslik: { fontSize: 15, bold: true, color: '#0F4C3A', margin: [0, 0, 0, 4] },
      altBaslik: { fontSize: 12, bold: true, color: '#0F4C3A', margin: [0, 12, 0, 2] },
      bilgi: { fontSize: 9.5, color: '#3B4D44', margin: [0, 1, 0, 1] },
      tabloBaslik: { bold: true, color: '#FFFFFF', fontSize: 9.5 },
      hucre: { fontSize: 10 },
      ust: { fontSize: 8, color: '#5F7068' },
    },
  };
  await new Promise((coz, reddet) => {
    try { pdfMake.createPdf(tanim).getBlob((blob) => { dosyaIndir(blob, `${dosya}.pdf`); coz(); }); } catch (e) { reddet(e); }
  });
}
