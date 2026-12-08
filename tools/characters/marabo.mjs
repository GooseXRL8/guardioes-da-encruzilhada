// Marabô (F2): o maior dos corpos MALE (× 1,1), barba cheia, argolas de ouro; casaco preto com abas até a coxa, cinto largo de ouro,
// ombreiras gravadas, medalhão de sol, braceletes; capa longa com barra de ouro (vine) e forro roxo; tridente de haste preta e cabeça de ouro.
// Tridente: rígido na RightHand, VERTICAL no repouso (a caixa do repouso dá a altura 1,97 que o jogo usa para escalar). A mão direita
// é o punho de shapes.hand() girado −90° em X em volta do punho: o eixo do cabo (Z) vira o Y do mundo, então `upright` (mão no giro do
// repouso) segura o tridente de pé com os dedos abraçando a haste. Molas: Cape 5×3 + Skirt 2×2 (abas) = 19. Clipes: heroBase + golpes próprios.
import { THREE, V, PI } from '../gen/three.mjs';
import { R, hex, flat } from '../gen/atlas.mjs';
import { body } from '../gen/body.mjs';
import { surface, lined, scalp, hand, cape, skirt } from '../gen/shapes.mjs';
import { fabric, vine, damask, gold, silver, skin, mix, sm, noise, fbm, stitch, hash, GOLD } from '../gen/paint.mjs';

const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const SKIN = 0x5a3825, GOLD_D = hex(0x7a5418), PURPLE = 0x2a1238;
const skinP = (p) => skin(SKIN, p);
const stamp = (d, soft = 0.0012) => 1 - sm(d, -soft, soft);

// ---------- Pintura ----------

// Casaco preto, damasco tom sobre tom quase invisível (só a lua o acorda).
const COAT = fabric(0x15121a, { motif: (c, x, y) => mix(c, hex(0x2c2634), 0.4 * damask(x, y)) });
const neck = (p) => 1.445 - 0.02 * sm(p.z, 0, 0.09);

/** Medalhão de sol (centro 0, 1,3, frente): miolo, anel e doze raios; corrente em V até a gola. */
function sun(c, p, n) {
  const dx = p.x, dy = p.y - 1.3, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
  if (n.z < 0.3) return c;
  const ray = r > 0.017 && r < 0.033 ? stamp(Math.abs(((a / (2 * PI)) * 12) % 1 - 0.5) * r * 2 * PI / 12 - 0.0035 * (1 - (r - 0.017) / 0.016), 0.0008) : 0;
  const disc = Math.max(stamp(r - 0.0155, 0.0008), ray);
  c = mix(c, mul(gold([0.3, 0.4], n), 0.95), disc);
  c = mix(c, GOLD_D, 0.9 * stamp(Math.abs(r - 0.0125) - 0.0009, 0.0006) * (r < 0.0165 ? 1 : 0));
  const chain = stamp(Math.abs(Math.abs(dx) - (p.y - 1.3) * 0.46) * 0.9 - 0.0011, 0.0006) * (p.y > 1.318 && p.y < 1.44 ? 1 : 0);
  return mix(c, hex(0xc9982e), 0.9 * chain);
}

/** Cinto largo de ouro (y 0,965–1,03) com fivela de placa trabalhada: anel, losango e miolo gravados em ouro escuro. */
function belt(c, p, n) {
  const d = p.y - 0.997;
  if (Math.abs(d) > 0.036) return c;
  let g = gold([p.x * 3, d * 4], n);
  g = mix(g, mul(g, 0.55), sm(Math.abs(d), 0.03, 0.034) + 0.5 * stamp(Math.abs(Math.abs(d) - 0.023) - 0.0012, 0.0006));
  g = mix(g, mul(g, 0.7), 0.7 * stitch(Math.abs(d) - 0.016, p.x * 3, 0.012) * (n.z > 0.2 ? 1 : 0.4));
  if (n.z > 0.25 && Math.abs(p.x) < 0.052) { // fivela
    const bx = Math.abs(p.x) / 1.25, plate = Math.max(bx, Math.abs(d)) < 0.034 ? 1 : 0, ring = stamp(Math.abs(Math.hypot(bx, d) - 0.024) - 0.0016, 0.0007);
    const boss = stamp(Math.hypot(bx, d) - 0.0065, 0.0007);
    if (plate) g = mix(mix(mix(mul(g, 1.1), GOLD_D, 0.85 * Math.max(ring, 0.9 * stamp(Math.abs(Math.abs(bx) + Math.abs(d) - 0.016) - 0.0013, 0.0006) * (1 - boss))), mul(g, 1.25), 0.7 * boss), GOLD_D, 0.8 * stamp(Math.hypot(bx, d) - 0.0025, 0.0006));
  }
  return mix(c, g, sm(0.036 - Math.abs(d), 0, 0.0015));
}

function torsoP(p, n, uv, isl) {
  if (p.y > neck(p)) return skinP(p);
  return sun(belt(COAT(p, n, uv, isl), p, n), p, n);
}

/** Manga preta até o punho; braçadeira de ouro a 3,5–8,5 cm da ponta (a pulseira). uv[1]: 0 no peito, 1 na ponta. */
function armP(p, n, uv, isl) {
  const e = (1 - uv[1]) * isl.Lv; // m até a ponta (a mão)
  let c = COAT(p, n, uv, isl);
  const band = sm(e, 0.03, 0.034) * (1 - sm(e, 0.083, 0.087));
  if (band > 0) {
    let g = gold([uv[0] * 2, e * 6], n);
    g = mix(g, GOLD_D, 0.7 * stamp(Math.abs(Math.abs(e - 0.0575) - 0.0235) - 0.0014, 0.0007));
    g = mix(g, GOLD_D, 0.5 * stamp(Math.abs(((uv[0] * isl.Lu) % 0.014) / 0.014 - 0.5) - 0.28, 0.1) * (Math.abs(e - 0.0575) < 0.018 ? 1 : 0));
    c = mix(c, g, band);
  }
  return mix(c, mul(c, 0.6), 1 - sm(e, 0.0, 0.01)); // punho: barra da manga escurece
}

// Calça preta e bota de couro (até y 0,36); a dobra do cano (região do sapato) leva um filete de ouro.
const LEATHER = hex(0x1a1310);
const leather = (p, n) => { const k = 0.9 + 0.22 * fbm(p, 55); return mul(mix(LEATHER, hex(0x4a3626), 0.35 * sm(n.y, 0.2, 0.9)), k); };
function legP(p, n, uv, isl) {
  if (p.y < 0.36) return leather(p, n);
  return COAT(p, n, uv, isl);
}
function shoeP(p, n) {
  const c = leather(p, n);
  return p.y > 0.3 ? mix(c, hex(0xc9982e), 0.9 * stamp(Math.abs(p.y - 0.405) - 0.004, 0.0012)) : c;
}

// Capa: preta, com barra de ouro (vine) de 9 cm no barrado e nas bordas da frente. Forro roxo escuro com filete de ouro.
const CAPE = fabric(0x100e14, { motif: (c, x, y) => mix(c, hex(0x1e1826), 0.3 * damask(x, y)) });
function capeP(p, n, uv, isl) {
  const x = uv[0] * isl.Lu, y = uv[1] * isl.Lv, hem = (1 - uv[1]) * isl.Lv, edge = Math.min(x, isl.Lu - x);
  let c = CAPE(p, n, uv, isl);
  c = vine(c, x, hem, { h: 0.09 });
  return vine(c, y, edge, { h: 0.09 });
}
const LINING = fabric(PURPLE, { hi: 0xb0a0ff, motif: (c, x, y) => mix(c, hex(0x42205a), 0.35 * damask(x, y)) });
function linP(p, n, uv, isl) {
  const hem = (1 - uv[1]) * isl.Lv, x = uv[0] * isl.Lu, edge = Math.min(x, isl.Lu - x);
  return mix(LINING(p, n, uv, isl), hex(0xc9982e), 0.9 * stamp(Math.min(hem, edge) - 0.004, 0.0015));
}
function skirtP(p, n, uv, isl) {
  const hem = (1 - uv[1]) * isl.Lv, c = COAT(p, n, uv, isl);
  return mix(c, hex(0xc9982e), 0.9 * Math.max(stamp(Math.abs(hem - 0.018) - 0.006, 0.0012), stamp(Math.abs(hem - 0.036) - 0.0012, 0.0008)));
}

/** Ombreira: ouro com gravação (anéis concêntricos, sol de raios e pontinhos na borda). Sem luz pintada (metal falso). */
function padP(p, n, uv, isl) {
  const g = gold(uv, n), s = uv[0] * isl.Lu, t = uv[1] * isl.Lv; // t = m do polo à borda
  const rays = stamp(Math.abs(((uv[0] * 10) % 1) - 0.5) * (t + 0.004) * 2 * PI / 10 - 0.0016, 0.0007) * sm(t, 0.02, 0.03) * (1 - sm(t, 0.045, 0.055));
  const rings = Math.max(stamp(Math.abs(t - 0.065) - 0.0012, 0.0006), stamp(Math.abs(t - 0.075) - 0.0008, 0.0006), stamp(Math.abs(t - 0.02) - 0.0011, 0.0006));
  const dots = stamp(Math.hypot(((s % 0.016) + 0.016) % 0.016 - 0.008, t - 0.0875) - 0.0028, 0.0008);
  return mul(mix(g, GOLD_D, 0.85 * Math.max(rays, rings, dots)), 0.8);
}

function collarP(p, n, uv, isl) {
  const d = (1 - uv[1]) * isl.Lv;
  return mix(COAT(p, n, uv, isl), hex(0xc9982e), 0.95 * Math.max(stamp(d - 0.008, 0.0012), stamp(Math.abs(d - 0.017) - 0.0009, 0.0006) * 0.9));
}

// ---------- Peças ----------

const cyl = (r, h, y0, x, z, sides = 8, r2 = r) => new THREE.CylinderGeometry(r, r2, h, sides, 1).translate(x, y0 + h / 2, z);
const cone = (r, h, y0, x, z, sides = 8) => new THREE.ConeGeometry(r, h, sides, 1).translate(x, y0 + h / 2, z);
const rotX = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -PI / 2); // Z (eixo do cabo) → Y
export let HANDLE = V(0, 0), LEFT_HANDLE = V(0, 0); // eixo do cabo no repouso (absoluto), para os clipes mirarem a haste

/** Punho de shapes.hand(): o direito é girado −90° em X em volta do punho, para a haste ficar na vertical. */
function fist(c, s, region, size, grip) {
  const at = c.J(s > 0 ? 'LeftHand' : 'RightHand'), gs = hand(s, { at, grip, size });
  let handle = gs.handle;
  if (s < 0) {
    for (const g of gs) g.translate(-at.x, -at.y, -at.z).applyQuaternion(rotX).translate(at.x, at.y, at.z);
    handle = handle.clone().sub(at).applyQuaternion(rotX).add(at);
  }
  for (const g of gs) c.part(g, s > 0 ? 'LeftHand' : 'RightHand', region);
  return handle;
}

/** Ombreira: calota inclinada 30° sobre o ombro (osso Arm). */
function pad(side, s, c) {
  const o = c.J(`${side}Arm`).add(V(s * 0.004, 0.006)), rx = 0.108, ry = 0.072, rz = 0.092, tilt = -s * 0.5;
  return surface(16, 5, (u, v) => {
    const th = v * 1.45, q = V(Math.sin(2 * PI * u) * Math.sin(th) * rx, Math.cos(th) * ry - 0.01 * v, Math.cos(2 * PI * u) * Math.sin(th) * rz);
    return q.applyAxisAngle(V(0, 0, 1), tilt).add(o);
  });
}

export default {
  kind: 'hero', rig: { shoulder: 0.24 }, atlas: 512, runSpeed: 5.0, height: 1.97,
  model(c) {
    const ouroTubo = R('OuroTubo', (p, n, uv) => gold(uv), { swatch: 32, lit: false });
    const ouroArgola = R('OuroArgola', (p, n, uv) => gold([uv[1], uv[0]]), { swatch: 32, lit: false });
    const ferro = R('Haste', (p, n) => mul(mix(hex(0x14100e), hex(0x3a3028), 0.5 * sm(n.y + n.x * 0.5, 0.2, 1)), 0.9 + 0.2 * noise(p.y * 50, 3, 4)));
    const skinR = R('Pele', (p, n, uv) => skinP(p));
    const { head, skin: sk } = body(c, {
      width: 1.1, skin: skinR, hands: false, grip: 0.016,
      top: R('Casaco', torsoP, { density: 1 }), arm: R('Manga', armP), leg: R('Calca', legP),
      shoe: { kind: 'boot', r: R('Bota', shoeP) },
      face: { iris: 0x3a2414, brow: { thick: 1.2 }, beard: 'cheia', beardTone: 0x1c1512 },
    });
    c.part(scalp(head, { off: 0.005 }), 'Head', R('Cabelo', (p) => mul(hex(0x17110e), 0.85 + 0.3 * noise(p.x * 90, p.y * 90, p.z * 90))));
    // Punhos: esquerdo fechado no quadril; direito fechado em volta da haste
    LEFT_HANDLE = fist(c, 1, sk, 1.08, 0.014);
    HANDLE = fist(c, -1, sk, 1.08, 0.016);

    // Argolas de ouro nas orelhas
    for (const s of [1, -1]) c.part(new THREE.TorusGeometry(0.0155, 0.0035, 6, 14).translate(s * 0.0985, 1.552, -0.004), 'Head', ouroArgola);

    // Gola alta (Chest): alta atrás e dos lados, baixa na frente (o queixo); forro roxo por dentro; filete de ouro no topo
    const collar = surface(20, 3, (u, v) => {
      const a = 2 * PI * u, top = 1.5 + 0.045 * (0.5 - 0.5 * Math.cos(a)), y = 1.452 + (top - 1.452) * v;
      return V(Math.sin(a) * (0.142 - 0.034 * v), y, Math.cos(a) * (0.093 - 0.005 * v));
    });
    c.part(collar, 'Chest', R('Gola', collarP, { density: 1.5 }));
    c.part(lined(collar), 'Chest', R('GolaForro', linP, { density: 0.7 }));

    // Ombreiras de ouro gravadas (Arm), sem luz pintada
    const padR = R('Ombreira', padP, { lit: false, density: 1.2 });
    for (const [side, s] of [['Left', 1], ['Right', -1]]) c.part(pad(side, s, c), `${side}Arm`, padR);

    // Abas do casaco (Skirt 2×2: frente e costas) até a coxa
    skirt(c, R('Aba', skirtP, { density: 0.8 }), R('AbaForro', linP, { density: 0.5 }), { top: 1.0, bottom: 0.64, r0: 0.176, r1: 0.25, zs: 0.76, flare: 0.8, chains: 2, segs: 2, cols: 24, rows: 6, folds: 6 });
    // Capa longa até os tornozelos (Cape 5×3)
    cape(c, R('Capa', capeP, { density: 0.8 }), R('CapaForro', linP, { density: 0.45 }), { top: 1.46, bottom: 0.1, r0: 0.28, r1: 0.5, span: 1.3, us: [0.1, 0.3, 0.5, 0.7, 0.9], segs: 3, cols: 24, rows: 10, folds: 4 });

    // Tridente: haste preta (de 0,02 a 1,8) com anéis de ouro; cabeça de ouro farpada
    const { x, z } = HANDLE, top = 1.8;
    c.part(cyl(0.0165, top - 0.02, 0.02, x, z, 10), 'RightHand', ferro);
    for (const y of [0.02, 0.5, HANDLE.y - 0.1, HANDLE.y + 0.1, 1.3, top - 0.05]) c.part(cyl(0.021, 0.022, y, x, z, 10), 'RightHand', ouroTubo);
    c.part(cyl(0.026, 0.045, top - 0.04, x, z, 10, 0.02), 'RightHand', ouroTubo); // colar da cabeça
    c.part(cyl(0.011, 0.17, 0, 0, 0, 8).rotateZ(PI / 2).translate(x, top + 0.012, z), 'RightHand', ouroTubo); // travessa
    c.part(cone(0.017, 0.17, top + 0.01, x, z, 10), 'RightHand', ouroTubo); // dente do meio (ponta em 1,98 → ajustada abaixo)
    for (const s of [1, -1]) {
      c.part(cone(0.013, 0.13, top + 0.01, x + s * 0.085, z, 8), 'RightHand', ouroTubo);
      const barb = (px, py, ang) => c.part(cone(0.008, 0.05, 0, 0, 0, 6).rotateZ(ang).translate(px, py, z), 'RightHand', ouroTubo);
      barb(x + s * 0.085 + s * 0.014, top + 0.085, -s * 2.6); // farpa para fora e para baixo, em cada dente lateral
      barb(x + s * 0.014, top + 0.115, -s * 2.6); // e no dente do meio
    }
  },
  clips: (A) => {
    const D2R = PI / 180, H = HANDLE.clone(), LH = LEFT_HANDLE.clone();
    const stance = { // queixo erguido; tridente vertical à direita com o pé da haste a ~7 cm do chão; punho esquerdo no quadril
      Spine: [2, 0, 0], Chest: [-3, 0, 0], Head: [-8, 0, 0],
      LeftUpLeg: [-6, 0, 8], LeftLeg: [10, 0, 0], LeftFoot: [-4, 0, -8], RightUpLeg: [-6, 0, -8], RightLeg: [10, 0, 0], RightFoot: [-4, 0, 8],
      LeftArm: [64, -40, 3], LeftElbow: 89, RightArm: [65, 30, -25], RightElbow: 100,
    };
    const S = A.plant(stance);
    S.RightHand = A.level(S, 'RightHand');
    // Direção da haste (ponta) → Euler da mão direita (a haste é o Y da mão) e da esquerda (o eixo do punho é o Z)
    const aim = (d) => { d = d.clone().normalize(); return [Math.atan2(d.z, d.y) / D2R, 0, Math.asin(-d.x) / D2R]; };
    const qOf = (e) => new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0] * D2R, e[1] * D2R, e[2] * D2R, 'XYZ'));
    const leftAim = (d) => { const e = new THREE.Euler().setFromQuaternion(qOf(aim(d)).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -PI / 2)), 'XYZ'); return [e.x / D2R, e.y / D2R, e.z / D2R]; };
    const clamp = THREE.MathUtils.clamp;
    // Braço `side` até o ponto de repouso `rest` (do osso da mão) chegar em `target`, com a mão na orientação `aimE`: descida de
    // coordenadas em 4 ângulos (ombro xyz e cotovelo), determinística, a partir de `guess`.
    const solve = (pose, side, rest, target, aimE, guess) => {
      const arm = `${side}Arm`, el = `${side}Elbow`, hd = `${side}Hand`, r = side === 'Right';
      const lo = r ? [-180, -100, -20, 0] : [-180, -100, -170, 0], hi = r ? [70, 100, 170, 150] : [70, 100, 20, 150];
      const make = (q) => { const p = { ...pose, [arm]: [q[0], q[1], q[2]], [el]: q[3] }; p[hd] = A.level(p, hd, aimE); return p; };
      const err = (q) => A.at(make(q), hd, rest).distanceTo(target);
      let q = guess, e = Infinity;
      for (const g0 of [guess, ...(r ? [[-60, 0, 30, 40], [-100, 20, 60, 20]] : [[-60, 0, -40, 70], [-20, -30, -100, 40], [-100, -20, -60, 20], [-40, 0, -140, 10]])]) {
        let t0 = g0, e0 = err(g0);
        for (const st of [20, 10, 5, 2, 1, 0.5]) for (let it = 0; it < 60; it++) {
          let moved = false;
          for (let i = 0; i < 4; i++) for (const sg of [1, -1]) {
            const t = t0.slice(); t[i] = clamp(t[i] + sg * st, lo[i], hi[i]);
            const e2 = err(t);
            if (e2 < e0 - 1e-6) { t0 = t; e0 = e2; moved = true; }
          }
          if (!moved) break;
        }
        if (e0 < e) { q = t0; e = e0; }
      }
      if (e > 0.06) console.warn(`marabo: ${side}Hand a ${(e * 100).toFixed(1)} cm do alvo`, target.toArray().map((x) => +x.toFixed(2)));
      return make(q);
    };
    // Chave: pose parcial sobre a stance, haste na direção `dir`, mão direita em `hand` [x, y, z] (opcional), mão esquerda no cabo
    // (grip = [s m acima da direita, chute]) e pés no chão
    const K = (part, dir, { hand, grip } = {}) => {
      let p = A.plant({ ...S, ...part }); // pés no chão antes de mirar as mãos (as metas estão no mundo)
      p.RightHand = A.level(p, 'RightHand', aim(dir));
      if (hand) p = solve(p, 'Right', H, V(...hand), aim(dir), [...p.RightArm, p.RightElbow]);
      if (grip) p = solve(p, 'Left', LH, A.at(p, 'RightHand', H.clone().add(V(0, grip[0], 0))), leftAim(dir), grip[1]);
      return p;
    };
    const crouch = (l, r = l) => ({
      LeftUpLeg: [-l, 0, 6], LeftLeg: [l + Math.min(l, 45), 0, 0], LeftFoot: [-Math.min(l, 45), 0, -8],
      RightUpLeg: [-r, 0, -6], RightLeg: [r + Math.min(r, 45), 0, 0], RightFoot: [-Math.min(r, 45), 0, 8],
    });
    const lunge = { LeftUpLeg: [-28, 0, 6], LeftLeg: [42, 0, 0], LeftFoot: [-14, 0, -8], RightUpLeg: [14, 0, -8], RightLeg: [22, 0, 0], RightFoot: [-30, 0, 8] };
    const dir = (x, y, z) => V(x, y, z);
    const base = { base: S };

    const up = { ...stance, Head: [-12, 0, 0], RightArm: [56, 5, -26], RightElbow: 121 }; // tridente erguido 13 cm, ainda de pé
    up.RightHand = A.level(up, 'RightHand');
    const carry = { RightArm: [-40, 0, 30], RightElbow: 70 };
    carry.RightHand = A.level({ Spine: [7, 0, 0], Chest: [5, 0, 0], ...carry }, 'RightHand', aim(dir(0, 0.7, 0.7))); // haste a 45°, ponta à frente
    const heroBase = A.heroBase({
      stance,
      upright: 'RightHand',
      idle: (t) => ({ // respiração lenta e pesada (os ombros sobem junto); inclina a cabeça
        Chest: [A.osc(t, 2.4, 1.5), 0, 0], LeftShoulder: [0, 0, A.osc(t, 2.4, 1.5)], RightShoulder: [0, 0, -A.osc(t, 2.4, 1.5)],
        Head: [0, 0, A.osc(t, 2.4, 5, 0.25)],
      }),
      run: { cycle: 0.62, stride: 38, lean: 12, bounce: 0.03, swing: 30, carryR: carry }, // corrida pesada, tridente diagonal à frente
      dodge: 'capa',
      arrive: [[2.2, up, 'out'], [2.32, {}, 'in'], [2.5, {}]], // ergue e bate o pé do tridente no chão
      kneel: { RightArm: [-82, 8, 14], RightElbow: 106 }, // ajoelha apoiado no tridente fincado
    });

    // Light1: estocada à frente (RightArm x −80 e Hips y +20 no contato)
    const L1a = K({ RightArm: [70, 10, -28], RightElbow: 115, Hips: [0, -14, 0], Spine: [-4, -10, 0], Chest: [-2, -10, 0], hips: [0, 0, -0.03] }, dir(0, 0.5, 0.85));
    const L1c = K({ ...lunge, RightArm: [-80, 0, 35], RightElbow: 8, Hips: [0, 20, 0], Spine: [8, 10, 0], Chest: [8, 6, 0], hips: [0, 0, 0.1] }, dir(0.05, 0.05, 1));
    const L1f = K({ ...lunge, RightArm: [-62, 0, 38], RightElbow: 14, Hips: [0, 16, 0], Spine: [8, 10, 0], Chest: [6, 6, 0], hips: [0, 0, 0.08] }, dir(0.05, 0.1, 1));
    const L1r = K({ ...crouch(14), RightArm: [-10, 20, 5], RightElbow: 60, Hips: [0, 6, 0], hips: [0, 0, 0.03] }, dir(0, 0.8, 0.6));

    // Light2: varrida horizontal com a haste, da esquerda para a direita (Hips y −35 no contato), as duas mãos
    const L2a = K({ RightArm: [-40, -20, 25], RightElbow: 60, Hips: [0, 30, 0], Spine: [2, 14, 0], Chest: [0, 14, 0], hips: [0, 0, -0.02] }, dir(0.8, 0.1, 0.6), { hand: [0.0, 1.15, 0.32], grip: [-0.2, [-60, 0, -40, 70]] });
    const L2c = K({ ...crouch(16), RightArm: [-55, 10, 25], RightElbow: 25, Hips: [0, -35, 0], Spine: [4, -14, 0], Chest: [2, -14, 0] }, dir(-0.85, 0.05, 0.5), { hand: [-0.02, 1.12, 0.3], grip: [-0.2, [-60, 0, -40, 70]] });
    const L2f = K({ ...crouch(14), RightArm: [-45, 15, 28], RightElbow: 35, Hips: [0, -42, 0], Spine: [4, -16, 0], Chest: [2, -14, 0] }, dir(-0.95, 0.05, 0.3), { hand: [-0.06, 1.1, 0.25], grip: [-0.2, [-60, 0, -40, 70]] });
    const L2r = K({ ...crouch(10), RightArm: [20, 25, 0], RightElbow: 80, Hips: [0, -12, 0] }, dir(-0.2, 0.9, 0.3));

    // Light3: estocada de cima para baixo: o braço sobe (x −160 em 0,06) e crava à frente (Chest x +30 em 0,12)
    const L3a = K({ ...crouch(8), RightArm: [-160, 0, 22], RightElbow: 70, Spine: [-8, -6, 0], Chest: [-6, -6, 0], Head: [-14, 0, 0], hips: [0, 0, -0.03] }, dir(0, 0.8, 0.55));
    const L3c = K({ ...crouch(28), ...{ LeftUpLeg: [-34, 0, 6], LeftLeg: [60, 0, 0], LeftFoot: [-26, 0, -8], RightUpLeg: [10, 0, -8], RightLeg: [30, 0, 0], RightFoot: [-38, 0, 8] }, RightArm: [-75, 0, 32], RightElbow: 14, Spine: [14, 6, 0], Chest: [30, 4, 0], Head: [-26, 0, 0], hips: [0, 0, 0.1] }, dir(0, -0.6, 0.8));
    const L3f = K({ ...crouch(22), RightArm: [-60, 0, 34], RightElbow: 20, Spine: [14, 6, 0], Chest: [24, 4, 0], hips: [0, 0, 0.06] }, dir(0, -0.5, 0.85));
    const L3r = K({ ...crouch(10), RightArm: [0, 15, 0], RightElbow: 70, Chest: [8, 0, 0] }, dir(0, 0.9, 0.3));

    // Heavy: as duas mãos erguem o tridente (Spine x −15 em 0,28) e cravam no chão em agachamento profundo (dy −0,2 em 0,40)
    const Hp = K({ RightArm: [-150, 12, 24], RightElbow: 40, Spine: [-15, 0, 0], Chest: [-8, 0, 0], Head: [-14, 0, 0], hips: [0, 0, -0.04] }, dir(0, 1, 0.15), { hand: [-0.1, 1.8, 0.12], grip: [-0.25, [-165, -10, -25, 40]] });
    const Hc = K({ ...crouch(62), RightArm: [-70, 0, 28], RightElbow: 20, Spine: [20, 0, 0], Chest: [14, 0, 0], Head: [-18, 0, 0], hips: [0, 0, 0.1] }, dir(0, -0.9, 0.45), { hand: [-0.1, 0.95, 0.42], grip: [-0.3, [-60, 0, -35, 40]] });
    const Hs = K({ ...crouch(68), RightArm: [-66, 0, 28], RightElbow: 24, Spine: [22, 0, 0], Chest: [16, 0, 0], Head: [-20, 0, 0], hips: [0, 0, 0.1] }, dir(0, -0.92, 0.4), { hand: [-0.1, 0.85, 0.42], grip: [-0.3, [-60, 0, -35, 40]] });

    // Special "Tridente que atravessa": tridente recolhido alto atrás do ombro, mão esquerda no alvo, corpo de lado (Hips y −70);
    // em 0,30 estocada explosiva (Hips y +10, braço todo à frente, Hips dz +0,3, joelho da frente dobrado); segura até 0,55
    const Sc = K({ ...crouch(10, 20), LeftArm: [-80, -10, -35], LeftElbow: 10, RightArm: [40, 40, -10], RightElbow: 130, Hips: [0, -70, 0], Spine: [4, -10, 0], Chest: [2, -8, 0], Head: [-4, 60, 0], hips: [0, 0, -0.1] }, dir(0.05, 0.12, 1), { hand: [-0.1, 1.5, -0.25] });
    const Sx = K({ LeftUpLeg: [-46, 0, 6], LeftLeg: [66, 0, 0], LeftFoot: [-20, 0, -8], RightUpLeg: [18, 0, -8], RightLeg: [14, 0, 0], RightFoot: [-26, 0, 8], LeftArm: [30, -30, -40], LeftElbow: 40, RightArm: [-85, 0, 30], RightElbow: 4, Hips: [0, 10, 0], Spine: [10, 6, 0], Chest: [10, 4, 0], Head: [-8, 0, 0], hips: [0, 0, 0.3] }, dir(0.03, 0.04, 1));
    const Sh = K({ ...Sx, LeftArm: [34, -30, -42], hips: [0, 0, 0.3] }, dir(0.03, 0.06, 1));

    const out = {
      Light1: A.clip('Light1', A.DUR.Light1, [[0.06, L1a, 'out'], [A.HIT.Light, L1c, 'in'], [0.2, L1f, 'out'], [0.3, L1r], [A.DUR.Light1, S]], base),
      Light2: A.clip('Light2', A.DUR.Light2, [[0.06, L2a, 'out'], [A.HIT.Light, L2c, 'in'], [0.2, L2f, 'out'], [0.3, L2r], [A.DUR.Light2, S]], base),
      Light3: A.clip('Light3', A.DUR.Light3, [[0.06, L3a, 'out'], [A.HIT.Light, L3c, 'in'], [0.2, L3f, 'out'], [0.3, L3r], [A.DUR.Light3, S]], base),
      Heavy: A.clip('Heavy', A.DUR.Heavy, [[0.28, Hp, 'io'], [A.HIT.Heavy, Hc, 'in'], [0.48, Hs, 'out'], [A.DUR.Heavy, S]], base),
      Special: A.clip('Special', A.DUR.Special, [[0.25, Sc, 'io'], [A.HIT.Special, Sx, 'in'], [0.55, Sh, 'lin'], [A.DUR.Special, S]], base),
    };
    return Object.values({ ...heroBase, ...out });
  },
};

