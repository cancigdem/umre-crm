// Yolcunun açtığı memnuniyet anketi (oturum gerektirmez)
const kok = document.getElementById('anket');
const kod = location.pathname.split('/').pop();
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ESC[c]);
const guvenliAdres = (u) => (/^https:\/\//.test(u || '') ? u : null);

function googleDaveti(adres) {
  const u = guvenliAdres(adres);
  if (!u) return '';
  // Tarafsız davet: puandan bağımsız olarak herkese aynı şekilde gösterilir
  return `<div class="anket-google"><p>Deneyiminizi — olumlu ya da olumsuz — dilerseniz Google üzerinden de paylaşabilirsiniz. Bu tamamen isteğe bağlıdır.</p>
    <a class="dugme" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Google'da değerlendir</a></div>`;
}

function tesekkur(v, google) {
  kok.innerHTML = `<div class="anket-kart"><div class="anket-ust"><span class="marka-ikon">✓</span><h1>Teşekkür ederiz</h1></div>
    <p>Görüşleriniz hizmetimizi geliştirmemize yardımcı olacak. Allah ibadetlerinizi kabul etsin.</p>
    ${googleDaveti(google)}<p class="soluk anket-alt">${esc(v.acente || '')}</p></div>`;
}

function form(v) {
  kok.innerHTML = `<form class="anket-kart" id="f" novalidate>
    <div class="anket-ust"><span class="marka-ikon" aria-hidden="true">☪</span><div><h1>Memnuniyet anketi</h1><p class="soluk">${esc(v.tur)}</p></div></div>
    <p>Sayın ${esc(v.ad)}, umre yolculuğunuzu değerlendirir misiniz? Bu anket yalnızca size özeldir ve bir kez doldurulabilir.</p>
    <fieldset class="yildizlar"><legend>Genel memnuniyetiniz *</legend>
      ${[1, 2, 3, 4, 5].map((p) => `<label><input type="radio" name="puan" value="${p}" required><span aria-hidden="true">★</span><small>${['Hiç memnun değilim', 'Memnun değilim', 'Orta', 'Memnunum', 'Çok memnunum'][p - 1]}</small></label>`).join('')}
    </fieldset>
    <label class="alan"><span>Düşünceleriniz</span><textarea name="yorum" rows="4" maxlength="2000" placeholder="Rehber, otel, ulaşım, organizasyon…"></textarea></label>
    <label class="alan"><span>Önerileriniz</span><textarea name="oneri" rows="2" maxlength="1000"></textarea></label>
    <p class="hata-metni gizli" id="hata"></p>
    <button class="dugme ana-dugme tam" type="submit">Gönder</button>
    <p class="soluk anket-alt">Yanıtlarınız yalnızca ${esc(v.acente || 'acentemiz')} tarafından hizmet kalitesini geliştirmek için kullanılır.</p>
  </form>`;
  const f = document.getElementById('f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const h = document.getElementById('hata');
    const puan = f.querySelector('input[name=puan]:checked')?.value;
    if (!puan) { h.textContent = 'Lütfen bir puan seçin.'; h.classList.remove('gizli'); return; }
    f.querySelector('button').disabled = true;
    try {
      const r = await fetch(`/api/anket/${encodeURIComponent(kod)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ puan: Number(puan), yorum: f.yorum.value, oneri: f.oneri.value }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.hata || 'Gönderilemedi');
      tesekkur(v, d.google);
    } catch (err) { h.textContent = err.message; h.classList.remove('gizli'); f.querySelector('button').disabled = false; }
  });
}

(async () => {
  try {
    const r = await fetch(`/api/anket/${encodeURIComponent(kod)}`);
    const v = await r.json();
    if (!r.ok) throw new Error(v.hata || 'Anket bulunamadı');
    if (v.yanitlandi) tesekkur(v, v.google); else form(v);
  } catch (e) {
    kok.innerHTML = `<div class="anket-kart"><h1>Anket açılamadı</h1><p>${esc(e.message)}</p></div>`;
  }
})();
