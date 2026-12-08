// Formas dos personagens (plano §5, trilha A). Tudo sai indexado, com normal e uv proporcional ao comprimento (o atlas dá a
// cada ilha o tamanho real em metros). Pesos misturados vão em geo.userData.wts (um [[osso, peso], …] por vértice) e entram
// com c.part(geo, null, região); peças de um osso só entram com c.part(geo, 'Osso', região).
// Convenções do rig: metros, frente +Z, esquerda do personagem +X, repouso em A (tools/gen/rig.mjs).
// Pano: ossos `${grupo}_${cadeia}_${seg}` depois dos 19, a folha de cada cadeia sem peso, a faixa de cima presa ao osso do corpo.
import assert from 'node:assert';
import { THREE, V, UP, FWD, PI } from './three.mjs';
import { armDir } from './rig.mjs';
import { FACE } from './paint.mjs';

const { smoothstep: sm, lerp, clamp } = THREE.MathUtils;
export const g1 = (x, s) => Math.exp(-0.5 * (x / s) ** 2); // gaussiana
export const dAng = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b)); // diferença de ângulos em (−π, π]

// ---------- Superfície ----------

/** Grade de cols × rows quads de f(u, v) → Vector3 (u, v em 0..1; u = 0 e u = 1 podem coincidir: costura).
 *  uv ∝ comprimento de arco (média das fileiras ponderada pelo comprimento): sem isso o atlas desperdiça texels.
 *  wf(u, v, p) → [[osso, peso], …] vira geo.userData.wts. Triângulos degenerados (polos, pontas fechadas) saem.
 *  `even: false` deixa uv = parâmetro (a cabeça concentra texels no rosto). `out` = direção para onde as normais apontam
 *  (sem ela: para fora do centro da caixa, o que não decide nada numa faixa plana). */
export function surface(cols, rows, f, wf = null, { even = true, out = null } = {}) {
  const W = cols + 1, P = [];
  for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) P.push(f(j / cols, i / rows));
  const us = even ? arcs(cols, rows + 1, (k, j) => P[k * W + j]) : null;
  const vs = even ? arcs(rows, W, (k, i) => P[i * W + k]) : null;
  const pos = [], uv = [], wts = [], index = [];
  P.forEach((p, k) => {
    const i = Math.floor(k / W), j = k % W;
    pos.push(p.x, p.y, p.z);
    uv.push(us ? us[j] : j / cols, vs ? vs[i] : i / rows);
    if (wf) wts.push(wf(j / cols, i / rows, p));
  });
  const same = (a, b) => P[a].distanceToSquared(P[b]) < 1e-14;
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = i * W + j, b = a + W;
    for (const [x, y, z] of [[a, b, a + 1], [b, b + 1, a + 1]]) if (!same(x, y) && !same(y, z) && !same(x, z)) index.push(x, y, z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(index);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (wf) geo.userData.wts = wts;
  return smoothOut(geo, out);
}

// Posição média (0..1) de cada um dos n+1 pontos ao longo de m fileiras, ponderada pelo comprimento de cada fileira.
function arcs(n, m, get) {
  const acc = new Float64Array(n + 1);
  let tot = 0;
  for (let k = 0; k < m; k++) {
    let s = 0;
    for (let j = 1; j <= n; j++) acc[j] += s += get(k, j).distanceTo(get(k, j - 1));
    tot += s;
  }
  return Array.from(acc, (x, j) => (tot > 1e-12 ? x / tot : j / n));
}

/** Normais suaves através das costuras (vértices na mesma posição somam as normais) e viradas para fora (ou para `out`). */
export function smoothOut(geo, out = null) {
  geo.computeVertexNormals();
  const P = geo.attributes.position, N = geo.attributes.normal, acc = new Map(), n = V(0, 0);
  const key = (i) => `${Math.round(P.getX(i) * 1e4)} ${Math.round(P.getY(i) * 1e4)} ${Math.round(P.getZ(i) * 1e4)}`; // Math.round: −0 e 0 viram a mesma chave
  for (let i = 0; i < P.count; i++) { const k = key(i); acc.set(k, (acc.get(k) ?? V(0, 0)).add(n.fromBufferAttribute(N, i))); }
  const c = new THREE.Box3().setFromBufferAttribute(P).getCenter(V(0, 0));
  let side = 0;
  for (let i = 0; i < P.count; i++) {
    n.copy(acc.get(key(i))).normalize();
    N.setXYZ(i, n.x, n.y, n.z);
    side += out ? n.dot(out) : n.x * (P.getX(i) - c.x) + n.y * (P.getY(i) - c.y) + n.z * (P.getZ(i) - c.z);
  }
  if (side < 0) {
    const I = geo.index.array;
    for (let i = 0; i < I.length; i += 3) [I[i + 1], I[i + 2]] = [I[i + 2], I[i + 1]];
    for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i));
  }
  return geo;
}

/** Forro de pano: cópia `d` metros para dentro (contra a normal), normais invertidas e triângulos ao contrário.
 *  Substitui o DoubleSide (o material é FrontSide) e ganha a própria ilha no atlas, então pode ter outra cor. */
export function lined(geo, d = 0.004) {
  const g = geo.clone();
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  const p = g.attributes.position, n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    p.setXYZ(i, p.getX(i) - n.getX(i) * d, p.getY(i) - n.getY(i) * d, p.getZ(i) - n.getZ(i) * d);
    n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  const a = g.index.array;
  for (let i = 0; i < a.length; i += 3) [a[i + 1], a[i + 2]] = [a[i + 2], a[i + 1]];
  g.userData = { ...geo.userData }; // pesos por vértice (userData.wts) valem para a cópia
  return g;
}

/** Elipsoide de semi-eixos [rx, ry, rz] em c (palma, orelhas, coque). */
export const ellipsoid = (c, [rx, ry, rz], cols = 8, rows = 6) =>
  surface(cols, rows, (u, v) => V(c.x + Math.sin(2 * PI * u) * Math.sin(PI * v) * rx, c.y + Math.cos(PI * v) * ry, c.z + Math.cos(2 * PI * u) * Math.sin(PI * v) * rz));

// ---------- Tubos com pesos misturados ----------

/** Tubo liso pela cadeia [[osso, ponto, raio, blend?], …, [null, ponta, raio]]: cada trecho é do osso do seu início e, a ±blend
 *  de cada junta interna (blend próprio no 4º item), os dois ossos se misturam numa partição da unidade (soma 1).
 *  shape(v, ang) multiplica o raio (ang 0 = `front`, π/2 = dir × front); flat (número ou f(v)) = largura/altura da seção;
 *  close = [m, m] arredonda e fecha início e fim (a ponta solta de dedo, bico, tubo que sai de outra peça);
 *  vmap(v) → fração do comprimento de cada anel (anéis juntos na ponta: ponta rombuda, não um cone).
 *  A direção é uma diferença central de ±bend: os anéis giram suaves nas dobras (ombro, joelho). */
export function weightedTube(chain, { sides = 10, rings = 16, blend = 0.05, shape = () => 1, flat = 1, front = FWD, close = [0, 0], bend = Math.max(blend, 0.01), vmap = (v) => v } = {}) {
  const D = [0];
  for (let i = 1; i < chain.length; i++) D.push(D[i - 1] + chain[i][1].distanceTo(chain[i - 1][1]));
  const L = D.at(-1), last = chain.length - 2, fl = typeof flat === 'function' ? flat : () => flat;
  const at = (d) => {
    d = clamp(d, 0, L);
    let i = 0;
    while (i < last && d > D[i + 1]) i++;
    const t = (d - D[i]) / (D[i + 1] - D[i] || 1);
    return [chain[i][1].clone().lerp(chain[i + 1][1], t), lerp(chain[i][2], chain[i + 1][2], t)];
  };
  const weights = (d) => {
    const w = new Map(), b = (j) => chain[j][3] ?? blend;
    for (let j = 0; j <= last; j++) {
      const k = (j ? sm(d, D[j] - b(j), D[j] + b(j)) : 1) - (j < last ? sm(d, D[j + 1] - b(j + 1), D[j + 1] + b(j + 1)) : 0);
      if (k > 1e-4) w.set(chain[j][0], (w.get(chain[j][0]) ?? 0) + k);
    }
    return [...w];
  };
  const cap = (d, c) => (c > 0 && d < c ? Math.sqrt(Math.max(0, 1 - (1 - d / c) ** 2)) : 1);
  return surface(sides, rings, (u, v) => {
    const d = vmap(v) * L, [c, r0] = at(d), dir = at(d + bend)[0].sub(at(d - bend)[0]).normalize();
    let fz = front.clone().addScaledVector(dir, -front.dot(dir));
    if (fz.lengthSq() < 1e-6) { const alt = Math.abs(dir.y) < 0.9 ? UP : FWD; fz = alt.clone().addScaledVector(dir, -alt.dot(dir)); } // tubo paralelo a `front`
    fz.normalize();
    const fx = dir.clone().cross(fz), a = u * 2 * PI, r = r0 * shape(v, a) * cap(d, close[0]) * cap(L - d, close[1]);
    return c.addScaledVector(fz, Math.cos(a) * r).addScaledVector(fx, Math.sin(a) * r * fl(v));
  }, (u, v) => weights(vmap(v) * L));
}

// ---------- Tronco ----------

/** Perfis do tronco, da virilha ao pescoço: [y, meia-largura, meia-profundidade]; raio 0 nas pontas fecha virilha e topo. */
export const MALE = [[0.85, 0, 0], [0.88, 0.10, 0.08], [0.93, 0.155, 0.11], [1.05, 0.15, 0.10], [1.2, 0.18, 0.11], [1.33, 0.205, 0.115], [1.41, 0.20, 0.10], [1.46, 0.12, 0.075], [1.5, 0.05, 0.05], [1.51, 0, 0]];
export const FEMALE = [[0.85, 0, 0], [0.88, 0.11, 0.08], [0.94, 0.17, 0.11], [1.0, 0.15, 0.10], [1.08, 0.115, 0.085], [1.2, 0.13, 0.09], [1.3, 0.15, 0.10], [1.4, 0.16, 0.085], [1.46, 0.10, 0.06], [1.5, 0.045, 0.045], [1.51, 0, 0]];
/** Relevo (m, para fora) por altura y e ângulo a (0 = frente): peitoral, omoplatas e sulco da coluna / busto e quadril. */
export const PECS = (y, a) => 0.012 * g1(y - 1.33, 0.05) * (g1(dAng(a, 0.5), 0.4) + g1(dAng(a, -0.5), 0.4))
  + 0.008 * g1(y - 1.33, 0.06) * (g1(dAng(a, PI - 0.6), 0.35) + g1(dAng(a, PI + 0.6), 0.35))
  - 0.006 * g1(dAng(a, PI), 0.15) * sm(y, 1.0, 1.1);
export const BUST = (y, a) => 0.035 * g1(y - 1.29, 0.045) * (g1(dAng(a, 0.42), 0.33) + g1(dAng(a, -0.42), 0.33))
  + 0.03 * g1(y - 0.93, 0.06) * (g1(dAng(a, PI - 0.5), 0.5) + g1(dAng(a, PI + 0.5), 0.5));

/** Tronco contínuo: anéis superelípticos (frente e costas mais retas que um cilindro) por um perfil Catmull-Rom.
 *  Em herói vestido o tronco é a própria roupa, pintada nele. width multiplica largura e profundidade. */
export function latheTorso(prof, { sides = 24, rows = 16, n = 2.6, bump = () => 0, width = 1 } = {}) {
  const curve = new THREE.CatmullRomCurve3(prof.map(([y, w, d]) => V(w * width, y, d * width)));
  return surface(sides, rows, (u, v) => {
    const { x: hw, y, z: hd } = curve.getPointAt(v), a = u * 2 * PI, ca = Math.cos(a), sa = Math.sin(a);
    const k = (Math.abs(ca) ** n + Math.abs(sa) ** n) ** (-1 / n), b = bump(y, a);
    return V(sa * (k * hw + b), y, ca * (k * hd + b));
  }, (u, v, p) => torsoW(p));
}
// Hips → Spine → Chest → Neck por altura (telescópico, soma 1), misturando em volta de cada junta (1,08 · 1,25 · 1,47);
// o deltoide acompanha a clavícula (*Shoulder).
const torsoW = (p) => {
  const s = (a, b) => sm(p.y, a, b), sh = sm(Math.abs(p.x), 0.1, 0.19) * s(1.28, 1.38) * 0.8;
  return [['Hips', 1 - s(1.0, 1.16)], ['Spine', s(1.0, 1.16) - s(1.18, 1.32)], ['Chest', s(1.18, 1.32) - s(1.45, 1.5)], ['Neck', s(1.45, 1.5)]]
    .map(([b, w]) => [b, w * (1 - sh)]).concat([[p.x > 0 ? 'LeftShoulder' : 'RightShoulder', sh]]).filter(([, w]) => w > 1e-4);
};

// ---------- Cabeça ----------

export const HEAD = V(0, 1.6);
/** Marcos do rosto em metros relativos a HEAD (lado esquerdo; o direito é x → −x). Uma fonte só: FACE da pintura (paint.mjs),
 *  para escultura e rosto pintado não divergirem. */
export const F = { ...FACE, noseTip: FACE.nose };

/** Cabeça: esfera paramétrica com mais colunas e linhas no rosto (≈1,8 × 1,7: mais vértices e texels ali), deslocada por
 *  gaussianas nos marcos F (sobrancelha, órbitas, maçãs, nariz, lábios, queixo, nuca). 100% Head.
 *  u = 0,5 é a frente (costura atrás), v = 0 o topo. Mulher: { jaw: 0.6, nose: 0.75, lips: 1.3 }. extra(q) soma relevo
 *  (q relativo a HEAD): cavanhaque, crânio do obsessor. Devolve { geo, f }: f(u, v) → ponto, reusado por pálpebras e cabelo. */
export function sculptHead({ cols = 32, rows = 22, r = 0.105, s = [0.9, 1.1, 0.95], jaw = 1, nose = 1, lips = 1, socket = 1, extra = () => 0 } = {}) {
  const g = (q, c, sx, sy, sz = sx) => Math.exp(-0.5 * (((q.x - c.x) / sx) ** 2 + ((q.y - c.y) / sy) ** 2 + ((q.z - c.z) / sz) ** 2));
  const mir = (q, c, ...a) => g(q, c, ...a) + g(q, V(-c.x, c.y, c.z), ...a);
  const f = (u, v) => {
    const du = u - 0.5, phi = 2 * PI * du - 0.45 * Math.sin(2 * PI * du); // mais colunas na frente
    const th = PI * v + 0.2 * Math.sin(2 * PI * v); // mais linhas na faixa olhos-nariz-boca
    const d = V(Math.sin(phi) * Math.sin(th), Math.cos(th), Math.cos(phi) * Math.sin(th));
    const q = d.clone().multiply(V(r * s[0], r * s[1], r * s[2]));
    if (q.y < 0) q.x *= 1 - 0.22 * jaw * sm(-q.y, 0.01, 0.09); // a mandíbula afina até o queixo
    const out = 0.007 * mir(q, F.brow, 0.025, 0.008) - 0.009 * socket * mir(q, F.eye, 0.014, 0.011) + 0.006 * mir(q, F.cheek, 0.02, 0.016)
      + nose * (0.012 * g(q, V(0, 0, 0.1), 0.009, 0.024) + 0.008 * g(q, F.noseTip, 0.011, 0.009) + 0.004 * mir(q, V(0.012, -0.022, 0.097), 0.006, 0.005))
      + lips * (0.005 * g(q, V(0, -0.037, 0.095), 0.018, 0.005) + 0.005 * g(q, V(0, -0.05, 0.093), 0.015, 0.005))
      + 0.006 * jaw * g(q, F.chin, 0.018, 0.014) + 0.006 * g(q, V(0, 0.03, -0.1), 0.05, 0.05) + extra(q);
    return q.addScaledVector(d, out).add(HEAD);
  };
  return { geo: surface(cols, rows, f, null, { even: false }), f };
}

/** (u, v) da cabeça `f` mais perto do ponto `p` (busca em grade e refino): para centrar pálpebras e enfeites nos marcos. */
export function headUV(f, p) {
  let best = [0.5, 0.5], dist = Infinity;
  for (let step = 1 / 64, lo = [0, 0], hi = [1, 1], k = 0; k < 3; k++, step /= 8) {
    for (let u = lo[0]; u <= hi[0]; u += step) for (let v = lo[1]; v <= hi[1]; v += step) {
      const d = f(u, v).distanceToSquared(p);
      if (d < dist) { dist = d; best = [u, v]; }
    }
    lo = best.map((x) => x - step); hi = best.map((x) => x + step);
  }
  return best;
}

/** Couro cabeludo / cabelo curto: a cabeça `f` (de sculptHead) acima da linha do cabelo, `off` m para fora. 100% Head.
 *  A linha é o v da cabeça onde o cabelo acaba: `front` na testa, `side` sobre as orelhas, `back` na nuca. */
export function scalp(f, { off = 0.006, front = 0.17, side = 0.35, back = 0.75, cols = 24, rows = 8 } = {}) {
  const line = (u) => { // pelo ângulo real em volta da cabeça (o u da cabeça é deformado para ter mais colunas no rosto)
    const q = f(u, 0.5).sub(HEAD), a = q.z / Math.hypot(q.x, q.z);
    return a > 0 ? lerp(side, front, a) : lerp(side, back, -a);
  };
  return surface(cols, rows, (u, v) => { const p = f(u, v * line(u)); return p.addScaledVector(p.clone().sub(HEAD).normalize(), off); });
}

// ---------- Mãos e sapatos ----------

// Dedos (indicador → mínimo): z da base, comprimento, raio.
const FINGERS = [[0.0225, 0.066, 0.0082], [0.0075, 0.072, 0.0084], [-0.0075, 0.068, 0.0081], [-0.0215, 0.055, 0.0072]];
const finger = (P, r, sides) => // o nome do osso não importa: a mão inteira entra com c.part(geo, `${side}Hand`, …)
  weightedTube(P.map((p, i) => [i < P.length - 1 ? 'Hand' : null, p, r[i]]), { sides, rings: 4, blend: 0, bend: 0.006, close: [r[0], r.at(-1)], vmap: (v) => 1 - (1 - v) ** 2 });

/** Mão (≈200 triângulos; prenda tudo em `${side}Hand`): palma + 5 dedos curvados para a palma. s = +1 esquerda, −1 direita;
 *  at = punho (c.J(`${side}Hand`)). Montada apontando −Y (polegar +Z, palma para o corpo) e girada para armDir(s), então o Z
 *  local é o Z do mundo. grip = raio do cabo (0 = relaxada): os 4 dedos abraçam um cabo de eixo Z que passa por .handle. */
export function hand(s, { at, grip = 0, size = 1, res = 1 } = {}) {
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), armDir(s)), sides = Math.max(3, Math.round(4 * res));
  const palm = ellipsoid(V(0, -0.045 * size, 0), [0.016 * size, 0.05 * size, 0.04 * size], Math.max(4, Math.round(8 * res)), Math.max(3, Math.round(6 * res)));
  const base = -0.078 * size, bx = -s * 0.004 * size;
  let handle = null;
  const geos = [palm, ...FINGERS.map(([z, len, r], k) => {
    [z, len, r] = [z * size, len * size, r * size];
    const R = grip ? grip + r : len / 1.0, C = V(bx - s * R, base, z); // dedo = arco de círculo de raio R (relaxado: 1 rad)
    if (k === 1) handle = C;
    return finger([0, 0.45, 0.75, 1].map((t) => V(C.x + s * R * Math.cos((t * len) / R), C.y - R * Math.sin((t * len) / R), z)), [r, r * 0.95, r * 0.88, r * 0.8], sides);
  })];
  const k = grip ? 1 : 0.4, t0 = V(-s * 0.01, -0.022, 0.03).multiplyScalar(size); // polegar: frente da palma, dobra mais no grip
  const t1 = t0.clone().add(V(-s * 0.012, -0.02, 0.018).multiplyScalar(size));
  const t2 = t1.clone().add(V(-s * 0.012 * (1 + k), -0.014, 0.008 - 0.012 * k).multiplyScalar(size));
  const t3 = t2.clone().add(V(-s * 0.008 * (1 + k), -0.008, -0.008 * k).multiplyScalar(size));
  geos.push(finger([t0, t1, t2, t3], [0.0095, 0.009, 0.0085, 0.008].map((r) => r * size), sides));
  for (const g of geos) g.applyQuaternion(q).translate(at.x, at.y, at.z);
  return Object.assign(geos, { handle: grip ? handle.applyQuaternion(q).add(at) : null });
}

// Sapatos (pé esquerdo, do calcanhar ao bico): [z, altura do centro, meia-altura, meia-largura] em m.
const SHOES = {
  shoe: [[-0.065, 0.04, 0.04, 0.031], [-0.04, 0.045, 0.046, 0.035], [0.02, 0.043, 0.046, 0.04], [0.1, 0.025, 0.028, 0.044], [0.17, 0.016, 0.017, 0.028]],
  boot: [[-0.07, 0.042, 0.043, 0.034], [-0.04, 0.048, 0.05, 0.038], [0.02, 0.046, 0.05, 0.043], [0.1, 0.028, 0.031, 0.046], [0.165, 0.02, 0.022, 0.034]],
  sneaker: [[-0.07, 0.042, 0.045, 0.036], [-0.04, 0.048, 0.05, 0.04], [0.02, 0.045, 0.05, 0.045], [0.1, 0.03, 0.033, 0.048], [0.165, 0.024, 0.024, 0.036]],
  heel: [[-0.06, 0.04, 0.04, 0.028], [-0.035, 0.044, 0.044, 0.031], [0.02, 0.04, 0.043, 0.036], [0.1, 0.022, 0.024, 0.04], [0.17, 0.014, 0.014, 0.022]],
};
/** Sapato (≈160 triângulos; prenda em `${side}Foot`): loft do calcanhar ao bico, sola achatada no chão (y = 0).
 *  at = tornozelo (c.J(`${side}Foot`)). kind: 'shoe' | 'boot' (o cano é a perna, pintada) | 'heel' (salto de `heel` m) | 'sneaker'.
 *  Devolve uma lista de geometrias (o salto é um bloco à parte). Bicolor = divisão na pintura (por p.z, p.y). */
export function shoe(s, { at, kind = 'shoe', heel = 0.06, size = 1, res = 1 } = {}) {
  const rows = SHOES[kind] ?? assert.fail(`sapato desconhecido: ${kind}`);
  const lift = (z) => (kind === 'heel' ? heel * (1 - sm(z, -0.01, 0.09)) : 0); // z relativo ao tornozelo
  const chain = rows.map(([z, y, h], i) => [i < rows.length - 1 ? 'Foot' : null, V(at.x, y * size + lift(z * size), at.z + z * size), h * size]);
  const D = [0];
  for (let i = 1; i < chain.length; i++) D.push(D[i - 1] + chain[i][1].distanceTo(chain[i - 1][1]));
  const ratio = (v) => { // largura/altura interpolada ao longo do sapato
    const d = v * D.at(-1), i = Math.min(D.findLastIndex((x) => x <= d), rows.length - 2), t = (d - D[i]) / (D[i + 1] - D[i]);
    return lerp(rows[i][3] / rows[i][2], rows[i + 1][3] / rows[i + 1][2], t);
  };
  const geo = weightedTube(chain, { sides: Math.max(4, Math.round(12 * res)), rings: Math.max(4, Math.round(8 * res)), front: UP, flat: ratio, blend: 0, close: [0.025 * size, 0.035 * size] });
  const P = geo.attributes.position;
  for (let i = 0; i < P.count; i++) P.setY(i, Math.max(P.getY(i), lift(P.getZ(i) - at.z))); // sola no chão (ou na rampa do salto)
  const out = [smoothOut(geo)];
  if (kind === 'heel') // salto: tubo quadrado aberto do chão até a sola (as bocas ficam no chão e dentro do sapato)
    out.push(weightedTube([['Foot', V(at.x, heel + 0.01, at.z - 0.045 * size), 0.013 * size], [null, V(at.x, 0, at.z - 0.05 * size), 0.01 * size]], { sides: 4, rings: 1, blend: 0 }));
  return out;
}

// ---------- Pano ----------

/** Ossos de pano: uma cadeia por u de `us`, cada uma com `segs` ossos com peso + 1 folha sem peso (a ponta que a mola mira),
 *  em place(u, v) no repouso, v = s/segs. Nomes `${group}_${i}_${s}`; i continua a numeração de chamadas anteriores do grupo.
 *  Devolve grid[i][s] = nome do osso. */
export function clothBones(c, group, parent, { us, segs, place }) {
  const first = c.names.filter((n) => new RegExp(`^${group}_\\d+_0$`).test(n)).length;
  return us.map((u, i) => {
    let p = parent;
    return Array.from({ length: segs + 1 }, (_, s) => { const n = `${group}_${first + i}_${s}`; c.bone(n, p, place(u, s / segs)); return (p = n); });
  });
}

/** Pesos do pano: bilinear entre as 2 cadeias vizinhas (wrap: a saia fecha a volta) e entre o osso do trecho e o seguinte
 *  (a folha não pesa). Com `parent`, a faixa de cima fica presa ao osso do corpo: w = 1 − smoothstep(v, 0, 0,5/segs). */
export function gridWeights(grid, us, u, v, wrap = false, parent = null) {
  const segs = grid[0].length - 1, s = Math.min(Math.floor(v * segs), segs - 1), f = v * segs - s;
  let i = us.findLastIndex((x) => x <= u), j, fu;
  if (wrap) { if (i < 0) i = us.length - 1; j = (i + 1) % us.length; fu = ((u - us[i] + 1) % 1) / ((us[j] - us[i] + 1) % 1 || 1); }
  else if (i < 0 || i === us.length - 1) { i = j = Math.max(i, 0); fu = 0; }
  else { j = i + 1; fu = (u - us[i]) / (us[j] - us[i]); }
  const col = (k, a) => (s + 1 < segs ? [[grid[k][s], a * (1 - f)], [grid[k][s + 1], a * f]] : [[grid[k][s], a]]);
  const w = [...col(i, 1 - fu), ...col(j, fu)];
  if (!parent) return w;
  const top = 1 - sm(v, 0, 0.5 / segs);
  return [[parent, top], ...w.map(([b, x]) => [b, x * (1 - top)])];
}

// Lençol atrás do corpo (capa, xale, cabelo longo): u de um lado ao outro pelas costas, v desce; forrado.
function sheet(c, outer, lining, o) {
  const { group, parent, top, bottom, r0, r1, span, zs, dz, cols, rows, us, segs, folds, wave, locks, tip, pow } = o;
  const place = (u, v, k = 1) => {
    const a = PI + lerp(-span, span, u);
    const r = lerp(r0, r1, v ** pow) * (1 + k * (folds ? 0.07 * v ** 1.4 * Math.sin(2 * PI * folds * u + 0.8 * v) : 0) + k * (locks ? 0.05 * Math.sin(2 * PI * locks * u) * sm(v, 0, 0.3) : 0));
    const y = lerp(top, bottom, v) + k * wave * v * Math.sin(2 * PI * folds * u + 0.8 * v) - k * tip * v ** 4 * Math.abs(Math.sin(PI * locks * u)); // barra desce onde a dobra sai
    return V(Math.sin(a) * r, y, Math.cos(a) * r * zs + dz);
  };
  const grid = clothBones(c, group, parent, { us, segs, place: (u, v) => place(u, v, 0) });
  const geo = surface(cols, rows, place, (u, v) => gridWeights(grid, us, u, v, false, parent));
  c.part(geo, null, outer);
  c.part(lined(geo), null, lining);
  return grid;
}

/** Capa forrada (Cape_*, pai Chest; group 'Shawl' para xale): dobras verticais que crescem para a barra, barra ondulada.
 *  r0/r1 = raio no topo/na barra (o topo tem de passar por fora dos ombros), span = meia-abertura em rad a partir das costas
 *  (1,3: as bordas ficam atrás dos braços em A; mais que ~1,4 corta os braços). */
export const cape = (c, outer, lining, o = {}) => sheet(c, outer, lining, {
  group: 'Cape', parent: 'Chest', top: 1.45, bottom: 0.3, r0: 0.25, r1: 0.45, span: 1.3, zs: 0.78, dz: -0.01, cols: 24, rows: 12,
  us: [0.15, 0.5, 0.85], segs: 3, folds: 4.5, wave: 0.02, locks: 0, tip: 0, pow: 1, ...o,
});

/** Cabelo longo (Hair_*, pai Head): lençol atrás da cabeça, com mechas (sulcos) e pontas em zigue-zague. O couro cabeludo é scalp(). */
export const drape = (c, outer, lining, o = {}) => sheet(c, outer, lining, {
  group: 'Hair', parent: 'Head', top: 1.66, bottom: 1.2, r0: 0.085, r1: 0.16, span: 1.2, zs: 1.05, dz: -0.01, cols: 18, rows: 8,
  us: [1 / 6, 0.5, 5 / 6], segs: 2, folds: 0, wave: 0, locks: 6, tip: 0.035, pow: 1.3, ...o,
});

/** Saia rodada forrada (Skirt_*, pai Hips): volta inteira (wrap), costura atrás; v desce da cintura à barra.
 *  Dobras sin(folds·a) crescendo para a barra, barra ondulada, `tiers` faixas com babado (`ruffle`) na linha de cada uma. */
export function skirt(c, outer, lining, { top = 1.05, bottom = 0.1, r0 = 0.142, r1 = 0.46, zs = 0.85, flare = 0.6, chains = 8, segs = 2, cols = 32, rows = 10, folds = 14, tiers = 1, ruffle = 0 } = {}) {
  const place = (u, v, k = 1) => {
    const a = PI + 2 * PI * u;
    let r = lerp(r0, r1, v ** flare) * (1 + k * 0.05 * v ** 1.5 * Math.sin(folds * a));
    for (let t = 1; t <= tiers; t++) r *= 1 + k * ruffle * g1(v - t / tiers, 0.04) * Math.sin(3 * folds * a);
    return V(Math.sin(a) * r, lerp(top, bottom, v) + k * 0.015 * v * Math.sin(5 * a), Math.cos(a) * r * zs);
  };
  const us = Array.from({ length: chains }, (_, i) => i / chains);
  const grid = clothBones(c, 'Skirt', 'Hips', { us, segs, place: (u, v) => place(u, v, 0) });
  const geo = surface(cols, rows, place, (u, v) => gridWeights(grid, us, u, v, true, 'Hips'));
  c.part(geo, null, outer);
  c.part(lined(geo), null, lining);
  return grid;
}

/** Faixa pendurada de uma cadeia (pontas de faixa, lenço, trapos): desce de `top` por `length` na direção `down`, largura
 *  `width` ao longo de `side`, afinando para `taper`; `out` = para onde a face de fora aponta; `point` puxa o meio da ponta. */
export function strip(c, group, parent, outer, lining, { top, down = V(0, -1, 0), side = V(1, 0, 0), out = FWD, length = 0.3, width = 0.06, taper = 0.7, segs = 2, cols = 2, rows = 6, wave = 0.008, point = 0 } = {}) {
  const d = down.clone().normalize(), sd = side.clone().normalize(), o = out.clone().normalize();
  const place = (u, v, k = 1) => top.clone().addScaledVector(d, v * length + k * point * v ** 4 * (1 - Math.abs(2 * u - 1)))
    .addScaledVector(sd, (u - 0.5) * width * lerp(1, taper, v)).addScaledVector(o, k * wave * Math.sin(PI * v));
  const grid = clothBones(c, group, parent, { us: [0.5], segs, place: (u, v) => place(u, v, 0) });
  const geo = surface(cols, rows, place, (u, v) => gridWeights(grid, [0.5], u, v, false, parent), { out: o });
  c.part(geo, null, outer);
  c.part(lined(geo), null, lining);
  return grid[0];
}

// Auto-conferência barata (roda a cada import): pesos somam 1, topo preso ao corpo, folha sem peso, a saia fecha a volta,
// o tubo mistura 50/50 na junta, normais para fora e uv proporcional ao comprimento.
{
  const sum = (w) => w.reduce((s, [, x]) => s + x, 0);
  const grid = [['a0', 'a1', 'a2'], ['b0', 'b1', 'b2'], ['c0', 'c1', 'c2']], us = [0, 1 / 3, 2 / 3];
  for (const [u, v] of [[0, 0], [0.2, 0.3], [0.5, 0.75], [0.9, 1], [1, 0.5]]) {
    const w = gridWeights(grid, us, u, v, true, 'P');
    assert.ok(Math.abs(sum(w) - 1) < 1e-9 && !w.some(([b, x]) => b.endsWith('2') && x > 0), 'gridWeights: soma 1 e folha sem peso');
  }
  assert.deepEqual(gridWeights(grid, us, 0.4, 0, true, 'P').filter(([, x]) => x > 0), [['P', 1]], 'gridWeights: topo preso ao corpo');
  const ring = (u) => { const w = {}; for (const [b, x] of gridWeights(grid, us, u, 0.6, true)) w[b] = (w[b] ?? 0) + x; return w; };
  const [r0, r1] = [ring(0), ring(1)];
  for (const b of new Set([...Object.keys(r0), ...Object.keys(r1)])) assert.ok(Math.abs((r0[b] ?? 0) - (r1[b] ?? 0)) < 1e-9, 'gridWeights: a volta da saia fecha');
  const tube = weightedTube([['A', V(0, 0), 0.1], ['B', V(0, 1), 0.1], [null, V(0, 2), 0.1]], { sides: 4, rings: 8, blend: 0.1 });
  const W = tube.userData.wts, P = tube.attributes.position, N = tube.attributes.normal;
  assert.ok(W.every((w) => Math.abs(sum(w) - 1) < 1e-9) && Math.abs(Object.fromEntries(W[20]).A - 0.5) < 1e-9, 'weightedTube: soma 1 e 50/50 na junta');
  for (let i = 0; i < P.count; i++) assert.ok(N.getX(i) * P.getX(i) + N.getZ(i) * P.getZ(i) > 0, 'weightedTube: normais para fora');
  const uvx = surface(4, 1, (u, v) => V(u * u, v)).attributes.uv.getX(2);
  assert.ok(Math.abs(uvx - 0.25) < 1e-6, `surface: uv proporcional ao comprimento (${uvx})`);
}
