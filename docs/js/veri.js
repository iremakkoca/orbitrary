/* Developed with assistance from Claude (Anthropic). */
// ORBITRARY — VERİ KATMANI
// data/ klasöründeki sonuçları okur ve sayfalara hazır nesne verir. Hiçbir puan hesaplamaz.
// Biçim: kayit\SITE_VERI_NOTU.md (veri tarafı). Sayıların hepsi dosyalardan gelir.

export const GOREV_SIRA = ['genel', 'mobility', 'geology', 'ice', 'astro'];
// explore.html'in eski Türkçe görev anahtarları → veri dosyalarındaki anahtarlar
export const SITE_GOREV = { genel: 'genel', hareket: 'mobility', jeoloji: 'geology', buz: 'ice', astrobiyoloji: 'astro' };
export const GOREV_AD = { genel: 'General', mobility: 'Mobility test', geology: 'Geology', ice: 'Ice & resources', astro: 'Astrobiology' };
export const KAT_AD = ['Topography', 'Topology', 'Geology', 'Mineralogy', 'Thermal', 'Water/Ice', 'Dust', 'Illumination'];
export const KAT_ANAHTAR = ['topografya', 'topoloji', 'jeoloji', 'mineraloji', 'termal', 'su_buz', 'toz', 'aydinlanma'];

const onbellek = {};
function json(url) {
  // Başarısız istek önbellekte kalmaz: bağlantı geri gelince aynı dosya yeniden istenebilir
  if (!onbellek[url]) onbellek[url] = fetch(url).then(r => { if (!r.ok) throw new Error(url + ' ' + r.status); return r.json(); })
    .catch(e => { delete onbellek[url]; throw e; });
  return onbellek[url];
}

// Koordinat metnini sıkı okur: metnin TAMAMI sayı olmalı ("45abc", "32.5.8" reddedilir). Virgül ondalık ayırıcı olabilir.
// Döner: { lat, lon } ya da { hata: '…' }
export function koordOku(latMetin, lonMetin) {
  const sayi = m => {
    const t = String(m == null ? '' : m).trim().replace(',', '.');
    return /^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(t) ? Number(t) : NaN;
  };
  const lat = sayi(latMetin), lon = sayi(lonMetin);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return { hata: 'Coordinates must be plain numbers, for example 36.48 and -105.73.' };
  if (Math.abs(lat) > 90) return { hata: 'Latitude must be between −90 and 90 (south is negative).' };
  if (Math.abs(lon) > 180) return { hata: 'Longitude must be between −180 and 180 (west is negative).' };
  return { lat, lon };
}
export const meta = () => json('data/meta.json');
export const earth = () => json('data/earth.json');
export const metin = () => json('data/metin.json');
export const ozet = () => json('data/ozet.json');
// Kaynak dosyada Türkçe kalan üç ad, sitede İngilizce gösterilir
export const AD_EN = { 'M-SP': 'Lunar south pole test point', 'M-SHK': 'Shackleton crater', 'R-PHX': 'Phoenix landing site' };
export const hedefler = () => json('data/hedefler.json').then(H => H.map(h => AD_EN[h.kimlik] ? { ...h, ad: AD_EN[h.kimlik] } : h));
export const hedefFoto = () => json('data/hedef_foto.json').catch(() => ({}));
export const analoglar = () => json('data/analog.json');
export const fotolar = () => json('data/analog_foto.json').catch(() => ({}));
export const liste = id => json(`data/liste/liste_${encodeURIComponent(id)}.json`);

// ayar.json yaprakları { deger: … } biçiminde; değeri çıkar
export const deger = x => (x && typeof x === 'object' && 'deger' in x) ? x.deger : x;

// ---------- Izgara: kod\izgara.py Halka.tikla ile birebir ----------
// halka i = ⌊(φ + π/2)/Δφ⌋, Δφ = π/M;  sıra j = ⌊λ·m_i/2π⌋ (λ: 0–360°);  kimlik = Σ_{k<i} m_k + j
export function hucreBul(g, lat, lon) {
  if (!g._ofset) { g._ofset = [0]; for (const m of g.m) g._ofset.push(g._ofset[g._ofset.length - 1] + m); }
  const phi = lat * Math.PI / 180;
  const lam = ((((lon % 360) + 360) % 360)) * Math.PI / 180;
  const dphi = Math.PI / g.M;
  let i = Math.min(Math.floor((phi + Math.PI / 2) / dphi), g.M - 1);
  i = Math.max(i, 0);
  const m = g.m[i];
  const j = Math.min(Math.floor(lam * m / (2 * Math.PI)), m - 1);
  return { halka: i, sira: j, kimlik: g._ofset[i] + j };
}
// meta.json'daki 10 test noktasıyla kendini sınar (sonuç konsolda)
export async function izgaraTesti() {
  const M = await meta();
  let hata = 0;
  for (const ad of ['moon', 'mars']) for (const t of M.izgara[ad].test) {
    const h = hucreBul(M.izgara[ad], t.enlem, t.boylam);
    if (h.kimlik !== t.kimlik || h.halka !== t.halka || h.sira !== t.sira) { hata++; console.error('hucreBul tutmuyor', ad, t, h); }
  }
  console.log(hata ? `hucreBul: ${hata} test FAIL` : 'hucreBul: 20/20 test PASS');
  return hata === 0;
}

// ---------- Harita (Katman B) halka dosyası ----------
// Bellekte en fazla HALKA_SINIR halka tutulur; en eski kullanılan atılır. Başarısız istek saklanmaz.
const halkaOnb = new Map(), HALKA_SINIR = 40;
function halka(cisim, i, m) {
  const k = cisim + i;
  if (halkaOnb.has(k)) { const p = halkaOnb.get(k); halkaOnb.delete(k); halkaOnb.set(k, p); return p; }
  while (halkaOnb.size >= HALKA_SINIR) halkaOnb.delete(halkaOnb.keys().next().value);
  const p = fetch(`data/grid/${cisim}/${i}.bin`).then(r => {
    if (!r.ok) throw new Error('grid ' + cisim + ' ' + i); return r.arrayBuffer();
  }).then(buf => {
    const n = m * 15; let o = 0;
    const e = new Uint32Array(buf.slice(0, n * 4)); o = n * 4;
    const P = new Uint8Array(buf, o, n); o += n;
    const s = new Uint8Array(buf, o, n * 8); o += n * 8;
    const ek = new Uint8Array(buf, o, n * 8); o += n * 8;
    const d = new Uint8Array(buf, o, m * 5); o += m * 5;
    if (o !== buf.byteLength) throw new Error('halka dosyası bayt sayısı tutmuyor');
    return { e, P, s, ek, d };
  }).catch(err => { if (halkaOnb.get(k) === p) halkaOnb.delete(k); throw err; });
  halkaOnb.set(k, p);
  return p;
}

let earthKimlik = null;
export async function earthSatir(i) {
  const E = await earth();
  return {
    satir: i, kimlik: E.kimlik[i], enlem: E.enlem[i], boylam: E.boylam[i], analog_id: E.analog_id[i], analog_km: E.analog_km[i],
    pv: E.pv[i], kar_buz: E.kar_buz[i], egim_orani: E.egim_orani[i], permafrost: E.permafrost[i], kuraklik: E.kuraklik[i]
  };
}
export async function earthKimligiyle(kimlik) {
  const E = await earth();
  if (!earthKimlik) { earthKimlik = new Map(); E.kimlik.forEach((k, i) => earthKimlik.set(k, i)); }
  const i = earthKimlik.get(kimlik);
  return i == null ? null : earthSatir(i);
}

// Tıklanan nokta → 5 görevin ilk 3'ü. govde: 'ay' | 'mars'
export async function sonuc(govde, lat, lon) {
  const M = await meta();
  const cisim = govde === 'ay' ? 'moon' : 'mars';
  if (!M.katman_B[govde] || !M.katman_B[govde].tamam) return { hazir: false };
  const g = M.izgara[cisim];
  const h = hucreBul(g, lat, lon);
  const d = await halka(cisim, h.halka, g.m[h.halka]);
  const out = { hazir: true, ...h, gorevler: {} };
  for (let gi = 0; gi < 5; gi++) {
    const durum = d.d[h.sira * 5 + gi];
    const es = [];
    for (let q = 0; q < 3; q++) {
      const b = (h.sira * 5 + gi) * 3 + q;
      if (d.e[b] === 0xFFFFFFFF) continue;
      const s = [], eksik = [];
      for (let k = 0; k < 8; k++) { const v = d.s[b * 8 + k]; s.push(v === 255 ? null : v / M.olcek); eksik.push(d.ek[b * 8 + k]); }
      es.push({ earth: await earthSatir(d.e[b]), P: d.P[b] === 255 ? null : d.P[b] / M.olcek, s, eksik });
    }
    out.gorevler[GOREV_SIRA[gi]] = { durum: durum === 1 ? 'not applicable' : 'computed', eslesme: es };
  }
  return out;
}

// ---------- Yardımcılar ----------
// Görev ağırlıkları: belge 7.3 formülü, değerler meta.ayar.agirlik'ten (ana pay / ana kategoriler)
export async function agirliklar(gorev) {
  const M = await meta();
  if (gorev === 'genel') return Array(8).fill(1 / 8);
  const pay = deger(M.ayar.agirlik.ana_pay), ana = deger(M.ayar.agirlik.ana_kategoriler)[gorev];
  return Array.from({ length: 8 }, (_, k) => ana.includes(k + 1) ? pay / ana.length : (1 - pay) / (8 - ana.length));
}
// Known analog / Near / New candidate (eşikler meta.ayar.analog_uzaklik_km; puana girmez)
export async function analogEtiketi(km) {
  const M = await meta(); const T = await metin();
  const a = deger(M.ayar.analog_uzaklik_km);
  if (km == null || !a) return null;
  const e = T.analog.etiket;
  if (km < a.bilinen_alti) return { tur: 'known', ad: e.known.ad, aciklama: e.known.aciklama };
  if (km <= a.yakin_ust) return { tur: 'near', ad: e.near.ad, aciklama: e.near.aciklama };
  return null;   // 100 km'den uzak: etiket gösterilmez
}
export const puanYuzde = P => P == null ? '—' : Math.round(100 * P) + '%';
export const yuzde = (x, d = 0) => x == null ? '—' : (100 * x).toFixed(d) + '%';
export const enlemYazi = (lat, d = 2) => `${Math.abs(lat).toFixed(d)}°${lat >= 0 ? 'N' : 'S'}`;
export const boylamYazi = (lon, d = 2) => `${Math.abs(lon).toFixed(d)}°${lon >= 0 ? 'E' : 'W'}`;
export const koordYazi = (lat, lon, d = 2) => `${enlemYazi(lat, d)}, ${boylamYazi(lon, d)}`;
// Bilinen analog sahanın adı (analog.json'dan); yoksa kimlikten okunur biçim
const SAHA_AD = {};
analoglar().then(A => A.forEach(x => { if (x.ad) SAHA_AD[x.id] = x.ad; })).catch(() => {});
export const saha = id => SAHA_AD[id] || (id || '').replace(/^[a-z]-/, '').replace(/-/g, ' ');

// Hangi kategoride en yakın / en uzak (yalnız verisi olanlar). İki liste hiç çakışmaz:
// verili kategori 2n'den azsa üst yarısı "güçlü", alt yarısı "zayıf" olur (tek kategori varsa yalnız güçlü).
export function guclu_zayif(s, n = 3) {
  const v = s.map((x, k) => ({ k, x })).filter(o => o.x != null).sort((a, b) => b.x - a.x);
  const ng = Math.min(n, Math.ceil(v.length / 2)), nz = Math.min(n, v.length - ng);
  return { guclu: v.slice(0, ng), zayif: nz ? v.slice(-nz).reverse() : [] };
}
// Kaç kategoride karşılaştırma yapılabildi; yarısından azsa sonuçla birlikte uyarı gösterilir
export const kapsam = s => s.filter(x => x != null).length;
export const kapsamUyarisi = s => {
  const n = kapsam(s);
  return n < 4 ? `Only ${n} of 8 categories could be compared here, so this score rests on little data. Treat it as a rough guide.` : '';
};
// "How to read" cümlesi (en güçlü kategori üzerinden); veri yoksa boş
export function okunusCumlesi(gz, T) {
  const o = gz.guclu[0]; if (!o) return '';
  const X = Math.round(100 * o.x), ad = KAT_AD[o.k];
  return `${ad} ${X}% means ${T.okunus.s.replace('{X}', X).replace(/^./, c => c.toLowerCase()).replace(/\.$/, '')} (${ad}).`;
}
// Eksik kategori notları (metin.json → eksik_taraf). kod: 1 hedef, 2 Dünya, 3 iki taraf; ya da 'hedef'/'dunya'/'iki_taraf'
export async function eksikNotlari(eksik) {
  const T = await metin();
  const ad = { 1: 'hedef', 2: 'dunya', 3: 'iki_taraf' };
  const notlar = [];
  eksik.forEach((e, k) => {
    const key = typeof e === 'number' ? ad[e] : e;
    if (key) notlar.push(`${KAT_AD[k]}: ${T.eksik_taraf[key]}`);
  });
  return notlar;
}

// ---------- Radar (8-gen) ----------
// sim: 8 değer (null = veri yok, eksen gri-noktalı; çokgen o ekseni atlar). mis = 1 − sim (sarı kesikli)
export function radar(svg, sim, { mis = true, boyut = 'normal' } = {}) {
  const cx = 160, cy = 160, R = 110;
  svg.setAttribute('viewBox', '-55 0 430 320');
  const aci = i => -Math.PI / 2 + i * 2 * Math.PI / 8;
  const P = (i, v) => `${cx + R * v * Math.cos(aci(i))},${cy + R * v * Math.sin(aci(i))}`;
  let s = '';
  for (let k = 1; k <= 4; k++) s += `<polygon points="${KAT_AD.map((_, i) => P(i, k / 4)).join(' ')}" fill="none" stroke="#243047" stroke-dasharray="3 4"/>`;
  KAT_AD.forEach((ad, i) => {
    const yok = sim && sim[i] == null;
    s += `<line x1="${cx}" y1="${cy}" x2="${cx + R * Math.cos(aci(i))}" y2="${cy + R * Math.sin(aci(i))}" stroke="${yok ? '#55607a' : '#243047'}" ${yok ? 'stroke-dasharray="2 4"' : ''}/>`;
    const lx = cx + (R + 32) * Math.cos(aci(i)), ly = cy + (R + 32) * Math.sin(aci(i)) + 4;
    s += `<text x="${lx}" y="${ly}" text-anchor="middle" font-size="12.5" font-family="Space Grotesk, sans-serif" fill="${yok ? '#55607a' : '#9aa7bb'}">${ad}${yok ? ' · no data' : ''}</text>`;
  });
  if (sim) {
    // Şekil yalnız komşu İKİ ekseni de verili olan dilimlerde çizilir; verisi olmayan eksenin iki yanı boş kalır
    // (eskiden eksik eksen atlanıp komşular birleştiriliyordu: ölçülmemiş kategoride de benzerlik varmış gibi görünüyordu).
    const dilim = (i, j) => sim[i] != null && sim[j] != null;
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8; if (!dilim(i, j)) continue;
      s += `<polygon points="${cx},${cy} ${P(i, sim[i])} ${P(j, sim[j])}" fill="#5cc8ff" fill-opacity="0.22" stroke="none"/>`;
      if (mis) s += `<line x1="${P(i, 1 - sim[i]).split(',')[0]}" y1="${P(i, 1 - sim[i]).split(',')[1]}" x2="${P(j, 1 - sim[j]).split(',')[0]}" y2="${P(j, 1 - sim[j]).split(',')[1]}" stroke="#f2c94c" stroke-width="2" stroke-dasharray="6 5"/>`;
      s += `<line x1="${P(i, sim[i]).split(',')[0]}" y1="${P(i, sim[i]).split(',')[1]}" x2="${P(j, sim[j]).split(',')[0]}" y2="${P(j, sim[j]).split(',')[1]}" stroke="#5cc8ff" stroke-width="2"/>`;
    }
    sim.forEach((v, i) => {
      if (v == null) return;
      if (mis) s += `<circle cx="${cx + R * (1 - v) * Math.cos(aci(i))}" cy="${cy + R * (1 - v) * Math.sin(aci(i))}" r="2" fill="#f2c94c"/>`;
      s += `<circle cx="${cx + R * v * Math.cos(aci(i))}" cy="${cy + R * v * Math.sin(aci(i))}" r="3" fill="#5cc8ff"/>`;
    });
  }
  // Ekran okuyucu için metin karşılığı
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', sim
    ? 'Similarity by category: ' + KAT_AD.map((ad, i) => `${ad} ${sim[i] == null ? 'no data' : Math.round(100 * sim[i]) + '%'}`).join(', ')
    : 'No similarity profile');
  svg.innerHTML = s;
}

// ---------- Yer adı (ülke, şehir) ----------
// OpenStreetMap Nominatim ters kodlama. Kullanım kuralı: en fazla saniyede 1 istek → istekler sıraya girer,
// sonuç tarayıcıda saklanır (aynı nokta ikinci kez sorulmaz). Bulunamazsa (okyanus, buz) boş döner.
const YER = new Map(); let yerSira = Promise.resolve();
export function yerAdi(lat, lon) {
  const k = `${lat.toFixed(2)},${lon.toFixed(2)}`;
  if (YER.has(k)) return YER.get(k);
  let s = null; try { s = localStorage.getItem('yer2:' + k); } catch (e) {}
  if (s !== null) { const p = Promise.resolve(s); YER.set(k, p); return p; }
  // Her istek en fazla 8 sn bekler (takılan bir istek arkadakileri bekletmesin).
  // Servis hata verirse sonuç SAKLANMAZ: bir dahaki sefere yeniden sorulur. Yalnız gerçek cevap (boş olsa da) saklanır.
  const iste = () => {
    const ac = new AbortController(), z = setTimeout(() => ac.abort(), 8000);
    return fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=8&accept-language=en`, { signal: ac.signal })
      .then(x => x.ok ? x.json() : null).catch(() => null).finally(() => clearTimeout(z));
  };
  const p = yerSira = yerSira.then(() => new Promise(t => setTimeout(t, 1100))).then(iste)
    .then(j => {
      if (!j) { YER.delete(k); return ''; }
      const a = j.address || {};
      const yer = a.city || a.town || a.village || '';
      const bolge = a.state || a.region || a.province || a.state_district || a.county || '';
      const sonuc = [yer, bolge, a.country || ''].filter(Boolean).filter((v, i, d) => d.indexOf(v) === i).join(', ');
      try { localStorage.setItem('yer2:' + k, sonuc); } catch (e) {}
      return sonuc;
    });
  YER.set(k, p);
  return p;
}
// Bir öğeye "Near <yer>, <ülke>" yazar; bulunamazsa öğe boş kalır
export function yerYaz(el, lat, lon) {
  if (!el) return;
  yerAdi(lat, lon).then(s => { if (s) el.innerHTML = `Near ${s} <a class="osm" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" title="Place names: OpenStreetMap (Nominatim)">© OSM</a>`; });
}

// ---------- Uydu haritası (Leaflet, sayfada global L) ----------
export const KAROLAR = {
  url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
  etiket: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',
  arazi: 'https://server.arcgisonline.com/ArcGIS/rest/services/Elevation/World_Hillshade_Dark/MapServer/tile/{z}/{y}/{x}',
  atif: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community'
};
// Bir öğenin içindeki (ya da kendisindeki) Leaflet haritalarını ve gözlemcilerini kaldırır.
// Öğenin içeriği yeniden yazılmadan önce çağrılır; yoksa eski haritalar bellekte kalır.
export function haritaKaldir(kok) {
  if (!kok) return;
  const els = [...(kok.classList && kok.classList.contains('harita') ? [kok] : []), ...kok.querySelectorAll('.harita')];
  els.forEach(el => {
    if (el._io) { el._io.disconnect(); el._io = null; }
    if (el._harita) { el._harita.remove(); el._harita = null; }
  });
}
export function uyduHaritasi(el, lat, lon, { zoom = 10, kare = true, noktalar = null } = {}) {
  if (!window.L) { el.innerHTML = '<p class="soluk">Map library could not be loaded.</p>'; return null; }
  haritaKaldir(el);
  // Web haritası (Mercator) 85°'nin ötesini gösteremez; Antarktika'nın iç kısmındaki pencereler yanlış yerde çizilmesin
  if (!noktalar && Math.abs(lat) > 85) {
    el.innerHTML = `<div style="height:100%;display:grid;place-items:center;padding:20px;text-align:center"><p class="soluk">This site lies at ${enlemYazi(lat)}, ${lat < 0 ? 'deep in Antarctica' : 'in the high Arctic'}, beyond the 85° limit of the web map, so it cannot be shown here.</p></div>`;
    return null;
  }
  const sinir = L.latLngBounds([[-85, -180], [85, 180]]);
  const tek = !noktalar;
  // Bütün haritalarda aynı hareket: 4 seviye uzaktan başlar, görünür olunca 2,2 sn'de yaklaşır.
  const bas = tek ? Math.max(3, zoom - 2) : 2;
  const enAz = tek ? Math.max(2, zoom - 6) : 2, enCok = tek ? Math.min(17, zoom + 4) : 12;   // tekerlekle bu aralıkta
  const h = L.map(el, { zoomControl: true, attributionControl: true, minZoom: enAz, maxZoom: enCok,
    maxBounds: sinir, maxBoundsViscosity: 1.0, worldCopyJump: false, scrollWheelZoom: false, wheelPxPerZoomLevel: 120,
    zoomSnap: 0.25, fadeAnimation: false }).setView([lat, lon], bas);
  const ortak = { maxZoom: 17, maxNativeZoom: 17, noWrap: true, bounds: sinir, keepBuffer: 4 };
  const uydu = L.layerGroup([L.tileLayer(KAROLAR.url, { ...ortak, attribution: KAROLAR.atif }),
                             L.tileLayer(KAROLAR.etiket, { ...ortak, opacity: 0.9 })]).addTo(h);
  const arazi = L.layerGroup([L.tileLayer(KAROLAR.arazi, { ...ortak, maxNativeZoom: 16, attribution: 'Hillshade &copy; Esri' }), L.tileLayer(KAROLAR.etiket, { ...ortak, opacity: 0.9 })]);
  L.control.layers({ 'Satellite': uydu, 'Terrain': arazi }, null, { position: 'topright' }).addTo(h);
  h.zoomControl.setPosition('bottomright');
  // Fare tekerleği sayfayı kaydırır; harita ancak üstüne tıklanınca tekerlekle yakınlaşır, fare çıkınca bırakır
  h.on('click focus', () => h.scrollWheelZoom.enable());
  h.on('mouseout blur', () => h.scrollWheelZoom.disable());
  // Karo sunucusu cevap vermezse haritanın üstünde kısa bir not
  let karoHata = 0;
  h.on('tileerror', () => {
    if (++karoHata !== 6) return;
    const n = L.control({ position: 'topleft' });
    n.onAdd = () => { const d = L.DomUtil.create('div', 'harita-lejant'); d.textContent = 'Satellite tiles are not loading right now. The location and window are still correct.'; return d; };
    n.addTo(h);
  });
  if (tek && kare) {
    const lejant = L.control({ position: 'bottomleft' });
    lejant.onAdd = () => { const d = L.DomUtil.create('div', 'harita-lejant'); d.innerHTML = '<i></i>20 × 20 km comparison window'; return d; };
    lejant.addTo(h);
  }
  let hareket;
  if (tek) {
    if (kare) {   // 20 km × 20 km pencere: ±10 km (enlem 1° ≈ 111,32 km)
      const dl = 10 / 111.32, dL = 10 / (111.32 * Math.max(0.05, Math.cos(lat * Math.PI / 180)));
      const kare_ = L.rectangle([[lat - dl, lon - dL], [lat + dl, lon + dL]], { color: '#ffffff', weight: 1.5, fill: false, opacity: 0 }).addTo(h);
      h.once('moveend', () => kare_.setStyle({ opacity: 0.9 }));
    }
    L.marker([lat, lon], { icon: L.divIcon({ className: 'nokta-isaret', iconSize: [14, 14] }), interactive: false }).addTo(h);
    hareket = () => h.flyTo([lat, lon], zoom, { duration: 1.8, easeLinearity: 0.25 });
  } else {
    const grup = [];
    noktalar.forEach(n => {
      const m = L.marker([n.lat, n.lon], { icon: L.divIcon({ className: 'nokta-isaret', iconSize: [12, 12] }) }).addTo(h);
      if (n.etiket) m.bindTooltip(n.etiket);
      if (n.tikla) m.on('click', n.tikla);
      grup.push([n.lat, n.lon]);
    });
    // Çok noktalı harita kendi kendine hareket etmez: hemen sığdırılır
    if (grup.length > 1) h.fitBounds(grup, { padding: [40, 40], maxZoom: 5, animate: false });
    else if (grup.length) h.setView(grup[0], 8, { animate: false });
    hareket = null;
  }
  // Harita ekrana girince bir kez başlar; kaydırırken yarıda başlamış animasyon görünmez
  const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); setTimeout(() => { h.invalidateSize(); hareket && hareket(); }, 250); } }, { threshold: 0.35 });
  io.observe(el);
  el._io = io;
  el._harita = h;
  setTimeout(() => h.invalidateSize(), 200);
  return h;
}
