// ============================================================
//  HENÜZ GELİŞTİRİLMEYEN EKRANLAR — hangi aşamada geleceğini gösterir
// ============================================================
import { esc, ikon } from '../ortak.js';

const PLAN = {
  yolcular: ['Aşama 1 · Merkezi Yolcu ve CRM', 'Yolcular (CRM)', ['Tek seferlik yolcu kaydı ve mükerrer kayıt kontrolü', 'Yolcu kartı: kimlik, geçmiş turlar, ödemeler', 'Görüşme ve talep kayıtları', 'Pasaport tarama (Aşama 2) buradan başlatılacak']],
};
const OPERASYON = {
  yolcular: ['Aşama 3', 'Tur yolcuları listesi'],
  kafile: ['Aşama 3', 'Kafile, rehber ve otobüs yönetimi'],
};

export async function sayfa({ yol, param, tur }) {
  let asama, baslik, maddeler;
  if (yol === 'operasyon') {
    const [a, aciklama] = OPERASYON[param[0] || 'yolcular'] || ['', ''];
    asama = a; baslik = 'Operasyon'; maddeler = [aciklama, tur ? `Seçili tur: ${tur.ad}` : 'Üstten bir tur seçin'];
  } else {
    [asama, baslik, maddeler] = PLAN[yol] || ['', 'Sayfa bulunamadı', []];
  }
  return {
    baslik,
    html: `<div class="sayfa-bas"><div><h1>${esc(baslik)}</h1></div></div>
      <div class="kart"><div class="bos">${ikon('saat', 34, 1.6)}
        <h2>${esc(asama || 'Bulunamadı')}</h2>
        <p>Bu ekran geliştirme planının ilgili aşamasında eklenecek.</p>
        <ul class="yakinda-liste">${maddeler.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
      </div></div>`,
  };
}
