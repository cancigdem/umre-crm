// ============================================================
//  MESAJLAR VE MEMNUNİYET ANKETİ
//  Gerçek WhatsApp/SMS bağlantısı YOKTUR: mesajlar taslak olarak hazırlanır, personel
//  kendi WhatsApp'ında / telefonunda açıp gönderir ve "gönderildi" olarak işaretler.
//  Anket sayfası (/anket/KOD) giriş gerektirmez; her yolcuya özel tek kullanımlık koddur.
// ============================================================
const V = require('../db');
const M = require('../mesaj-kurallari');
const { Hata, rota, YONETICI, id } = require('../yonlendirici');
const { metin, simdi, adaGoreSirala } = require('../yardimci');

const KANAL = { whatsapp: 'WhatsApp', sms: 'SMS', eposta: 'E-posta' };
// Şablonlarda kullanılabilecek yer tutucular
const YER_TUTUCU = ['ad', 'tur', 'tarih', 'acente', 'eksikler', 'bulusma', 'anket', 'google'];

rota('GET', '/api/mesaj-durumu', () => ({
  entegrasyon: { whatsapp: false, sms: false, eposta: false },
  aciklama: 'Resmî WhatsApp Business / İYS kayıtlı SMS bağlantısı kurulmadı. Mesajlar taslak olarak hazırlanır ve personel tarafından elle gönderilir.',
}));

rota('GET', '/api/mesajlar', ({ q }) => {
  const durum = ['taslak', 'gonderildi', 'iptal'].includes(q.durum) ? q.durum : 'taslak';
  const kosul = ['m.durum = ?'], deger = [durum];
  if (q.tur) { kosul.push('k.tur_id = ?'); deger.push(Number(q.tur)); }
  if (durum === 'taslak') { kosul.push('m.planlanan <= ?'); deger.push(simdi()); }
  const satirlar = V.all(`SELECT m.*, y.ad || ' ' || y.soyad AS ad_soyad, y.telefon, y.eposta, y.iletisim_izni, t.ad AS tur_ad, s.ad AS sablon_ad
    FROM mesajlar m JOIN yolcular y ON y.id = m.yolcu_id LEFT JOIN tur_kayitlari k ON k.id = m.tur_kayit_id LEFT JOIN turlar t ON t.id = k.tur_id
    LEFT JOIN mesaj_sablonlari s ON s.kod = m.sablon_kodu
    WHERE ${kosul.join(' AND ')} ORDER BY ${durum === 'taslak' ? 'm.planlanan' : 'COALESCE(m.gonderim_zamani, m.olusturma) DESC'} LIMIT 300`, ...deger);
  const yaklasan = durum === 'taslak' ? M.kurallariCalistir({ yalnizcaOnizleme: true, ileriGun: 14 }).onizleme.sort((a, b) => (a.planlanan < b.planlanan ? -1 : 1)) : [];
  return { satirlar, yaklasan, kanallar: KANAL, sayilar: Object.fromEntries(['taslak', 'gonderildi', 'iptal'].map((d) => [d, V.get(`SELECT COUNT(*) AS n FROM mesajlar WHERE durum = ?${d === 'taslak' ? ' AND planlanan <= ?' : ''}`, d, ...(d === 'taslak' ? [simdi()] : [])).n])) };
});

rota('POST', '/api/mesajlar/kontrol', ({ kullanici, ip }) => {
  const r = M.kurallariCalistir();
  V.islemKaydet({ kullanici, islem: 'Mesaj kuralları elle çalıştırıldı', varlik: 'mesaj', ozet: `${r.olusan} yeni taslak${r.atlanan_izinsiz ? ` · ${r.atlanan_izinsiz} yolcu mesaj izni olmadığı için atlandı` : ''}`, ip });
  return { olusan: r.olusan, atlanan_izinsiz: r.atlanan_izinsiz };
});

function mesajGetir(mid) {
  const m = V.get('SELECT m.*, y.iletisim_izni, y.anonim_tarihi FROM mesajlar m JOIN yolcular y ON y.id = m.yolcu_id WHERE m.id = ?', id(mid));
  if (!m) throw new Hata('Mesaj bulunamadı', 404);
  return m;
}

rota('PUT', '/api/mesajlar/:id', ({ p, govde, kullanici, ip }) => {
  const m = mesajGetir(p.id);
  if (m.durum !== 'taslak') throw new Hata('Yalnızca taslak mesaj düzenlenebilir');
  const yeni = metin(govde.metin, 2000);
  if (!yeni) throw new Hata('Mesaj metni boş olamaz');
  const d = { metin: yeni };
  if (govde.kanal) { if (!KANAL[govde.kanal]) throw new Hata('Geçersiz kanal'); d.kanal = govde.kanal; }
  V.guncelle('mesajlar', m.id, d);
  V.islemKaydet({ kullanici, islem: 'Mesaj taslağı düzenlendi', varlik: 'mesaj', varlikId: m.id, yolcuId: m.yolcu_id, ip });
  return { tamam: true };
});

rota('POST', '/api/mesajlar/:id/gonderildi', ({ p, kullanici, ip }) => {
  const m = mesajGetir(p.id);
  if (m.durum !== 'taslak') throw new Hata('Bu mesaj zaten işaretlenmiş');
  if (!m.iletisim_izni || m.anonim_tarihi) throw new Hata('Yolcunun mesaj izni yok; mesaj gönderilmemeli. Taslağı iptal edin.');
  V.run("UPDATE mesajlar SET durum = 'gonderildi', gonderim_yolu = 'manuel', gonderen = ?, gonderim_zamani = ? WHERE id = ?", kullanici.ad_soyad, simdi(), m.id);
  V.islemKaydet({ kullanici, islem: 'Mesaj elle gönderildi olarak işaretlendi', varlik: 'mesaj', varlikId: m.id, yolcuId: m.yolcu_id, ozet: `${KANAL[m.kanal]} · ${m.sablon_kodu || 'özel'}`, ip });
  return { tamam: true };
});

rota('POST', '/api/mesajlar/:id/iptal', ({ p, kullanici, ip }) => {
  const m = mesajGetir(p.id);
  if (m.durum !== 'taslak') throw new Hata('Yalnızca taslak iptal edilebilir');
  V.run("UPDATE mesajlar SET durum = 'iptal' WHERE id = ?", m.id);
  V.islemKaydet({ kullanici, islem: 'Mesaj taslağı iptal edildi', varlik: 'mesaj', varlikId: m.id, yolcuId: m.yolcu_id, ip });
  return { tamam: true };
});

// Tura duyuru: mesaj izni olan tüm yolculara taslak hazırlar
rota('POST', '/api/turlar/:id/duyuru', ({ p, govde, kullanici, ip }) => {
  const t = V.get('SELECT * FROM turlar WHERE id = ?', id(p.id));
  if (!t) throw new Hata('Tur bulunamadı', 404);
  const sablon = metin(govde.metin, 2000);
  if (!sablon) throw new Hata('Duyuru metni gerekli');
  const z = simdi();
  const kayitlar = V.all(`SELECT k.id, k.tur_id, y.id AS yolcu_id, y.ad || ' ' || y.soyad AS ad_soyad, y.telefon, y.eposta, y.iletisim_izni,
      t.ad AS tur_ad, t.baslangic, t.bulusma_yeri, t.bulusma_saati
    FROM tur_kayitlari k JOIN yolcular y ON y.id = k.yolcu_id JOIN turlar t ON t.id = k.tur_id
    WHERE k.tur_id = ? AND k.durum != 'iptal' AND y.anonim_tarihi IS NULL`, t.id);
  let n = 0, izinsiz = 0, iletisimsiz = 0;
  const grup = `duyuru:${t.id}:${Date.now()}`;
  V.islem(() => {
    for (const k of kayitlar) {
      if (!k.iletisim_izni) { izinsiz++; continue; }
      if (!M.kanalSec(k)) { iletisimsiz++; continue; }
      if (M.taslakOlustur({ anahtar: `${grup}:${k.id}`, sablon_kodu: null, kayit: k, metin: M.metinOlustur(sablon, { ...k, tarih: k.baslangic }), planlanan: z, olusturan: kullanici.kullanici_adi })) n++;
    }
  });
  V.islemKaydet({ kullanici, islem: 'Tur duyurusu taslakları hazırlandı', varlik: 'tur', varlikId: t.id, ozet: `${t.ad} · ${n} taslak${izinsiz ? ` · ${izinsiz} izinsiz atlandı` : ''}`, ip });
  return { olusan: n, izinsiz, iletisimsiz };
});

// ---------- Şablonlar (yönetici) ----------
rota('GET', '/api/mesaj-sablonlari', () => ({ satirlar: V.all('SELECT * FROM mesaj_sablonlari ORDER BY rowid'), yer_tutucular: YER_TUTUCU }));
rota('PUT', '/api/mesaj-sablonlari/:kod', ({ p, govde, kullanici, ip }) => {
  const s = V.get('SELECT * FROM mesaj_sablonlari WHERE kod = ?', p.kod);
  if (!s) throw new Hata('Şablon bulunamadı', 404);
  const yeni = metin(govde.metin, 2000);
  if (!yeni) throw new Hata('Şablon metni boş olamaz');
  const bilinmeyen = [...yeni.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).filter((x) => !YER_TUTUCU.includes(x));
  if (bilinmeyen.length) throw new Hata(`Bilinmeyen yer tutucu: {${bilinmeyen.join('}, {')}}`);
  if (s.kod === 'donus_anket' && !yeni.includes('{anket}')) throw new Hata('Anket mesajı {anket} bağlantısını içermeli');
  // Tarafsız yorum daveti: puana göre ayrım yapan ifadeler kabul edilmez
  if (s.kod === 'donus_anket' && /memnun\s*(kald[ıi]ysan|iseniz)|5\s*y[ıi]ld[ıi]z|olumlu\s+yorum/i.test(yeni)) throw new Hata('Yorum daveti tarafsız olmalı; yalnızca memnun yolculardan veya belirli puan isteyen ifadeler kullanılamaz');
  V.run('UPDATE mesaj_sablonlari SET metin = ?, aktif = ? WHERE kod = ?', yeni, govde.aktif === false ? 0 : 1, s.kod);
  V.islemKaydet({ kullanici, islem: 'Mesaj şablonu güncellendi', varlik: 'sablon', ozet: s.ad, ip });
  return { tamam: true };
}, { roller: YONETICI });

// ---------- Anket sonuçları (personel) ----------
rota('GET', '/api/anketler', ({ q }) => {
  const kosul = ['1 = 1'], deger = [];
  if (q.tur) { kosul.push('k.tur_id = ?'); deger.push(Number(q.tur)); }
  const satirlar = adaGoreSirala(V.all(`SELECT a.*, y.id AS yolcu_id, y.ad, y.soyad, y.telefon, t.ad AS tur_ad, t.bitis
    FROM anketler a JOIN tur_kayitlari k ON k.id = a.tur_kayit_id JOIN yolcular y ON y.id = k.yolcu_id JOIN turlar t ON t.id = k.tur_id
    WHERE ${kosul.join(' AND ')}`, ...deger)).sort((a, b) => (b.yanit_zamani || '').localeCompare(a.yanit_zamani || ''));
  const yanitli = satirlar.filter((s) => s.puan);
  return {
    satirlar: satirlar.map((s) => ({ ...s, ad_soyad: `${s.ad} ${s.soyad}` })),
    ozet: { gonderilen: satirlar.length, yanit: yanitli.length, ortalama: yanitli.length ? Math.round((yanitli.reduce((t, s) => t + s.puan, 0) / yanitli.length) * 10) / 10 : null,
      dagilim: [1, 2, 3, 4, 5].map((p) => yanitli.filter((s) => s.puan === p).length), aranacak: satirlar.filter((s) => s.takip_durumu === 'aranacak').length },
  };
});
rota('PUT', '/api/anketler/:id', ({ p, govde, kullanici, ip }) => {
  const a = V.get('SELECT a.*, k.yolcu_id FROM anketler a JOIN tur_kayitlari k ON k.id = a.tur_kayit_id WHERE a.id = ?', id(p.id));
  if (!a) throw new Hata('Anket bulunamadı', 404);
  if (!['aranacak', 'arandi'].includes(govde.takip_durumu)) throw new Hata('Geçersiz takip durumu');
  V.run('UPDATE anketler SET takip_durumu = ? WHERE id = ?', govde.takip_durumu, a.id);
  V.islemKaydet({ kullanici, islem: 'Anket takibi güncellendi', varlik: 'anket', varlikId: a.id, yolcuId: a.yolcu_id, ozet: govde.takip_durumu === 'arandi' ? 'Yolcu arandı' : 'Aranacak', ip });
  return { tamam: true };
});

// ---------- Herkese açık anket sayfası ----------
// Kod tahmin edilemez (10 karakter); istek sınırı vardır. Yalnızca adın ilk kelimesi ve tur adı döner.
const istekler = new Map();
function sinirla(ip) {
  const t = Date.now();
  const l = (istekler.get(ip) || []).filter((x) => x > t - 10 * 60_000);
  if (l.length >= 30) throw new Hata('Çok fazla istek. Lütfen biraz sonra tekrar deneyin.', 429);
  l.push(t); istekler.set(ip, l);
}
setInterval(() => { const s = Date.now() - 10 * 60_000; for (const [k, l] of istekler) if (!l.some((x) => x > s)) istekler.delete(k); }, 10 * 60_000).unref();

function anketBul(kod) {
  if (!/^[A-Z0-9]{10}$/.test(String(kod))) throw new Hata('Anket bağlantısı geçersiz', 404);
  const a = V.get(`SELECT a.*, y.ad, y.anonim_tarihi, t.ad AS tur_ad FROM anketler a JOIN tur_kayitlari k ON k.id = a.tur_kayit_id
    JOIN yolcular y ON y.id = k.yolcu_id JOIN turlar t ON t.id = k.tur_id WHERE a.kod = ?`, kod);
  if (!a || a.anonim_tarihi) throw new Hata('Anket bağlantısı geçersiz', 404);
  return a;
}
rota('GET', '/api/anket/:kod', ({ p, ip }) => {
  sinirla(ip);
  const a = anketBul(p.kod);
  const ayar = V.ayarlar();
  return { ad: String(a.ad).split(' ')[0], tur: a.tur_ad, acente: ayar.acente_adi, yanitlandi: !!a.puan, google: a.puan ? ayar.google_yorum_adresi || null : null };
}, { acik: true });
rota('POST', '/api/anket/:kod', ({ p, govde, ip }) => {
  sinirla(ip);
  const a = anketBul(p.kod);
  if (a.puan) throw new Hata('Bu anket daha önce yanıtlandı. Teşekkür ederiz.', 409);
  const puan = Number(govde.puan);
  if (!Number.isInteger(puan) || puan < 1 || puan > 5) throw new Hata('Lütfen 1 ile 5 arasında bir puan seçin');
  V.run('UPDATE anketler SET puan = ?, yorum = ?, oneri = ?, yanit_zamani = ?, takip_durumu = ? WHERE id = ?',
    puan, metin(govde.yorum, 2000), metin(govde.oneri, 1000), simdi(), puan <= 3 ? 'aranacak' : null, a.id);
  V.islemKaydet({ islem: 'Memnuniyet anketi yanıtlandı', varlik: 'anket', varlikId: a.id, ozet: `${puan}/5`, ip });
  // Google yorum daveti puandan bağımsız olarak herkese gösterilir (tarafsız davet)
  return { tamam: true, google: V.ayarlar().google_yorum_adresi || null };
}, { acik: true });

module.exports = { KANAL };
