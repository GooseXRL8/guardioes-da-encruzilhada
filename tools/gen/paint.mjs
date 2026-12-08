// Pintor do atlas (plano §5, trilha D): a cor de cada texel. Funções puras e determinísticas (sem Math.random nem Date), para
// o GLB sair igual a cada geração. Cor = [r, g, b] em sRGB 0..1; coordenadas e distâncias em metros.
//   Pano:  R('Capa', fabric(0x16131d, { motif: (c, x, y) => mix(c, hex(0x3a3448), 0.5 * damask(x, y)) }))
//   Metal: R('Ouro', (p, n, uv) => gold(uv, n), { lit: false })   ou   R('Ouro', (p, n, uv) => gold(uv), { swatch: 32 })
//   Rosto: body(c, { face: { paint: face({ female: true, lip: { color: 0xb0182a } }) } })
// "Preto" pintado é INK (azul-violeta bem escuro): preto puro vira buraco sob ACES com exposição 1,6.
// node tools/gen/paint.mjs --demo → tools/out/swatches.png (amostras na densidade do jogo; embaixo de cada uma, os mipmaps
// 1, 2 e 3, que é o que o jogo mostra de longe) e o tempo de cada pintura em 512² texels.
import assert from 'node:assert';
import { writeFileSync, mkdirSync } from 'node:fs';
import { V, encodePNG } from './three.mjs';
import { hex } from './atlas.mjs';

export { hex };

const TAU = 2 * Math.PI;
const C = (x) => (typeof x === 'number' ? hex(x) : x); // aceita 0xRRGGBB ou [r, g, b]
const g1 = (x, s) => Math.exp(-0.5 * (x / s) ** 2);
const fract = (x) => x - Math.floor(x);
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const rot = (x, y, a) => { const c = Math.cos(a), s = Math.sin(a); return [x * c - y * s, x * s + y * c]; };
/** Folha/lente pontuda de meia-largura a (em x) e meia-altura b (em y): distância com sinal (< 0 dentro). */
function lens(x, y, a, b) {
  const R = (a + (b * b) / a) / 2, c = R - a;
  return Math.max(Math.hypot(x - c, y), Math.hypot(x + c, y)) - R;
}

// ---------- Base ----------

/** "Preto" pintado: azul-violeta bem escuro (nunca 0). */
export const INK = hex(0x1b1626);

/** Mistura linear de cores a → b, t em 0..1. */
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** smoothstep: 0 em x ≤ a, 1 em x ≥ b (a ≠ b). */
export function sm(x, a, b) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

/** Hash de inteiros → 0..1 (frações são truncadas). */
export function hash(x, y, z = 0) {
  let h = (Math.imul(x | 0, 0x27d4eb2d) + Math.imul(y | 0, 0x165667b1) + Math.imul(z | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Ruído de valor 3D, 0..1, células de 1 unidade. */
export function noise(x, y, z = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  let u = x - xi, v = y - yi, w = z - zi;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const a = hash(xi, yi, zi), b = hash(xi + 1, yi, zi), c = hash(xi, yi + 1, zi), d = hash(xi + 1, yi + 1, zi);
  const e = hash(xi, yi, zi + 1), f = hash(xi + 1, yi, zi + 1), g = hash(xi, yi + 1, zi + 1), h = hash(xi + 1, yi + 1, zi + 1);
  const k0 = a + (b - a) * u, k1 = c + (d - c) * u, k2 = e + (f - e) * u, k3 = g + (h - g) * u;
  const m0 = k0 + (k1 - k0) * v, m1 = k2 + (k3 - k2) * v;
  return m0 + (m1 - m0) * w;
}

/** Soma de oitavas de noise no ponto p ({x, y, z}, m), frequência f (ciclos/m), 0..1. */
export function fbm(p, f, oct = 3) {
  let s = 0, a = 1, n = 0;
  for (let i = 0; i < oct; i++, f *= 2.03, a *= 0.5) { s += a * noise(p.x * f + i * 17.1, p.y * f, p.z * f); n += a; }
  return s / n;
}

/** Trama: multiplicador ≈ 0,9..1,1 com fios de urdume e de trama (ruído esticado). x, y em m (uv0·Lu, uv0·Lv), per = fio.
 *  Ruído e não seno: a 150–250 texels/m um fio periódico viraria moiré. */
export const weave = (x, y, per = 0.006) =>
  1 + 0.15 * (noise(x / per, y / (6 * per), 0.5) - 0.5) + 0.15 * (noise(x / (6 * per) + 31.7, y / per, 0.5) - 0.5);

/** Máscara de um campo de distância: 1 dentro (dist < 0), 0 fora, borda suave de ±soft m (≈ meio texel; soft > 0). */
export const stamp = (dist, soft = 0.0015) => 1 - sm(dist, -soft, soft);

const lum = (c) => (c[0] + c[1] + c[2]) / 3 || 1;
const tint = (c, T, k) => { const l = lum(T); return [c[0] * (1 + k * (T[0] / l - 1)), c[1] * (1 + k * (T[1] / l - 1)), c[2] * (1 + k * (T[2] / l - 1))]; };

/** Tecido para R(): base × trama × manchas largas de pincel; luz fria da lua no topo das dobras (matiz + brilho que aparece
 *  mais no escuro) e rebote quente embaixo (sombra colorida, não só escura). motif(c, x, y, p, n, uv, isl) → cor troca a
 *  base antes da trama (x, y = metros na peça). Não serve para swatch (lá p e n são null). */
export function fabric(base, { hi = 0x9aaee0, lo = 0xb0602a, motif = null, per = 0.006 } = {}) {
  const B = C(base), H = C(hi), L = C(lo);
  return (p, n, uv, isl) => {
    const x = uv[0] * isl.Lu, y = uv[1] * isl.Lv;
    let c = mul(motif ? motif(B, x, y, p, n, uv, isl) : B, weave(x, y, per) * (0.92 + 0.16 * fbm(p, 6)));
    const up = Math.max(0, n.y), dn = Math.max(0, -n.y);
    c = tint(c, H, 0.35 * up);
    c = [c[0] + H[0] * 0.05 * up, c[1] + H[1] * 0.05 * up, c[2] + H[2] * 0.05 * up];
    return tint(c, L, 0.22 * dn);
  };
}

// ---------- Motivos ----------

/** Ouro chapado (filetes de stripes, cor única de vine). */
export const GOLD = hex(0xd8aa45);
const GOLD_D = hex(0x7a5418), GOLD_L = hex(0xffe08a);

/** Pesponto (máscara 0..1): pontos tracejados sobre a linha d = 0 (d em m, perpendicular), s = m ao longo dela. */
export const stitch = (d, s, per = 0.007) =>
  stamp(Math.abs(d) - 0.0011, 0.0006) * stamp(Math.abs(fract(s / per) - 0.5) * per - per * 0.3, 0.0006);

/** Renda (máscara 0..1: 1 fio, ~0,35 tule, 0 furo ou fora) ao longo de uma borda: s = m ao longo dela, d = m da borda para
 *  dentro do pano, faixa de per m. Festões com picôs na borda (d ≈ 0), flor com duas folhas em cada festão sobre tule e
 *  cós com ilhoses no alto. Tule liso, sem malha: a 150–250 texels/m a malha viraria borrão escuro.
 *  Uso: mix(c, INK, 0.9 * lace(s, d)). Barra: d = altura acima da barra; decote: d = distância abaixo da borda
 *  (os festões apontam para cima). */
export function lace(s, d, per = 0.06) {
  const W = per;
  if (d < -0.006 || d > W + 0.004) return 0;
  const u = s - (Math.floor(s / per) + 0.5) * per, R = 0.55 * per, rr = Math.hypot(u, d - R);
  const pa = Math.round(Math.atan2(d - R, u) / (Math.PI / 7)) * (Math.PI / 7); // picô mais perto, a cada 26°
  const picot = d < R ? stamp(Math.hypot(u - (R + 0.0032) * Math.cos(pa), d - R - (R + 0.0032) * Math.sin(pa)) - 0.0019, 0.0008) : 0;
  const body = Math.max(stamp(rr - R, 0.0012), sm(d, R - 0.001, R + 0.001)) * stamp(d - W, 0.0012);
  if (body <= 0 && picot <= 0) return 0;
  const fy = d - 0.4 * per, fr = Math.hypot(u, fy), fa = Math.atan2(fy, u);
  const flower = stamp(fr - 0.27 * per * (0.6 + 0.4 * Math.abs(Math.cos(2.5 * fa))), 0.0012) * (1 - stamp(fr - 0.05 * per, 0.0008));
  const [lu, lv] = rot(Math.abs(u) - 0.33 * per, d - 0.68 * per, 0.9);
  const leaf = stamp(lens(lu, lv, 0.07 * per, 0.15 * per), 0.001);
  const eyelet = stamp(Math.hypot(u - (Math.round(u / (per / 3) + 0.5) - 0.5) * (per / 3), d - W + 0.013) - 0.0026, 0.0008);
  const cord = Math.max(stamp(Math.abs(rr - R) - 0.002, 0.001) * (d < R ? 1 : 0), stamp(W - 0.0065 - d, 0.001));
  return Math.max(picot, body * Math.max(cord, flower, leaf, 0.35 * (1 - eyelet)));
}

/** Fio de ouro em dois tons: claro no alto de cada traço (relevo), manchado como bordado. up = 0..1 dentro do traço. */
const thread = (s, d, up = 0.5) => mix(GOLD_D, GOLD_L, Math.min(1, 0.15 + 0.5 * up + 0.4 * noise((s + d) / 0.003, (s - d) / 0.012, 2.5)));

/** Bordado de ouro numa barra: faixa de h m a partir da barra (s = m ao longo, d = m acima dela): galão na barra, filete no
 *  alto, haste senoidal, uma folha em cada cruzamento (lados alternados) e três bagas em cada curva. gold = cor única. */
export function vine(c, s, d, { h = 0.09, gold = null } = {}) {
  if (d < -0.002 || d > h + 0.002) return c;
  const mid = h / 2, A = 0.2 * h, P = 0.14;
  const ph = (TAU * s) / P, y0 = mid + A * Math.sin(ph), slope = ((A * TAU) / P) * Math.cos(ph);
  const ds = (d - y0) / Math.sqrt(1 + slope * slope);
  let m = 0, up = 0.5; // máscara do traço mais forte e a altura dentro dele (para o relevo)
  const take = (mk, u) => { if (mk > m) { m = mk; up = u; } };
  take(stamp(Math.abs(ds) - 0.0024, 0.0009), 0.5 + ds / 0.005); // haste
  take(stamp(d - 0.009, 0.0009), d / 0.009); // galão na barra
  take(stamp(Math.abs(h - 0.003 - d) - 0.002, 0.0009), 0.5 + (d - h + 0.003) / 0.004); // filete no alto
  // folha: nasce onde a haste cruza o meio e sobe (ou desce) quase na vertical, longe da haste (que ali corre a 39°)
  const k = Math.round(s / (P / 2)), phi = (k & 1 ? -1 : 1) * 1.45;
  const [lu, lv] = rot(s - (k * P) / 2 - 0.015 * Math.cos(phi), d - mid - 0.015 * Math.sin(phi), -phi);
  take(stamp(lens(lv, lu, 0.0065, 0.015), 0.0009), 0.5 + lv / 0.013);
  const q = (Math.floor(s / (P / 2)) + 0.5) * (P / 2), sg = Math.sign(Math.sin((TAU * q) / P)), yc = mid - sg * 0.5 * A; // bagas no vão da curva
  for (const [bs, bd] of [[0, 0], [-0.009, -sg * 0.007], [0.009, -sg * 0.007]]) take(stamp(Math.hypot(s - q - bs, d - yc - bd) - 0.003, 0.0008), 0.5 + (d - yc - bd) / 0.006);
  return mix(c, gold ? C(gold) : thread(s, d, up), 0.95 * m);
}

/** Damasco tom sobre tom (máscara 0..1): tulipa (botão entre duas sépalas, haste e folhas na base) dentro de uma ogiva
 *  pontuda; células per × 1,5·per, colunas alternadas meia célula abaixo, rosácea onde as ogivas se tocam. y cresce para
 *  baixo (o v das capas). Folha recortada em leque foi evitada de propósito: lembra outra planta.
 *  Uso: mix(c, tomMaisClaro, 0.5 * damask(x, y)). */
export function damask(x, y, per = 0.16) {
  const h = 1.5 * per, i = Math.floor(x / per), v0 = y / h + 0.5 * (i & 1), j = Math.floor(v0);
  const u = Math.abs(x / per - i - 0.5) * 2, v = (0.5 - (v0 - j)) * 3; // meias-células isotrópicas: u 0..1 (espelhado), v −1,5..1,5 (para cima)
  const leaf = (cu, cv, a, wd, hh) => { const [pu, pv] = rot(u - cu, v - cv, a); return lens(pu, pv, wd, hh); };
  let d = Math.abs(lens(u, v, 0.92, 1.5)) - 0.03; // ogiva
  d = Math.min(d, Math.max(lens(u, v - 0.2, 0.21, 0.4), -(Math.abs(u) - 0.025))); // botão, partido ao meio
  d = Math.min(d, leaf(0.27, 0.0, 0.45, 0.1, 0.3), lens(u, v + 0.55, 0.035, 0.3)); // sépalas (abrem para fora) e haste
  d = Math.min(d, leaf(0.24, -0.62, 1.1, 0.075, 0.23), Math.hypot(u, v - 0.78) - 0.06); // folhas da base e remate
  const ra = Math.atan2(Math.abs(v) - 1.5, u);
  d = Math.min(d, Math.hypot(u, Math.abs(v) - 1.5) - 0.22 * (0.4 + 0.6 * Math.abs(Math.cos(2 * ra)))); // rosácea nas pontas
  return stamp((d * per) / 2, 0.0015);
}

/** Listras de w m ao longo de t (m; ex.: distância abaixo da cintura), cores em ciclo, borda suave. sep = filete (ouro) de
 *  sepW m entre faixas; trim = cor do zigue-zague (faixas ímpares) e dos pontinhos (pares) a 2,2 cm do fim de cada faixa,
 *  correndo ao longo de s (m). */
export function stripes(t, s, cols, { w = 0.15, sep = null, sepW = 0.006, trim = null } = {}) {
  const i = Math.floor(t / w), f = t - i * w, K = cols.length, at = (k) => C(cols[((k % K) + K) % K]);
  let c = f < w / 2 ? mix(at(i - 1), at(i), sm(f, -0.001, 0.001)) : mix(at(i), at(i + 1), sm(f, w - 0.001, w + 0.001));
  if (trim) { // zigue-zague de 3 cm de passo / pontinhos de 4,5 mm
    const T = C(trim), y = w - 0.024 - f;
    if (i & 1) c = mix(c, T, stamp(Math.abs(y - 0.008 * (Math.abs(fract(s / 0.03) * 2 - 1) * 2 - 1)) / 1.43 - 0.0022, 0.0009));
    else c = mix(c, T, stamp(Math.hypot((fract(s / 0.03) - 0.5) * 0.03, y) - 0.0045, 0.0009));
  }
  return sep ? mix(c, C(sep), stamp(Math.min(f, w - f) - sepW / 2, 0.0008)) : c;
}

/** Bolinhas (máscara 0..1) em grade de cell m, linhas alternadas meia célula, raio r. */
export function dots(x, y, cell = 0.03, r = 0.006) {
  const j = Math.floor(y / cell), fx = x / cell + 0.5 * (j & 1);
  return stamp(Math.hypot((fract(fx) - 0.5) * cell, (y / cell - j - 0.5) * cell) - r, Math.min(0.0012, r / 3));
}

/** Uma moeda de ouro de raio r centrada em (dx, dy) = 0 (m, ou uv − 0,5 num swatch), dy para cima: aro, campo, anel em
 *  relevo, botão no meio e brilho no alto à esquerda. Sem símbolos. */
export function coin(c, dx, dy, r) {
  const q = Math.hypot(dx, dy) / r;
  if (q > 1.12) return c;
  const lit = Math.min(1, Math.max(0, 0.5 + (0.5 * (dy - dx)) / (r * 1.42)));
  let g = mix(GOLD_D, GOLD, 0.45 + 0.35 * lit);
  g = mix(g, mix(GOLD_D, GOLD_L, lit), sm(q, 0.78, 0.86)); // aro chanfrado
  g = mix(g, mix(GOLD_D, GOLD_L, 1 - lit), stamp(Math.abs(q - 0.6) - 0.05, 0.04)); // anel (sombra invertida = relevo)
  g = mix(g, mix(GOLD, GOLD_L, lit), stamp(q - 0.24, 0.05)); // botão
  g = mix(g, [1, 0.97, 0.86], 0.85 * stamp(Math.hypot(dx / r + 0.38, dy / r - 0.38) - 0.13, 0.07)); // brilho
  return mix(mix(c, INK, 0.7 * stamp(Math.abs(q - 1.04) - 0.05, 0.04)), g, stamp(q - 1, 0.04));
}

/** Moedas em grade (como dots), pintadas por coin(); y cresce para baixo. */
export function coins(c, x, y, cell = 0.05, r = 0.017) {
  const j = Math.floor(y / cell), fx = x / cell + 0.5 * (j & 1);
  return coin(c, (fract(fx) - 0.5) * cell, -(y / cell - j - 0.5) * cell, r);
}

/** Rosas espalhadas (célula de per m com sorteio fixo de posição e giro): miolo em espiral de pétalas, contorno ondulado e
 *  duas folhas. r = raio da rosa (m). Para renda de rosas tom sobre tom, passe rose/leaf perto da cor do pano. */
export function rosePattern(c, x, y, { per = 0.15, r = 0.032, rose = 0xa3162a, leaf = 0x2f5e2c } = {}) {
  const j = Math.floor(y / per), xs = x / per + 0.5 * (j & 1), i = Math.floor(xs), J = Math.max(0, per / 2 - 2.15 * r);
  const cx = (i + 0.5 + (hash(i, j, 3) * 2 - 1) * (J / per)) * per - 0.5 * (j & 1) * per, cy = (j + 0.5) * per + (hash(i, j, 4) * 2 - 1) * J;
  const [u, v] = rot(x - cx, y - cy, hash(i, j, 5) * TAU), d = Math.hypot(u, v);
  if (d > 2.15 * r) return c;
  const Rc = C(rose), Lc = C(leaf);
  let out = c;
  for (const la of [0.35, 2.75]) { // folhas
    const [lu, lv] = rot(u, v, -la), m = stamp(lens(lv, lu - 1.38 * r, 0.32 * r, 0.76 * r), 0.0012);
    if (m > 0) out = mix(out, mix(mul(Lc, 0.75 + 0.5 * sm(lv, -0.3 * r, 0.3 * r)), mul(Lc, 0.45), stamp(Math.abs(lv) - 0.0011, 0.0007)), m);
  }
  if (d < 1.15 * r) { // flor: pétalas em espiral, borda clara, linha escura entre elas, miolo fundo
    const a = Math.atan2(v, u), f = fract(d / (0.36 * r) - a / TAU);
    let rc = mul(Rc, 0.6 + 0.55 * f);
    rc = mix(rc, mul(Rc, 0.32), stamp(Math.min(f, 1 - f) * 0.36 * r - 0.0009, 0.0007));
    rc = mul(rc, 0.7 + 0.3 * sm(d, 0, 0.5 * r));
    out = mix(out, rc, stamp(d - r * (1 + 0.09 * Math.sin(5 * a)), 0.0012));
  }
  return out;
}

/** Palha trançada (panamá): multiplicador ≈ 0,7..1,05 de trama de cesto, per = lado de um quadrado (m). Abaixo de ~3 texels
 *  por quadrado vira ruído: dê densidade 2 à região do chapéu ou aumente per. */
export function hatch(x, y, per = 0.016) {
  const i = Math.floor(x / per), j = Math.floor(y / per), fx = x / per - i, fy = y / per - j;
  const hor = ((i + j) & 1) === 0, across = hor ? fy : fx, along = hor ? fx : fy;
  const strand = Math.sin(Math.PI * fract(across * 2)); // 2 fitas abauladas por quadrado
  const under = sm(Math.min(along, 1 - along), 0, 0.18); // escurece onde passa por baixo da outra
  return 0.7 + 0.32 * strand * (0.55 + 0.45 * under) + 0.08 * (hash(i, j, 9) - 0.5);
}

const FADED = hex(0x8fa4c4), ORANGE = hex(0xd8842e);
// shortcut: posições do corpo padrão do rig (pernas em x = ±0,1, cós em y 0,94–0,985, bolsos em 0,83–0,94); passe-as por
// parâmetro se outro corpo vestir jeans.
/** Jeans (motivo: fabric(0x3b5a86, { motif: denim })): sarja diagonal, fio claro, desbotado na frente das coxas e nos joelhos,
 *  costura lateral e entrepernas com pesponto laranja, cós e bolsos de trás. p no repouso do corpo (pernas em x = ±0,1). */
export function denim(c, x, y, p) {
  let r = mul(c, (0.86 + 0.26 * noise((x + y) / 0.004, (x - y) / 0.05, 1.5)) * (0.95 + 0.1 * noise(x / 0.002, y / 0.02, 4.5)));
  const front = sm(p.z, 0.0, 0.07);
  r = mix(r, FADED, Math.min(0.55, front * (0.42 * g1(p.y - 0.72, 0.08) + 0.45 * g1(p.y - 0.5, 0.04)) * (0.75 + 0.5 * fbm(p, 12))));
  // costuras: na perna, pelo ângulo em volta do centro dela; no quadril, em volta do eixo do corpo
  const hip = p.y > 0.9, cx = hip ? 0 : 0.1 - 0.025 * sm(p.y, 0.9, 1.0), lx = hip ? p.x : Math.abs(p.x) - cx;
  const a = Math.atan2(lx, p.z), rad = Math.hypot(lx, p.z);
  const ds = Math.min(rad * Math.abs(Math.abs(a) - Math.PI / 2), hip ? 1 : rad * Math.abs(a + Math.PI / 2));
  r = mul(r, 1 - 0.3 * stamp(ds - 0.0012, 0.0008));
  r = mix(r, ORANGE, 0.9 * stitch(ds - 0.0045, p.y));
  if (p.y > 0.94 && p.y < 0.985) { // cós
    r = mul(r, 0.92);
    for (const yl of [0.946, 0.979]) r = mix(r, ORANGE, 0.9 * stitch(p.y - yl, a * 0.15));
  }
  if (p.z < -0.03 && p.y > 0.83 && p.y < 0.94) { // bolsos de trás: pentágono com bico embaixo, pesponto duplo
    const u = Math.abs(Math.abs(p.x) - 0.075), v = p.y - 0.895;
    const sd = Math.max(u - 0.045, v - 0.035, (-v - 0.035 - 0.016 * (1 - u / 0.045)) * 0.94);
    r = mul(r, 1 - 0.25 * stamp(Math.abs(sd) - 0.001, 0.0008));
    for (const o of [0.0035, 0.0065]) r = mix(r, ORANGE, 0.9 * stitch(sd + o, p.x + p.y));
  }
  return r;
}

const PATCH = [0x5b2a86, 0xc0621b, 0x2a8a7e, 0xd8b23a, 0xa0275e, 0x4c7a2b, 0x2d4f9a, 0xb5302a].map(hex);
const CREAM = hex(0xf2e6c8);
/** Saia de retalhos da Mulambo (cor sem luz): `rows` fileiras de retalhos em tijolo ao redor do eixo do quadril, bordas
 *  tremidas, cada retalho liso, listrado, de bolinhas ou xadrez na paleta roxa, com vinco e pesponto claro nas bordas.
 *  p no repouso; top/bottom = alturas da cintura e da barra. Rico e costurado, nunca sujo. */
export function patchwork(p, { top = 1.05, bottom = 0.1, rows = 4, cols = 7 } = {}) {
  const a = Math.atan2(p.x, p.z), ca = Math.cos(a), sa = Math.sin(a), H = top - bottom, t = top - p.y;
  const vj = (t / H) * rows + 0.25 * (noise(ca * 2.2 + 9, sa * 2.2, t * 4) - 0.5); // borda tremida, periódica na volta
  const j = Math.min(rows - 1, Math.max(0, Math.floor(vj))), fv = Math.min(1, Math.max(0, vj - j));
  const uj = (a / TAU + 0.5) * cols + 0.5 * (j & 1) + 0.3 * (noise(ca * 3 + 4, sa * 3, j * 7.3 + t * 3) - 0.5);
  const i = Math.floor(uj), I = ((i % cols) + cols) % cols, k = Math.floor(hash(I, j, 7) * 8);
  const base = PATCH[k], alt = PATCH[(k + 3 + j) % 8], rad = Math.hypot(p.x, p.z), s = a * rad;
  let c = base;
  switch (Math.floor(hash(I, j, 8) * 4)) {
    case 1: c = mix(base, alt, stamp(Math.abs(fract(t / 0.045) - 0.5) * 0.045 - 0.009, 0.0015)); break; // listras
    case 2: c = mix(base, CREAM, dots(s, t, 0.036, 0.0065)); break; // bolinhas
    case 3: { // xadrez
      const gx = stamp(Math.abs(fract(s / 0.04) - 0.5) * 0.04 - 0.01, 0.0015), gy = stamp(Math.abs(fract(t / 0.04) - 0.5) * 0.04 - 0.01, 0.0015);
      c = mix(base, mix(alt, CREAM, 0.25), 0.45 * gx + 0.45 * gy);
    }
  }
  const du = Math.min(fract(uj), 1 - fract(uj)) * ((rad * TAU) / cols), dv = Math.min(fv, 1 - fv) * (H / rows), e = Math.min(du, dv);
  c = mul(c, 1 - 0.28 * stamp(e - 0.0018, 0.0012)); // vinco da costura
  return mix(c, CREAM, 0.85 * stitch(e - 0.0065, du < dv ? t : s));
}

// ---------- Metal falso (regiões lit: false ou swatch) ----------

const GOLD_RAMP = [0x3a2408, 0x7a5418, 0xc8962e, 0xffe08a, 0xfff6dc].map(hex);
const IRON_RAMP = [0x141418, 0x2a2a2e, 0x585a62, 0xa8acb4, 0xdfe2e8].map(hex);
const SILVER_RAMP = [0x2a2e38, 0x5a606c, 0xa8b0bc, 0xe8ecf4, 0xffffff].map(hex);
const ramp = (R, t) => { t = Math.min(0.999, Math.max(0, t)) * (R.length - 1); const i = Math.floor(t); return mix(R[i], R[i + 1], t - i); };

// Brilho 0..1 do metal. Com normal: reflexo de céu (claro em cima, faixa escura logo acima do horizonte, ponto de brilho).
// Sem normal (swatch): por uv[0] em volta do tubo, periódico para fechar a volta (faixa de brilho e reflexo escuro).
function sheen(uv, n) {
  if (n) {
    const spec = Math.exp(-((n.x + 0.35) ** 2 + (n.y - 0.5) ** 2) / 0.02);
    return 0.36 + 0.4 * sm(n.y, -0.5, 0.9) - 0.22 * g1(n.y - 0.08, 0.1) + 0.2 * (1 - Math.abs(n.z)) * sm(n.y, -0.2, 0.3) + 0.55 * spec;
  }
  const u = uv[0], w = (x) => x - Math.round(x);
  // dois ciclos na volta: qualquer metade visível do tubo mostra um brilho e uma faixa escura
  return 0.45 + 0.22 * Math.cos(TAU * (u - 0.15)) + 0.2 * Math.cos(2 * TAU * (u - 0.12)) + 0.45 * Math.exp(-((w(u - 0.12) / 0.035) ** 2)) + 0.3 * Math.exp(-((w(u - 0.62) / 0.03) ** 2)) - 0.12 * g1(w(u - 0.35), 0.05);
}
const grain = (uv) => noise(uv[0] * 12, uv[1] * 12, 7) - 0.5;

/** Ouro 0x7a5418 → 0xffe08a com faixa de brilho. uv = uv0 da peça (uv[0] em volta do tubo; num TorusGeometry passe
 *  [uv[1], uv[0]]) ou o uv do swatch; n (opcional, regiões lit: false) troca a faixa por um reflexo de céu pelo normal. */
export const gold = (uv, n = null) => ramp(GOLD_RAMP, sheen(uv, n) + 0.08 * grain(uv));
/** Prata fria com brilho estreito (mesmos parâmetros de gold). */
export const silver = (uv, n = null) => ramp(SILVER_RAMP, sheen(uv, n) * 1.05 + 0.05 * grain(uv));
const RUST_D = hex(0x5a2a12), RUST_L = hex(0xa8602a);
/** Ferro 0x2a2a2e → 0xa8acb4 com manchas de ferrugem nas partes foscas (mesmos parâmetros de gold). */
export function iron(uv, n = null) {
  const b = sheen(uv, n) * 0.85 + 0.12 * grain(uv);
  const rust = sm(0.6 * noise(uv[0] * 5, uv[1] * 5, 11) + 0.4 * noise(uv[0] * 14, uv[1] * 14, 12), 0.55, 0.68) * (1 - 0.6 * sm(b, 0.5, 0.8));
  return mix(ramp(IRON_RAMP, b), mix(RUST_D, RUST_L, noise(uv[0] * 30, uv[1] * 30, 13)), 0.9 * rust);
}

// ---------- Rosto ----------
// x, y em m relativos a HEAD = (0, 1,6, 0), x > 0 = esquerda do personagem; só nos texels de frente (n.z > 0,25, p.z > 0,04).

/** Marcos do rosto (m, relativos a HEAD; lado esquerdo, o direito é x → −x). Iguais aos F de shapes.mjs (nose = F.noseTip). */
export const FACE = {
  eye: V(0.034, 0.018, 0.092), brow: V(0.036, 0.036, 0.087), nose: V(0, -0.014, 0.1),
  mouth: V(0, -0.043, 0.093), chin: V(0, -0.078, 0.074), cheek: V(0.05, -0.008, 0.084),
};
const HY = 1.6; // altura de HEAD
const WHITE_EYE = hex(0xeee6d8);

/** Pele: base × variação suave (fbm) e +8% de vermelho nas maçãs, ponta do nariz e orelhas. p no repouso (absoluto). */
export function skin(base, p) {
  const B = C(base), k = 0.94 + 0.12 * fbm(p, 30), x = Math.abs(p.x), y = p.y - HY, { cheek: K, nose: N } = FACE;
  const w = Math.min(1, g1(Math.hypot(x - K.x, y - K.y, p.z - K.z), 0.022) + g1(Math.hypot(p.x, y - N.y, p.z - N.z), 0.01)
    + g1(Math.hypot(x - 0.092, y + 0.005, p.z + 0.005), 0.02)); // orelha de body.mjs
  return [B[0] * k * (1 + 0.08 * w), B[1] * k * (1 - 0.03 * w), B[2] * k * (1 - 0.03 * w)];
}

/** Olho pintado. ex = |x| − FACE.eye.x (+ = canto de fora), ey = y − FACE.eye.y.
 *  o = { iris (0x4a2e1c), liner: false | 'gatinho' (asa) | 'kohl' (contorno inteiro e pontas), droop 0..1 (pálpebra caída),
 *  open (1), side (±1 = sinal de x: o brilho fica do mesmo lado nos dois olhos), shadow (cor da sombra na pálpebra) }.
 *  Cabe sob a pálpebra do Blink (±1,65 cm × −1,05..+0,85 cm), menos a asa do delineado. */
export function eyePaint(col, ex, ey, o = {}) {
  const { iris = 0x4a2e1c, liner = false, droop = 0, open = 1, side = 1, shadow = null } = o, w = 0.0125, t = ex / w;
  if (t < -1.7 || t > 2.1 || ey > 0.016 || ey < -0.012) return col;
  const k = Math.max(0, 1 - t * t), tilt = 0.0012 * t, hu = 0.0069 * open * (1 - 0.42 * droop);
  const up = tilt + hu * k ** 0.7 * (1 - 0.15 * t), lo = tilt - 0.0049 * open * k ** 0.85 * (1 + 0.1 * t);
  const kohl = liner === 'kohl';
  let c = col;
  // pálpebra de cima: sombra (pintura) e dobra; caída = dobra mais funda
  const crease = tilt + (hu + 0.0042 + 0.0014 * droop) * Math.sqrt(Math.max(0, 1 - (0.92 * t) ** 2));
  if (shadow || kohl) {
    const S = shadow ? C(shadow) : mix(col, INK, 0.55);
    c = mix(c, S, (kohl ? 0.55 : 0.6) * stamp(ey - crease - 0.0015, 0.0018) * stamp(up - 0.002 - ey, 0.002) * sm(t, -1, -0.7) * stamp(t - 1.25, 0.25));
  }
  c = mix(c, mul(col, 0.62), (0.55 + 0.3 * droop) * stamp(Math.abs(ey - crease) - 0.0004, 0.0008) * stamp(Math.abs(t - 0.12) - 0.78, 0.12)); // some antes dos cantos
  // dentro: branco, íris, pupila, brilho e sombra da pálpebra
  const inEye = stamp(Math.max(ey - up, lo - ey, (Math.abs(t) - 1) * w), 0.0004); // sem o 3º termo vaza um fio além dos cantos
  if (inEye > 0) {
    let e = mix(WHITE_EYE, mix(col, INK, 0.25), 0.45 * Math.abs(t) ** 3);
    const ix = ex + 0.0003, iy = ey - 0.0003, r = Math.hypot(ix, iy);
    if (r < 0.0068) {
      const I = C(iris);
      let ic = mix(mix(I, [1, 0.95, 0.85], 0.25), mul(I, 0.6), sm(iy, -0.0048, 0.003)); // embaixo mais clara
      ic = mul(ic, 0.85 + 0.3 * noise(Math.atan2(iy, ix) * 5, r * 700, 0.5)); // fibras
      ic = mix(ic, mul(I, 0.35), sm(r, 0.0045, 0.006)); // anel escuro
      ic = mix(ic, INK, stamp(r - 0.0024, 0.0004)); // pupila
      e = mix(e, ic, stamp(r - 0.006, 0.0004));
    }
    e = mix(e, [1, 1, 1], 0.95 * stamp(Math.hypot(ex - (side * 0.0018 - 0.0003), ey - 0.002) - 0.001, 0.0004)); // brilho
    c = mix(c, mul(e, 1 - 0.42 * sm(ey, up - 0.003, up)), inEye);
  }
  // linha dos cílios (mais grossa para fora), linha de baixo suave
  if (t > -1 && t < 1.08) {
    const th = 0.0006 + 0.0006 * sm(t, -0.6, 0.9) + (liner ? 0.0005 : 0);
    c = mix(c, INK, 0.95 * stamp(Math.abs(ey - up - th * 0.6) - th, 0.0004));
    c = mix(c, kohl ? INK : mix(col, INK, 0.5), (kohl ? 0.92 : 0.55) * stamp(Math.abs(ey - lo + 0.0003) - (kohl ? 0.0007 : 0.00035), 0.0004));
  }
  const flick = (ax, ay, bx, by, th0) => { // traço que afina de A para B
    const dx = bx - ax, dy = by - ay, h = Math.min(1, Math.max(0, ((ex - ax) * dx + (ey - ay) * dy) / (dx * dx + dy * dy)));
    c = mix(c, INK, 0.95 * stamp(Math.hypot(ex - ax - dx * h, ey - ay - dy * h) - th0 * (1 - 0.8 * h), 0.0004));
  };
  if (liner === 'gatinho') flick(0.8 * w, 0.0012 * 0.8 + 0.0022, 1.7 * w, 0.0012 * 1.7 + 0.0068, 0.0013);
  if (kohl) { flick(0.9 * w, 0.0012, 1.55 * w, 0.0038, 0.001); flick(-0.92 * w, -0.0012, -1.3 * w, -0.0024, 0.0007); }
  return c;
}

/** Sobrancelha. o = { color (0x1e1410), female (fina e arqueada), worry 0..1 (pontas de dentro erguidas), thick (1) }. */
export function brows(col, x, y, o = {}) {
  const { color = 0x1e1410, female = false, worry = 0, thick = 1 } = o, ax = Math.abs(x), b = (ax - FACE.brow.x - 0.0005) / 0.0205;
  if (b < -1.25 || b > 1.25 || Math.abs(y - FACE.brow.y) > 0.014) return col;
  const arch = female ? 0.005 : 0.0018;
  const yc = FACE.brow.y + 0.002 + arch * (1 - ((b - 0.3) / 1.3) ** 2) - 0.0012 * b + worry * 0.0048 * sm(-b, -0.3, 1);
  const th = (female ? 0.0016 : 0.0025) * thick * (0.6 + 0.4 * sm(b, -1.1, -0.6)) * (1 - 0.75 * sm(b, 0, 1.12)); // cabeça arredondada, cauda fina
  const c = mix(col, mul(col, 1.08), 0.6 * g1(y - yc - th - 0.0025, 0.0018) * stamp(Math.abs(b) - 1, 0.1)); // luz no arco
  const m = stamp(Math.abs(y - yc) - th, 0.0005) * stamp(b - 1.1, 0.05) * stamp(-1.08 - b, 0.06);
  if (m <= 0) return c;
  const hair = noise(ax / 0.005, y / 0.0012, 2.5); // fios ao longo da sobrancelha
  return mix(c, mul(C(color), 0.85 + 0.35 * hair), m * (0.82 + 0.18 * hair));
}

/** Lábios. o = { color (batom; null = pele avermelhada), female, parted 0..1 (entreabertos), smile 0..1 (meio sorriso: o
 *  canto esquerdo, x > 0, sobe) }. */
export function lips(col, x, y, o = {}) {
  const { color = null, female = false, parted = 0, smile = 0 } = o, w = female ? 0.0205 : 0.0215, mx = x / w, my = y - FACE.mouth.y;
  if (Math.abs(mx) > 1.5 || my > 0.012 || my < -0.016) return col;
  const ax = Math.abs(mx), k = Math.max(0, 1 - ax * ax), lift = smile * 0.0032 * sm(mx, 0.2, 1.05);
  const line = -0.0003 * k - 0.0008 * ax ** 4 + lift;
  const top = line + (female ? 0.0066 : 0.0052) * k ** 0.55 - 0.0012 * g1(mx, 0.1) + 0.0005 * g1(ax - 0.28, 0.12) + 0.4 * lift * k;
  const bot = line - (female ? 0.0076 : 0.0064) * k ** 0.7;
  const L = color == null ? mix(col, [col[0] * 0.95, col[1] * 0.62, col[2] * 0.66], female ? 0.85 : 0.6) : C(color);
  let c = mix(col, mul(col, 1.08), 0.5 * stamp(Math.abs(my - top - 0.0008) - 0.0004, 0.0005) * k); // borda clara do lábio de cima
  c = mul(c, 1 - 0.18 * g1(my - bot + 0.0026, 0.0016) * k); // sombra sob o lábio de baixo
  if (smile) c = mix(c, mul(col, 0.8), 0.45 * smile * stamp(Math.abs(x - 0.027 - 0.08 * (my + 0.004) ** 2 / 0.01) - 0.0005, 0.0006) * stamp(Math.abs(my - 0.002) - 0.008, 0.002)); // covinha
  const inLip = stamp(Math.max(my - top, bot - my, (ax - 1) * w), 0.0005);
  if (inLip <= 0) return c;
  let lc = my > line ? mul(L, 0.8) : mix(L, mix(L, [1, 0.95, 0.92], 0.3), 0.85 * g1(my - (line + bot) / 2 - 0.0008, 0.0016) * k);
  lc = mix(lc, mul(L, 0.42), stamp(Math.abs(my - line) - 0.00045, 0.0004));
  if (parted) lc = mix(lc, mix(INK, L, 0.25), stamp(Math.abs(my - line) - parted * 0.0012 * k, 0.0004));
  return mix(c, lc, inLip);
}

/** Barba no rosto. kind: 'cavanhaque' | 'cheia' | 'bigode-fino' | 'barba-por-fazer'; tone = cor do pelo. p (posição do texel,
 *  absoluta) limita a barba à metade da frente da cabeça; a 'cheia' e a 'barba-por-fazer' também cobrem os lados e o queixo
 *  por baixo, então chame-as em todos os texels da cabeça, não só nos de frente (face() já faz isso). */
export function beard(col, x, y, p, kind, tone = 0x1e1614) {
  const ax = Math.abs(x), my = y - FACE.mouth.y;
  if (y > 0.03 || ax > 0.1 || (p && p.z < 0)) return col;
  const lipOut = Math.hypot(x / 0.0245, (my + 0.0006) / 0.0088); // > 1 fora da boca
  const hair = noise((ax + 0.3 * Math.max(0, -my)) / 0.002, y / 0.011, 3.3); // mechas descendo e abrindo para fora
  const T = C(tone);
  let m = 0;
  if (kind === 'bigode-fino') {
    const yc = 0.0098 - 0.0013 * (ax / 0.021) ** 2;
    m = stamp(Math.abs(my - yc) - 0.0011 * (1 - 0.55 * sm(ax, 0.01, 0.022)), 0.0004) * stamp(ax - 0.0225, 0.001) * sm(ax, 0.0012, 0.0035);
  } else if (kind === 'cavanhaque') {
    const must = stamp(Math.abs(my - 0.0108 + 0.0035 * (ax / 0.024) ** 2) - 0.0029 * (1 - 0.35 * ax / 0.024), 0.0006) * stamp(ax - 0.0245, 0.001);
    const side = stamp(Math.abs(ax - 0.0232) - 0.0024, 0.0006) * stamp(my - 0.009, 0.001) * stamp(-0.012 - my, 0.002);
    const chin = stamp(Math.hypot(ax / 0.0215, (my + 0.025) / 0.0225) - 1, 0.04) * stamp(my + 0.0098, 0.0008);
    m = Math.max(must, side, chin) * stamp(1 - lipOut, 0.05);
  } else { // abaixo da linha que sobe do canto da boca até a costeleta
    const line = -0.027 + 0.042 * sm(ax, 0.022, 0.095) ** 1.2 + 0.003 * (hair - 0.5) - (kind === 'barba-por-fazer' ? 0.008 : 0);
    m = stamp(y - line, 0.0015) * stamp(1 - lipOut, 0.08) * sm(y, -0.135, -0.11);
    if (kind === 'barba-por-fazer') { // sombra pontilhada que some perto da linha
      const s = m * sm(line - y, 0, 0.016), dot = hash(Math.floor(x / 0.0015), Math.floor(y / 0.0015), 5) > 0.68 ? 1 : 0;
      return mix(mix(col, T, 0.12 * s), T, 0.12 * s * dot);
    }
  }
  if (m <= 0) return col;
  return mix(col, mix(mul(T, 0.7), mul(T, 1.9), hair * (1 - 0.4 * sm(-my, 0, 0.045))), m * (0.85 + 0.15 * hair));
}

const BONE = hex(0xece4da), ORBIT = hex(0x2a1838), PURPLE = hex(0x7a3aa0);
/** Maquiagem de caveira da Rosa Caveira (estilizada, respeitosa): máscara clara de borda suave, órbitas violeta com borda de
 *  pétalas e pontinhos, nariz de coração invertido, boca escura costurada até as bochechas, espiral e pontos na testa.
 *  Os olhos vivos vêm depois, por cima (eyePaint). */
export function caveira(col, x, y) {
  const ax = Math.abs(x);
  if (y > 0.105 || y < -0.115 || ax > 0.1) return col;
  let c = mix(col, BONE, 0.93 * (1 - sm(Math.hypot(x / 0.086, (y + 0.004) / 0.106), 0.62, 1)));
  const ex = ax - FACE.eye.x, ey = y - FACE.eye.y + 0.001, oa = Math.atan2(ey, ex);
  const ro = Math.hypot(ex / 0.0235, ey / 0.0205) * (1 - 0.06 * Math.cos(7 * oa));
  c = mix(c, PURPLE, stamp(Math.abs(ro - 1.1) - 0.05, 0.03)); // contorno de pétalas
  c = mix(c, ORBIT, stamp(ro - 1, 0.04)); // órbita
  for (let i = 0; i < 5; i++) { // pontinhos no arco de cima
    const a = 0.35 + i * 0.6;
    c = mix(c, PURPLE, stamp(Math.hypot(ex - 0.031 * Math.cos(a), ey - 0.028 * Math.sin(a)) - 0.0017, 0.0005));
  }
  const nx = ax, ny = y - FACE.nose.y + 0.003; // nariz: coração de ponta para cima, os lóbulos nas narinas
  const heart = Math.min(Math.hypot(nx - 0.0042, ny + 0.002) - 0.0047, Math.max(ny - 0.009 + nx * 1.6, -ny - 0.004));
  c = mix(c, ORBIT, stamp(heart, 0.0005));
  const my = y - FACE.mouth.y, mx = x / 0.021, k = Math.max(0, 1 - mx * mx);
  const mouth = stamp(Math.max(my - 0.0055 * k ** 0.55, -0.0065 * k ** 0.7 - my), 0.0005);
  c = mix(c, ORBIT, mouth); // lábios escuros
  const yl = 0.0045 * sm(ax, 0.018, 0.05) ** 2; // linha até as bochechas, subindo de leve
  c = mix(c, ORBIT, stamp(Math.abs(my - yl) - 0.0006, 0.0004) * stamp(ax - 0.05, 0.002));
  const tick = stamp(Math.abs(fract(x / 0.007) - 0.5) * 0.007 - 0.0006, 0.0004) * stamp(Math.abs(my - yl) - 0.0042 * (1 - 0.5 * sm(ax, 0.03, 0.05)), 0.0004) * stamp(ax - 0.048, 0.002);
  c = mix(c, mouth > 0.5 ? BONE : ORBIT, tick); // pontos da costura (claros sobre a boca)
  const fy = y - 0.062, fr = Math.hypot(x, fy), sp = fract(fr / 0.0045 - Math.atan2(fy, x) / TAU); // espiral na testa
  c = mix(c, PURPLE, stamp(Math.abs(sp - 0.5) * 0.0045 - 0.0011, 0.0004) * stamp(fr - 0.015, 0.001) * sm(fr, 0.0015, 0.003));
  for (const [dx, dy] of [[0.022, 0.06], [0.026, 0.052], [0.019, 0.07]]) c = mix(c, PURPLE, stamp(Math.hypot(ax - dx, y - dy) - 0.0016, 0.0005));
  return c;
}

/** Olheiras (humano cansado): meia-lua roxo-acinzentada sob cada olho. */
export function olheiras(col, x, y) {
  const ex = Math.abs(x) - FACE.eye.x, ey = y - FACE.eye.y;
  if (Math.abs(ex) > 0.025 || ey > 0 || ey < -0.022) return col;
  const m = (1 - sm(Math.hypot((ex - 0.002) / 0.017, (ey + 0.0085) / 0.0072), 0.35, 1)) * sm(ey, -0.019, -0.006);
  return mix(col, [col[0] * 0.72, col[1] * 0.66, col[2] * 0.8], 0.75 * m);
}

const EMBER_CORE = hex(0xffd0a0), EMBER_RIM = hex(0xff2a1a);
/** Olho de brasa do obsessor (o atlas dele é também o emissiveMap: isto brilha). dx = |x| − FACE.eye.x (+ = fora),
 *  dy = y − FACE.eye.y. Núcleo 0xffd0a0, borda 0xff2a1a, halo pintado até 2,5 cm (bloom falso). */
export function emberEye(col, dx, dy) {
  const [u, v] = rot(dx, dy, -0.3), r = Math.hypot(u / 0.0095, v / 0.0052);
  if (r < 1) return mix(EMBER_CORE, EMBER_RIM, sm(r, 0.35, 1));
  const d = Math.hypot(u, v) * (1 - 1 / r); // m além da borda, no raio que sai do centro
  return d > 0.025 ? col : mix(col, mul(EMBER_RIM, 0.75), 0.85 * Math.exp(-d / 0.005) * (1 - sm(d, 0.012, 0.025)));
}

/** Cor das veias do obsessor: mix(c, VEIN, veins(p)). */
export const VEIN = hex(0x5a2a8a);
/** Veias violeta fracas (máscara 0..1): cristas de ruído com dobra de domínio, mais compridas na vertical (descem pelos
 *  membros), largas o bastante para o atlas 256. p no repouso. */
export function veins(p) {
  const w = 0.7 * (noise(p.x * 11, p.y * 11, p.z * 11 + 3) - 0.5);
  const v = noise(p.x * 15 + w, p.y * 6, p.z * 15 - w);
  return 0.45 * (1 - sm(Math.abs(v - 0.5), 0.008, 0.05)) * (0.35 + 0.65 * noise(p.x * 3, p.y * 3, p.z * 3 + 7));
}

// Sombras e luzes pintadas que a escultura não ganha da luz chapada: órbitas, sob e ao lado do nariz, sob as maçãs; luz no
// dorso do nariz, nas maçãs e no queixo.
function modelado(c, x, y) {
  const ax = Math.abs(x), { eye: E, nose: N, cheek: K, mouth: M, chin: Q } = FACE;
  const sh = 0.2 * g1(Math.hypot(ax - E.x + 0.01, (y - E.y - 0.006) * 1.3), 0.01) // órbita, junto ao nariz
    + 0.18 * g1(Math.hypot(x / 2.2, y - N.y + 0.01), 0.0035) // sob o nariz
    + 0.14 * g1(ax - 0.013, 0.003) * g1(y - N.y - 0.002, 0.009) // lados do nariz
    + 0.1 * g1(Math.hypot(ax - K.x - 0.018, y - M.y - 0.008), 0.016) // sob a maçã
    + 0.08 * g1(ax - 0.004, 0.0012) * g1(y - M.y - 0.013, 0.003); // filtro (sulco sob o nariz)
  const hl = 0.07 * g1(x, 0.0035) * g1(y - N.y - 0.014, 0.013) + 0.07 * g1(Math.hypot(x, y - N.y - 0.003), 0.004) // dorso e ponta do nariz
    + 0.05 * g1(Math.hypot(ax - K.x + 0.002, y - K.y - 0.006), 0.011) + 0.05 * g1(Math.hypot(x, y - Q.y - 0.008), 0.01); // maçã e queixo
  return mul(c, 1 - sh + hl);
}

/** Rosto pronto para body(c, { face: { paint: face({...}) } }): (col, x, y, p, n) → cor, col = pele já pintada.
 *  o = { female, eye: {eyePaint}, brow: {brows}, lip: {lips}, beard: tipo de beard, beardTone, caveira: true (Rosa),
 *  olheiras: true (humano) }. Mulher sem eye.liner ganha o delineado 'gatinho'. Pode ser chamado em todos os texels da
 *  cabeça: fora da frente (n.z ≤ 0,25 ou p.z ≤ 0,04) só a barba 'cheia' / 'barba-por-fazer' continua (lados e queixo). */
export function face(o = {}) {
  const { female = false, eye = {}, brow = {}, lip = {}, beard: kind = null, beardTone, caveira: skull = false, olheiras: tired = false } = o;
  const eo = { liner: female ? 'gatinho' : false, ...eye }, eoL = { ...eo, side: 1 }, eoR = { ...eo, side: -1 };
  const bo = { female, ...brow }, lo = { female, ...lip }, wraps = kind === 'cheia' || kind === 'barba-por-fazer';
  return (col, x, y, p, n) => {
    if (n && !(n.z > 0.25 && p.z > 0.04)) return wraps ? beard(col, x, y, p, kind, beardTone) : col;
    let c = modelado(col, x, y);
    if (skull) c = caveira(c, x, y);
    if (tired) c = olheiras(c, x, y);
    if (!skull) c = brows(c, x, y, bo);
    c = eyePaint(c, Math.abs(x) - FACE.eye.x, y - FACE.eye.y, x < 0 ? eoR : eoL);
    if (!skull) c = lips(c, x, y, lo);
    return kind ? beard(c, x, y, p, kind, beardTone) : c;
  };
}

// ---------- Auto-conferência (barata, roda a cada import) ----------
{
  for (let i = 0; i < 300; i++) {
    const x = i * 0.37 - 40, y = i * 1.13 - 60, z = i * 0.71 - 9, h = hash(x, y, z), nz = noise(x, y, z);
    assert.ok(h >= 0 && h < 1 && nz >= 0 && nz <= 1, `hash/noise fora de 0..1 em ${x} ${y} ${z}`);
  }
  assert.equal(noise(3, -4, 5), hash(3, -4, 5), 'noise nos nós da grade = hash');
  assert.ok(sm(-1, 0, 1) === 0 && sm(2, 0, 1) === 1 && sm(0.5, 0, 1) === 0.5, 'smoothstep');
  assert.ok(lace(0.3, -0.02) === 0 && lace(0.3, 0.2) === 0 && lace(0, 0.04) > 0, 'renda: só dentro da faixa');
  assert.ok(Math.abs(lens(0.1, 0, 0.1, 0.3)) < 1e-12 && Math.abs(lens(0, 0.3, 0.1, 0.3)) < 1e-12, 'lente: borda em (a, 0) e (0, b)');
  const col = [0.4, 0.3, 0.2], far = [[eyePaint, [col, 0.08, 0]], [brows, [col, 0.2, 0]], [lips, [col, 0, 0.05]], [caveira, [col, 0, 0.2]], [olheiras, [col, 0.1, 0]]];
  for (const [f, args] of far) assert.equal(f(...args), col, `${f.name}: longe do rosto devolve a mesma cor`);
  assert.ok(INK.every((v) => v > 0) && INK[2] > INK[0], 'INK: azul-violeta escuro, nunca preto puro');
  const eye = eyePaint(col, 0, 0, {}), pupil = eyePaint(col, -0.0003, 0.0003, {});
  assert.ok(lum(pupil) < 0.15 && lum(eyePaint(col, 0.009, 0.0005, {})) > 0.5 && lum(eye) < 0.2, 'olho: pupila escura, branco claro');
  assert.ok(emberEye(INK, 0, 0)[0] > 0.99 && emberEye(INK, 0.04, 0) === INK, 'brasa: núcleo quente, longe não pinta');
  const back = V(0.03, HY - 0.05, -0.05), side = V(0.09, HY - 0.03, 0.02), sideN = V(1, 0, 0.1);
  assert.ok(face({ beard: 'cavanhaque' })(col, 0.03, -0.05, back, V(0, 0, -1)) === col, 'face: atrás da cabeça não pinta');
  assert.ok(face({ beard: 'cheia' })(col, 0.09, -0.03, side, sideN) !== col && beard(col, 0.03, -0.05, back, 'cheia') === col, 'barba cheia: dá a volta pelos lados, não pela nuca');
}

// ---------- Demo: node tools/gen/paint.mjs --demo ----------

const toLin = (v) => (v / 255) ** 2.2, toSRGB = (v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2));
// Mipmap por média 2×2 em luz linear (como o jogo filtra uma textura sRGB).
function half(px, N) {
  const n = N / 2, out = new Uint8Array(n * n * 3);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let k = 0; k < 3; k++) {
    const at = (dx, dy) => toLin(px[((2 * y + dy) * N + 2 * x + dx) * 3 + k]);
    out[(y * n + x) * 3 + k] = toSRGB((at(0, 0) + at(1, 0) + at(0, 1) + at(1, 1)) / 4);
  }
  return out;
}

function demo() {
  const T = 160, BG = hex(0x0e1526), DARK = hex(0x24262c);
  const lightOf = (p, n) => 0.8 + 0.14 * n.y + 0.06 * Math.min(p.y / 1.8, 1); // bakedLight sem oclusão
  // Retalho desenrolado de um cilindro de raio r em volta do eixo Y (x ao redor, y descendo de y0), dobras no normal.
  const cloth = (paint, { D = 200, r = 0.3, y0 = 1.0, cx = 0, a0 = 0 } = {}) => (i, j) => {
    const s = (i + 0.5) / D, t = (j + 0.5) / D, a = a0 + (s - T / D / 2) / r, f = 0.45 * Math.sin((TAU * s) / 0.14);
    const p = V(cx + Math.sin(a) * r, y0 - t, Math.cos(a) * r), n = V(Math.sin(a + f), 0.2 * Math.sin((TAU * s) / 0.14 + 1.2), Math.cos(a + f)).normalize();
    return mul(paint(p, n, [s, t], { Lu: 1, Lv: 1 }), lightOf(p, n));
  };
  const jeans = fabric(0x3b5a86, { motif: denim }), hips = cloth(jeans, { y0: 0.985, r: 0.15, a0: Math.PI }), leg = cloth(jeans, { y0: 0.78, r: 0.085, cx: 0.1 });
  const denimTile = (i, j) => (j < 40 ? hips(i, j) : leg(i, j - 40)); // em cima, o quadril por trás (bolsos); embaixo, a perna aberta
  const metalTile = (fn) => (i, j) => {
    const sx = (i - 40) / 34, sy = (44 - j) / 34, q = 1 - sx * sx - sy * sy; // esfera: pelo normal
    if (q > 0) return fn([0.5 + 0.5 * sx, 0.5 + 0.5 * sy], V(sx, sy, Math.sqrt(q)));
    if (i >= 96 && i < 144 && j >= 8 && j < 152) return fn([Math.asin((i + 0.5 - 120) / 24) / TAU + 0.25, (j - 8) / 144]); // tubo: uv em volta
    if (i >= 8 && i < 72 && j >= 88 && j < 152) return fn([(i - 8 + 0.5) / 64, (j - 88 + 0.5) / 64]); // o swatch chapado
    return DARK;
  };
  const head = (paint, sk, { D = 650, obs = false } = {}) => (i, j) => {
    const x = (i + 0.5 - T / 2) / D, y = (T / 2 - j - 0.5) / D;
    const [rx, ry, rz] = obs ? [0.075, 0.12, 0.085] : [0.0945, 0.1155, 0.09975], q = 1 - (x / rx) ** 2 - (y / ry) ** 2;
    if (q <= 0) return BG;
    const z = rz * Math.sqrt(q), p = V(x, HY + y, z), n = V(x / rx ** 2, y / ry ** 2, z / rz ** 2).normalize();
    let c = obs ? mix(hex(0x0c0912), hex(0x1c1628), fbm(p, 12)) : skin(sk, p);
    if (obs) c = mix(c, VEIN, veins(p));
    c = paint(c, x, y, p, n); // em todos os texels: face() escolhe os de frente (e deixa a barba cheia dar a volta)
    return obs ? c : mul(c, lightOf(p, n));
  };
  const BANDS = [0xc0141f, 0xe0a91f, 0x1f7a3a, 0x1f4fa0, 0xe0661c, 0x6a2a8a];
  const obs = head((c, x, y, p, n) => (n.z > 0.25 ? emberEye(c, Math.abs(x) - FACE.eye.x, y - FACE.eye.y) : c), 0, { D: 200, obs: true });
  const tiles = [ // [nome, pintura (i, j) → cor, ampliação]
    ['linho (fabric)', cloth(fabric(0xf1eee6, { per: 0.005 }))],
    ['damasco', cloth(fabric(0x16131d, { motif: (c, x, y) => mix(c, hex(0x403850), 0.55 * damask(x, y)) }))],
    ['renda', cloth(fabric(0x9e0f1a, { motif: (c, x, y) => mix(c, INK, 0.92 * Math.max(lace(x, 0.62 - y), lace(x + 0.02, y - 0.12))) }))],
    ['bordado vine', cloth(fabric(0x15131a, { motif: (c, x, y) => (y > 0.62 ? hex(0x3a1850) : vine(vine(c, x, 0.62 - y), y, x - 0.66)) }))],
    ['listras', cloth(fabric(0xc0141f, { motif: (c, x, y) => stripes(y, x, BANDS, { w: 0.13, sep: GOLD, trim: GOLD }) }))],
    ['bolinhas e moedas', cloth(fabric(0xb01420, { motif: (c, x, y) => (y < 0.09 ? coins(mix(c, GOLD_D, 0.3), x, y - 0.02, 0.045, 0.016) : mix(c, CREAM, dots(x, y, 0.03, 0.005))) }))],
    ['rosas', cloth(fabric(0x17121e, { motif: (c, x, y) => rosePattern(c, x, y) }))],
    ['palha', cloth(fabric(0xe6d3a0, { motif: (c, x, y) => (y > 0.66 ? hex(0xb0121b) : mul(c, hatch(x, y))), per: 0.004 }))],
    ['jeans', denimTile],
    ['retalhos', cloth(fabric(0x5b2a86, { motif: (c, x, y, p) => patchwork(p) }), { r: 0.3, y0: 1.05 })],
    ['ouro', metalTile(gold)],
    ['ferro', metalTile(iron)],
    ['prata', metalTile(silver)],
    ['Tranca: cavanhaque', head(face({ eye: { iris: 0x3a2414 }, beard: 'cavanhaque' }), 0x5a3825)],
    ['Marabô: barba cheia', head(face({ eye: { iris: 0x3a2414 }, brow: { thick: 1.2 }, beard: 'cheia' }), 0x5a3825)],
    ['Zé: bigode fino', head(face({ lip: { smile: 1 }, beard: 'bigode-fino' }), 0x7a4e32)],
    ['Padilha: gatinho', head(face({ female: true, eye: { shadow: 0x5a1a22 }, lip: { color: 0xb0182a } }), 0x8d5f3f)],
    ['Mulambo', head(face({ female: true, eye: { shadow: 0x3a1a4a }, lip: { color: 0x6e1e45 } }), 0x5a3825)],
    ['Rosa: caveira', head(face({ female: true, caveira: true }), 0x8d5f3f)],
    ['Cigana: kohl', head(face({ female: true, eye: { liner: 'kohl', iris: 0x2e3a18 }, lip: { color: 0xd0584a } }), 0x7a4e32)],
    ['humano cansado', head(face({ eye: { droop: 1, iris: 0x5a4a3a }, brow: { worry: 1, color: 0x3a2a20 }, lip: { parted: 1 }, beard: 'barba-por-fazer', beardTone: 0x2e2a2c, olheiras: true }), 0x9a7b66)],
    ['obsessor (200 texels/m, ×2)', (i, j) => obs(i + 40, j + 40), 2],
  ];
  const COLS = 8, CW = T + 8, CH = T + 80 + 14, W = COLS * CW + 8, H = Math.ceil(tiles.length / COLS) * CH + 8;
  const img = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) img.set([42, 42, 48, 255], i * 4);
  const blit = (px, N, X, Y, z) => {
    for (let y = 0; y < N * z; y++) for (let x = 0; x < N * z; x++) { const o = (((y / z) | 0) * N + ((x / z) | 0)) * 3; img.set(px.subarray(o, o + 3), ((Y + y) * W + X + x) * 4); }
  };
  const rows = [];
  tiles.forEach(([name, f, zoom = 1], k) => {
    const N = T / zoom, px = new Uint8Array(N * N * 3), t0 = performance.now();
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const c = f(i, j);
      for (let q = 0; q < 3; q++) px[(j * N + i) * 3 + q] = Math.round(255 * Math.min(1, Math.max(0, c[q])));
    }
    const ms = performance.now() - t0, X = 8 + (k % COLS) * CW, Y = 8 + Math.floor(k / COLS) * CH;
    blit(px, N, X, Y, zoom);
    let m = px, n = N, x = X;
    for (let lvl = 0; lvl < 3 && n > 2; lvl++) { m = half(m, n); n /= 2; blit(m, n, x, Y + T + 6, zoom); x += n * zoom + 6; }
    rows.push(`${name.padEnd(30)} ${((ms * 512 * 512) / (N * N)).toFixed(0).padStart(6)} ms / 512²`);
  });
  const out = new URL('../out/', import.meta.url); // tools/out, de qualquer pasta de onde se rode
  mkdirSync(out, { recursive: true });
  writeFileSync(new URL('swatches.png', out), encodePNG(W, H, img));
  console.log(rows.join('\n') + `\n→ tools/out/swatches.png (${W}×${H})`);
}

if (process.argv.includes('--demo')) demo();
