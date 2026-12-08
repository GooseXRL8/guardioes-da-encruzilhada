// Humano (plano §7): o morador que os guardiões protegem, gente comum e assustada na abertura.
// body() com rosto cansado (olheiras, pálpebras caídas, sobrancelhas de preocupação, lábios entreabertos, barba por fazer;
// densidade 2,5 para os closes), cabelo bagunçado de franja serrilhada, camiseta cinza mesclada (gola canelada, mangas curtas
// de verdade, rugas e barra solta pintadas sobre o jeans), jeans desbotado com costura laranja e barra caída sobre o tênis
// branco e cinza. Sem molas. Clipes: trilha B (anim.mjs).
import assert from 'node:assert';
import { THREE, V } from '../gen/three.mjs';
import { R, hex } from '../gen/atlas.mjs';
import { armDir } from '../gen/rig.mjs';
import { body } from '../gen/body.mjs';
import { surface, weightedTube, g1, HEAD, F } from '../gen/shapes.mjs';
import { fabric, denim, face, skin, mix, sm, noise, hash, fbm, stitch } from '../gen/paint.mjs';

const { lerp } = THREE.MathUtils;
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const SKIN = 0x9a7b66, SHIRT = 0x7f8185, JEANS = 0x40608c;
const HAIR = hex(0x2a1c12), HAIR_HI = hex(0x5e4632), FIBER = hex(0xa6acb6), ORANGE = hex(0xd8842e), WORN = hex(0x8fa4c4);
const SLEEVE = 0.135; // m do ombro (osso Arm) até a barra da manga

// ---------- Roupa ----------

const skinP = (p) => skin(SKIN, p);
// Mesclado: fibras claras e escuras soltas, abaixo de 1 texel (de perto sal e pimenta; de longe o mipmap dá o cinza).
const shirt = fabric(SHIRT, { motif: (c, x, y) => mul(mix(c, FIBER, 0.4 * noise(x / 0.002, y / 0.006, 21)), 0.9 + 0.18 * noise(x / 0.0016, y / 0.005, 22)) });
const jeans = fabric(JEANS, { motif: denim });
const neckline = (p) => 1.49 - 0.018 * sm(p.z, 0, 0.065); // gola careca rente ao pescoço (que sai do tronco em y ≈ 1,497), mais baixa na frente
const hemY = (p) => 0.935 + 0.004 * Math.sin(5 * Math.atan2(p.x, p.z) + 1); // barra solta, um pouco ondulada

// Rugas pintadas: compressão na cintura (faixas quase horizontais, mais fortes dos lados) e leque saindo da axila.
function wrinkles(c, p) {
  const a = Math.atan2(p.x, p.z);
  let k = 0.08 * g1(p.y - 1.06, 0.045) * (0.35 + 0.65 * Math.abs(Math.sin(a))) * Math.sin((2 * Math.PI * (p.y + 0.012 * Math.sin(3 * a))) / 0.03);
  const ax = Math.abs(p.x) - 0.165, ay = p.y - 1.31, r = Math.hypot(ax, ay);
  k += 0.07 * g1(r - 0.05, 0.03) * sm(-ax, -0.01, 0.03) * Math.sin(9 * Math.atan2(ay, -ax));
  return mul(c, 1 + k);
}

/** Tronco e pernas: pele acima da gola, camiseta até a barra solta, jeans embaixo (com a sombra da barra por cima). */
function clothes(p, n, uv, isl) {
  const y0 = neckline(p), h = hemY(p), a = Math.atan2(p.x, p.z);
  if (p.y > y0) return skinP(p);
  if (p.y < h) return mul(jeans(p, n, uv, isl), 1 - 0.4 * sm(p.y, h - 0.03, h));
  let c = wrinkles(shirt(p, n, uv, isl), p);
  c = mix(c, mul(c, 0.8), sm(p.y, y0 - 0.017, y0 - 0.014)); // gola canelada: faixa mais escura
  c = mix(c, mul(c, 1.15), sm(p.y, y0 - 0.004, y0)); // borda virada da gola
  c = mix(c, mul(c, 0.68), stitch(p.y - y0 + 0.019, a * 0.08)); // pesponto da gola
  c = mix(c, mul(c, 0.7), stitch(p.y - h - 0.014, a * 0.15)); // pesponto da barra
  return mix(c, mul(c, 1.12), 1 - sm(p.y, h, h + 0.005)); // borda da barra, clara
}

/** Manga (tubo do peito até a barra): camiseta, pesponto e barra virada para dentro. */
function sleeveP(p, n, uv, isl) {
  const d = (1 - uv[1]) * isl.Lv, c = shirt(p, n, uv, isl); // d = m até a barra
  return mul(c, (1 - 0.3 * stitch(d - 0.016, uv[0] * isl.Lu)) * (1 - 0.2 * (1 - sm(d, 0, 0.007))));
}

/** Barra do jeans caída sobre o tênis: pesponto laranja e a dobra gasta, mais clara. */
function cuffP(p, n, uv, isl) {
  const d = (1 - uv[1]) * isl.Lv; // m até a ponta (que entra no tênis)
  const c = mix(jeans(p, n, uv, isl), ORANGE, 0.85 * stitch(d - 0.024, uv[0] * isl.Lu));
  return mix(c, WORN, 0.3 * g1(d - 0.012, 0.004));
}

// Tênis (pé em x = ±0,1, tornozelo em z = 0): sola escura, cabedal branco com biqueira e contraforte cinza, cadarço pintado.
const SOLE = hex(0x2e2e34), WHITE = hex(0xe2e2dc), PANEL = hex(0xa4a6ac), COLLAR = hex(0x4e5058), TONGUE = hex(0xc4c6c8);
function sneaker(p, n) {
  const x = Math.abs(p.x) - 0.1, z = p.z, ax = Math.abs(x);
  if (p.y < 0.017) return mix(SOLE, mul(SOLE, 1.5), sm(p.y, 0.011, 0.017));
  let c = p.y < 0.025 ? mul(WHITE, 0.9) : WHITE; // entressola
  c = mix(c, PANEL, Math.max(sm(z, 0.112, 0.118), sm(-z, 0.044, 0.05) * (1 - sm(p.y, 0.072, 0.078)))); // biqueira, contraforte
  c = mix(c, PANEL, 0.8 * g1(p.y - 0.034 - 0.12 * Math.max(0, z - 0.02), 0.0016) * sm(z, -0.04, -0.02) * (1 - sm(z, 0.09, 0.1))); // vivo lateral
  if (Math.hypot(x, z) < 0.046 && p.y > 0.083) return COLLAR; // boca do tênis, forrada
  const top = sm(n.y, 0.3, 0.55) * sm(z, 0.0, 0.012) * (1 - sm(z, 0.088, 0.096));
  if (top > 0 && ax < 0.02) { // cadarço: X entre duas fileiras de ilhoses (x = ±0,016) a cada 1,25 cm
    const t = z / 0.0125, f = x / 0.032, fr = (k) => Math.abs(k - Math.floor(k) - 0.5);
    let l = ax < 0.016 ? TONGUE : c; // lingueta
    if (ax < 0.015) l = mix(l, WHITE, 1 - sm(Math.min(fr(t - f), fr(t + f)), 0.1, 0.16));
    l = mix(l, COLLAR, 1 - sm(Math.hypot(ax - 0.016, (t - Math.round(t)) * 0.0125), 0.0014, 0.002));
    c = mix(c, l, top);
  }
  return mix(c, hex(0x8c857a), 0.3 * (1 - sm(p.y, 0.017, 0.04)) * fbm(p, 40)); // encardido perto da sola
}

// ---------- Cabeça e cabelo ----------

const tired = face({ eye: { droop: 1, iris: 0x5a4a3a }, brow: { worry: 1, color: 0x3a2a20 }, lip: { parted: 1 }, beard: 'barba-por-fazer', beardTone: 0x2e2a2c, olheiras: true });
const HEAD_S = [0.85, 1.1, 0.95], HS = HEAD_S.map((k) => 0.105 * k); // rosto mais estreito que o padrão (cansado, magro); semi-eixos
const hairLine = (a) => (a > 0 ? lerp(0.4, 0.19, a) : lerp(0.4, 0.74, -a)); // v da cabeça onde o cabelo acaba; a = cos(ângulo da frente)
const thetaOf = (v) => Math.PI * v + 0.2 * Math.sin(2 * Math.PI * v); // v da cabeça → ângulo do topo (sculptHead)
// Tufos pela direção a partir de HEAD (cabelo e pintura batem): blocos de ~2,5 cm e umas pontas soltas de ~1,2 cm.
const tuft = (q) => { const d = q.clone().normalize(); return sm(noise(d.x * 4.4 + 5, d.y * 4.4, d.z * 4.4), 0.35, 0.85); };
const spike = (q) => { const d = q.clone().normalize(); return sm(noise(d.x * 9 + 11, d.y * 9, d.z * 9), 0.62, 0.8); };

/** Rosto cansado + couro cabeludo escuro sob o cabelo (os vãos dos tufos não mostram pele) + sombra da franja na testa. */
function headPaint(col, x, y, p, n) {
  const q = p.clone().sub(HEAD), d = V(q.x / HS[0], q.y / HS[1], q.z / HS[2]).normalize();
  const th = Math.acos(d.y), a = q.z / (Math.hypot(q.x, q.z) || 1), thL = thetaOf(hairLine(a));
  const c = mix(tired(col, x, y, p, n), mul(HAIR, 0.75), 1 - sm(th, thL - 0.12, thL - 0.03));
  return mul(c, 1 - 0.28 * sm(a, 0.5, 0.85) * (th > thL - 0.03 ? 1 - sm(th, thL, thL + 0.3) : 0));
}

/** Cabelo bagunçado: o couro cabeludo da cabeça f (como scalp() de shapes.mjs) com tufos e a linha em zigue-zague.
 *  28 colunas: na testa, um dente da franja a cada 2. Perto da linha o cabelo encosta na pele (sem degrau). */
function messyHair(f) {
  const cols = 28, ang = (u) => { const q = f(u, 0.5).sub(HEAD); return q.z / Math.hypot(q.x, q.z); };
  const geo = surface(cols, 9, (u, v) => {
    const j = Math.round(u * cols), a = ang(u), front = sm(a, 0.5, 0.85);
    const tooth = front * (j % 2 ? 0.03 + 0.06 * hash(j, 3) : 0.004 + 0.014 * hash(j, 7)); // mechas de tamanhos desiguais
    const p = f(u, v * (hairLine(a) + tooth)), q = p.clone().sub(HEAD);
    const off = lerp(0.006 + 0.02 * tuft(q) ** 1.5 + 0.012 * spike(q), 0.0025 + 0.0035 * front, sm(v, 0.7, 1));
    return p.addScaledVector(q.normalize(), off);
  });
  // Auto-conferência: as pontas da franja param acima das sobrancelhas (o rosto cansado tem de aparecer nos closes)
  const P = geo.attributes.position;
  let low = Infinity;
  for (let i = 0; i < P.count; i++) if (P.getZ(i) > 0.06) low = Math.min(low, P.getY(i));
  assert.ok(low > HEAD.y + F.brow.y + 0.012, `humano: franja cobre as sobrancelhas (${low.toFixed(3)})`);
  return geo;
}

// Fios saindo do redemoinho, mais escuros nos vãos entre os tufos e com brilho no alto.
const CROWN = V(0, 1.715, -0.035);
function hairP(p, n) {
  const q = p.clone().sub(CROWN), az = Math.atan2(q.x, q.z), r = q.length();
  const s = 0.6 * noise(az * 9, r * 25, 4) + 0.4 * noise(az * 22, r * 40, 5);
  const c = mix(mix(mul(HAIR, 0.7), mul(HAIR, 1.4), s), HAIR_HI, 0.3 * sm(n.y, 0.3, 0.9) * s);
  return mul(c, 0.72 + 0.38 * tuft(p.clone().sub(HEAD)));
}

export default {
  kind: 'human', rig: { shoulder: 0.22 }, atlas: 512, runSpeed: 3.2, height: 1.73,
  clips: (A) => A.humanoClips(),
  model(c) {
    const dA = V(0.1, 1.39).distanceTo(c.J('LeftArm')); // do começo do braço (dentro do peito) até o ombro
    const armP = (p, n, uv, isl) => (uv[1] * isl.Lv < dA + SLEEVE - 0.01 ? shirt(p, n, uv, isl) : skinP(p)); // sob a manga, pano
    const { head } = body(c, {
      skin: SKIN, top: R('Camiseta', clothes), arm: R('Braco', armP), leg: R('Jeans', clothes),
      shoe: { kind: 'sneaker', r: R('Tenis', sneaker) }, face: { paint: headPaint }, head: { density: 2.5, s: HEAD_S, jaw: 1.15 },
    });
    c.part(messyHair(head), 'Head', R('Cabelo', hairP));

    const sleeveR = R('Manga', sleeveP), cuffR = R('Barra', cuffP);
    for (const [side, s] of [['Left', 1], ['Right', -1]]) {
      // Manga: mesma cadeia e mesma mistura do braço de body() (começa dentro do peito), então acompanha a pele sem atravessar
      const A = c.J(`${side}Arm`), end = A.clone().addScaledVector(armDir(s), SLEEVE);
      const folds = (v, ang) => 1 + 0.035 * v * Math.sin(3 * ang + s);
      c.part(weightedTube([[`${side}Shoulder`, V(s * 0.1, 1.39), 0.05], [`${side}Arm`, A, 0.061, 0.08], [null, end, 0.063]],
        { sides: 12, rings: 5, close: [0, 0.01], shape: folds }), null, sleeveR);
      // Barra do jeans: mesma mistura Leg → Foot da perna (±0,04 no tornozelo); a ponta entra no tênis
      const Ft = c.J(`${side}Foot`), bunch = (v, ang) => 1 + 0.07 * sm(v, 0.4, 1) * Math.max(0, Math.cos(ang)) ** 2 + 0.03 * Math.sin(3 * ang + s);
      c.part(weightedTube([[`${side}Leg`, V(Ft.x, 0.18), 0.043], [`${side}Foot`, Ft, 0.049, 0.04], [null, V(Ft.x, 0.075), 0.051]],
        { sides: 12, rings: 4, close: [0.006, 0.006], shape: bunch }), null, cuffR);
    }
  },
};
