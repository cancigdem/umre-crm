require('./_ortam');
const test = require('node:test');
const assert = require('node:assert/strict');
const { istemci, sunucuBaslat } = require('./_ortam');

let S, V, per, yon;
const ADMIN = { kullanici_adi: 'admin', sifre: 'TestSifre12345' };
const gun = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const BUGUN = gun(0);

test.before(async () => {
  S = await sunucuBaslat();
  V = require('../src/db');
  require('../src/demo').demoVerileriYukle();
  yon = istemci(S.taban);
  await yon('/api/giris', { yontem: 'POST', govde: ADMIN });
  const { veri } = await yon('/api/kullanicilar', { yontem: 'POST', govde: { kullanici_adi: 'per', ad_soyad: 'Personel Test', rol: 'personel' } });
  per = istemci(S.taban);
  await per('/api/giris', { yontem: 'POST', govde: { kullanici_adi: 'per', sifre: veri.gecici_sifre } });
  await per('/api/sifre', { yontem: 'POST', govde: { mevcut: veri.gecici_sifre, yeni: 'PersonelSifre9', tekrar: 'PersonelSifre9' } });
});
test.after(() => S.kapat());

let turId; const k = {};
test('kurulum: peşin, taksitli ve Albaraka kayıtları', async () => {
  turId = (await yon('/api/turlar', { yontem: 'POST', govde: { ad: 'Finans Testi', baslangic: gun(90), bitis: gun(100), kapasite: 10, durum: 'satista', fiyatlar: [{ oda_tipi: 2, fiyat: 100000, para_birimi: 'TRY' }] } })).veri.id;
  for (const [ad, tur] of [['Pesin', 'pesin'], ['Taksit', 'taksit'], ['Banka', 'albaraka']]) {
    const y = (await yon('/api/yolcular', { yontem: 'POST', govde: { ad, soyad: 'Finans' } })).veri.id;
    k[ad] = (await per(`/api/turlar/${turId}/kayitlar`, { yontem: 'POST', govde: { yolcu_id: y, oda_tipi: 2, odeme_turu: tur } })).veri.id;
  }
});

const tahsil = (kid, g, kim = per) => kim(`/api/tur-kayitlari/${kid}/tahsilatlar`, { yontem: 'POST', govde: { tarih: BUGUN, yontem: 'havale', ...g } });

test('tahsilat: makbuz no verilir, kalan borç yalnızca tahsilatla düşer', async () => {
  const r = await tahsil(k.Pesin, { tutar: 30000, aciklama: 'Peşinat' });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  assert.match(r.veri.makbuz_no, /^TAH-\d{2}-\d{4}$/);
  assert.equal(r.veri.ozet.odenen, 30000); assert.equal(r.veri.ozet.kalan, 70000); assert.equal(r.veri.ozet.durum, 'kismi');
});

test('geçersiz tahsilatlar reddedilir: kalan borçtan fazla, ileri tarih, sıfır, bilinmeyen yöntem', async () => {
  assert.equal((await tahsil(k.Pesin, { tutar: 70001 })).durum, 400);
  assert.equal((await tahsil(k.Pesin, { tutar: 10, tarih: gun(1) })).durum, 400);
  assert.equal((await tahsil(k.Pesin, { tutar: 0 })).durum, 400);
  assert.equal((await tahsil(k.Pesin, { tutar: 10, yontem: 'bitcoin' })).durum, 400);
});

test('çift tıklama: aynı istek numarası ikinci tahsilat oluşturmaz', async () => {
  const istek = 'test-istek-0001';
  const a = await tahsil(k.Pesin, { tutar: 1000, istek_no: istek });
  const b = await tahsil(k.Pesin, { tutar: 1000, istek_no: istek });
  assert.equal(a.veri.id, b.veri.id);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM tahsilatlar WHERE istek_no = ?', istek).n, 1);
});

test('döviz tahsilatı: alınan tutar, para birimi ve kur ayrı saklanır; borçtan TL karşılığı düşer', async () => {
  const r = await tahsil(k.Pesin, { islem_para_birimi: 'USD', islem_tutari: 500, kur: 40.5 });
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  const h = V.get('SELECT * FROM tahsilatlar WHERE id = ?', r.veri.id);
  assert.equal(h.tutar, 20250); assert.equal(h.islem_tutari, 500); assert.equal(h.islem_para_birimi, 'USD'); assert.equal(h.kur, 40.5);
  assert.equal(r.veri.ozet.odenen, 51250);
  assert.equal((await tahsil(k.Pesin, { islem_para_birimi: 'USD', islem_tutari: 10 })).durum, 400, 'kur zorunlu');
});

test('tahsilat iptali yalnızca yöneticide ve nedenle; silinmez, borca geri eklenir', async () => {
  const h = V.get("SELECT * FROM tahsilatlar WHERE tur_kayit_id = ? AND islem_para_birimi = 'USD'", k.Pesin);
  assert.equal((await per(`/api/tahsilatlar/${h.id}/iptal`, { yontem: 'POST', govde: { neden: 'x' } })).durum, 403);
  assert.equal((await yon(`/api/tahsilatlar/${h.id}/iptal`, { yontem: 'POST', govde: {} })).durum, 400);
  const r = await yon(`/api/tahsilatlar/${h.id}/iptal`, { yontem: 'POST', govde: { neden: 'Yanlış kur' } });
  assert.equal(r.durum, 200); assert.equal(r.veri.ozet.odenen, 31000);
  const s = V.get('SELECT * FROM tahsilatlar WHERE id = ?', h.id);
  assert.equal(s.durum, 'iptal'); assert.equal(s.iptal_eden, 'admin'); assert.equal(s.iptal_nedeni, 'Yanlış kur');
  assert.equal((await yon(`/api/tahsilatlar/${h.id}/iptal`, { yontem: 'POST', govde: { neden: 'tekrar' } })).durum, 400);
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Tahsilat iptal edildi' AND ozet LIKE '%Yanlış kur%'"));
});

test('iade: yalnızca yönetici, nedeni zorunlu, ödenenden fazla olamaz; ayrı kayıt olarak borcu artırır', async () => {
  assert.equal((await per(`/api/tur-kayitlari/${k.Pesin}/iade`, { yontem: 'POST', govde: { tarih: BUGUN, yontem: 'havale', tutar: 1000, aciklama: 'x' } })).durum, 403);
  assert.equal((await yon(`/api/tur-kayitlari/${k.Pesin}/iade`, { yontem: 'POST', govde: { tarih: BUGUN, yontem: 'havale', tutar: 1000 } })).durum, 400, 'neden');
  assert.equal((await yon(`/api/tur-kayitlari/${k.Pesin}/iade`, { yontem: 'POST', govde: { tarih: BUGUN, yontem: 'havale', tutar: 31001, aciklama: 'x' } })).durum, 400);
  const r = await yon(`/api/tur-kayitlari/${k.Pesin}/iade`, { yontem: 'POST', govde: { tarih: BUGUN, yontem: 'havale', tutar: 1000, aciklama: 'Fazla ödeme iadesi' } });
  assert.equal(r.durum, 200); assert.equal(r.veri.ozet.odenen, 30000); assert.equal(r.veri.ozet.iade, 1000);
  assert.equal(V.get('SELECT tur FROM tahsilatlar WHERE id = ?', r.veri.id).tur, 'iade');
  // İadesi olan tahsilat iptal edilince ödenen eksiye düşecekse engellenir
  const ilk = V.get("SELECT id FROM tahsilatlar WHERE tur_kayit_id = ? AND tur = 'tahsilat' AND durum = 'gecerli' AND tutar = 30000", k.Pesin);
  await yon(`/api/tahsilatlar/${V.get("SELECT id FROM tahsilatlar WHERE tur_kayit_id = ? AND tutar = 1000 AND tur = 'tahsilat'", k.Pesin).id}/iptal`, { yontem: 'POST', govde: { neden: 'test' } });
  // 30.000 iptal edilirse ödenen eksiye (−1.000) düşer: önce iade iptal edilmeli
  const engel = await yon(`/api/tahsilatlar/${ilk.id}/iptal`, { yontem: 'POST', govde: { neden: 'test' } });
  assert.equal(engel.durum, 400); assert.match(engel.veri.hata, /iadeyi iptal/);
  await yon(`/api/tahsilatlar/${r.veri.id}/iptal`, { yontem: 'POST', govde: { neden: 'İade hatalı girildi' } });
  assert.equal((await yon(`/api/tahsilatlar/${ilk.id}/iptal`, { yontem: 'POST', govde: { neden: 'test' } })).durum, 200);
  const son = (await per(`/api/tur-kayitlari/${k.Pesin}/finans`)).veri.ozet;
  assert.equal(son.odenen, 0); assert.equal(son.kalan, 100000);
  assert.equal(V.get('SELECT COUNT(*) AS n FROM tahsilatlar WHERE tur_kayit_id = ?', k.Pesin).n, 4, 'hiçbir kayıt silinmedi (30.000, 1.000, USD, iade)');
});

test('peşin ödemede taksit planı oluşturulamaz; finans kartında Albaraka alanı gelmez', async () => {
  assert.equal((await per(`/api/tur-kayitlari/${k.Pesin}/odeme-plani`, { yontem: 'PUT', govde: { taksitler: [{ vade: gun(10), tutar: 100000 }] } })).durum, 400);
  const v = (await per(`/api/tur-kayitlari/${k.Pesin}/finans`)).veri;
  assert.equal(v.albaraka, null); assert.deepEqual(v.ozet.plan, []);
});

test('taksit planı: toplam fiyata eşit olmalı; ödemeler vade sırasıyla dağıtılır, geciken taksit hesaplanır', async () => {
  const p = (t) => per(`/api/tur-kayitlari/${k.Taksit}/odeme-plani`, { yontem: 'PUT', govde: { taksitler: t } });
  assert.equal((await p([{ vade: gun(10), tutar: 50000 }])).durum, 400, 'toplam eksik');
  assert.equal((await p([{ vade: gun(200), tutar: 100000 }])).durum, 400, 'tur bitişinden sonra');
  const r = await p([{ vade: gun(-20), tutar: 30000, aciklama: 'Peşinat' }, { vade: gun(30), tutar: 35000 }, { vade: gun(-5), tutar: 35000 }]);
  assert.equal(r.durum, 200, JSON.stringify(r.veri));
  await tahsil(k.Taksit, { tutar: 40000 });
  const o = (await per(`/api/tur-kayitlari/${k.Taksit}/finans`)).veri.ozet;
  assert.deepEqual(o.plan.map((x) => [x.vade, x.karsilanan, x.durum]), [[gun(-20), 30000, 'odendi'], [gun(-5), 10000, 'gecikti'], [gun(30), 0, 'bekliyor']]);
  assert.equal(o.geciken, 25000);
  assert.equal(o.kalan, 60000, 'plan borcu düşürmez; yalnızca 40.000 tahsilat düştü');
  const l = (await per(`/api/finans?tur=${turId}`)).veri;
  assert.equal(l.satirlar.find((x) => x.id === k.Taksit).geciken, 25000);
  assert.equal(l.ozet.TRY.geciken, 25000);
});

test('Albaraka: elle girilir; onaysız banka tahsilatı yapılamaz; onay borcu düşürmez; kalan varken tamamlandı denemez', async () => {
  const alb = (g) => per(`/api/tur-kayitlari/${k.Banka}/albaraka`, { yontem: 'PUT', govde: g });
  assert.equal((await tahsil(k.Banka, { tutar: 10000, yontem: 'albaraka' })).durum, 400, 'onay yok');
  assert.equal((await alb({ durum: 'basvuru' })).durum, 400, 'başvuru tarihi gerekli');
  assert.equal((await alb({ durum: 'onaylandi', basvuru_tarihi: gun(-10) })).durum, 400, 'onay bilgisi gerekli');
  assert.equal((await alb({ durum: 'onaylandi', basvuru_tarihi: gun(-10), onay_tarihi: gun(-12), onaylanan_tutar: 80000 })).durum, 400, 'onay başvurudan önce');
  assert.equal((await alb({ durum: 'onaylandi', basvuru_tarihi: gun(-10), onay_tarihi: gun(-2), onaylanan_tutar: 80000 })).durum, 200);
  let v = (await per(`/api/tur-kayitlari/${k.Banka}/finans`)).veri;
  assert.equal(v.ozet.kalan, 100000, 'banka onayı borcu düşürmez');
  assert.equal(v.albaraka.veri_kaynagi, 'manuel'); assert.equal(v.albaraka.guncelleyen, 'per');
  assert.ok(v.albaraka.gecmis.some((g) => /Banka onayladı/.test(g.ozet)));
  assert.equal((await alb({ durum: 'tamamlandi', basvuru_tarihi: gun(-10), onay_tarihi: gun(-2), onaylanan_tutar: 80000 })).durum, 400);
  await tahsil(k.Banka, { tutar: 20000, yontem: 'havale', aciklama: 'Peşinat' });
  assert.equal((await tahsil(k.Banka, { tutar: 80000, yontem: 'albaraka', aciklama: 'Banka ödemesi hesaba geçti' })).durum, 200);
  assert.equal((await alb({ durum: 'tamamlandi', basvuru_tarihi: gun(-10), onay_tarihi: gun(-2), onaylanan_tutar: 80000 })).durum, 200);
  v = (await per(`/api/tur-kayitlari/${k.Banka}/finans`)).veri;
  assert.equal(v.ozet.kalan, 0); assert.equal(v.ozet.durum, 'odendi');
  assert.equal((await per(`/api/tur-kayitlari/${k.Pesin}/albaraka`, { yontem: 'PUT', govde: { durum: 'basvuru', basvuru_tarihi: gun(-1) } })).durum, 400, 'peşin kayıtta Albaraka yok');
});

test('iptal edilen kayda tahsilat girilmez; iade bekleyen olarak listelenir', async () => {
  await per(`/api/tur-kayitlari/${k.Taksit}/iptal`, { yontem: 'POST', govde: { neden: 'Vazgeçti' } });
  assert.equal((await tahsil(k.Taksit, { tutar: 100 })).durum, 400);
  const l = (await per(`/api/finans?tur=${turId}`)).veri;
  assert.equal(l.satirlar.find((x) => x.id === k.Taksit).durum, 'iade_bekliyor');
  assert.equal(l.ozet.TRY.toplam, 200000, 'iptal kayıt satış toplamına girmez');
});

test('makbuz bilgisi döner ve görüntüleme kaydedilir; personel tahsilatı silemez (veritabanı da engeller)', async () => {
  const h = V.get("SELECT id FROM tahsilatlar WHERE tur_kayit_id = ? AND durum = 'gecerli' LIMIT 1", k.Banka);
  const m = (await per(`/api/tahsilatlar/${h.id}/makbuz`)).veri;
  assert.equal(m.kayit.ad_soyad, 'Banka Finans');
  assert.ok(V.get("SELECT 1 FROM islem_gecmisi WHERE islem = 'Makbuz görüntülendi'"));
  assert.throws(() => V.run('DELETE FROM tahsilatlar WHERE id = ?', h.id), /silinemez/);
});

test('panelin borç hesabı finans hesabıyla tutarlıdır', async () => {
  const p = (await per('/api/panel')).veri.uyarilar;
  const f = (await per('/api/finans')).veri;
  const kalanTry = f.satirlar.filter((x) => x.para_birimi === 'TRY' && x.kayit_durum !== 'iptal' && x.kalan > 0);
  assert.equal(p.borclu, kalanTry.length);
  assert.equal(Math.round(p.borcToplam), Math.round(kalanTry.reduce((s, x) => s + x.kalan, 0)));
});
