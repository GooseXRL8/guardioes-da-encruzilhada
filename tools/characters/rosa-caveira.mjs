// Rosa Caveira (plano §7): pele 0x8d5f3f com maquiagem de caveira pintada (paint.caveira), corpete preto com painel roxo e amarração,
// saia preta de três camadas (preto, roxo, preto) com renda de rosas tom sobre tom e barra rasgada que deixa ver a anágua roxa,
// cabelo longo preto com coroa de 3 rosas vermelhas e 1 preta, rosas no quadril e no peito, foice na mão direita (haste escura,
// ponteiras de prata, empunhadura com cordão, lâmina de prata com ramo de rosa gravado). Molas: Skirt 8×2 + Hair 3×2 = 22; sem Blink.
// Clipes próprios da F2 (anim.mjs): ceifada, revés, corte ascendente, foice cravada e foice em meia-lua.
import { THREE, V, PI } from '../gen/three.mjs';
import { R, flat } from '../gen/atlas.mjs';
import { body } from '../gen/body.mjs';
import { api } from '../gen/anim.mjs';
import { surface, ellipsoid, scalp, drape, skirt, hand, HEAD } from '../gen/shapes.mjs';
import { fabric, silver, lace, rosePattern, skin, mix, sm, noise, fbm, hex, stamp, INK } from '../gen/paint.mjs';

const { lerp } = THREE.MathUtils;
const SKIN = 0x8d5f3f, D2R = PI / 180;
const fract = (x) => x - Math.floor(x);
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const tri = (x) => Math.abs(fract(x) * 2 - 1); // onda triangular 0..1

// ---------- Pintura ----------

const skinP = (p) => skin(SKIN, p);
const blackF = fabric(0x0b090d, { hi: 0x4a4258, lo: 0x1a0a22 }), purpleF = fabric(0x4b1a6e, { hi: 0x9a62c8, lo: 0x2a0a40 });
const PLUM = hex(0x8a52b8), PURPLE = hex(0x4b1a6e), DEEP = hex(0x2c0f42);

// Corpete: pele no pescoço e nos ombros; painel roxo no meio da frente com ilhoses e cordão cruzado; vivo roxo no decote e na cintura.
const NECK_Y = (p) => 1.42 - 0.05 * sm(p.z, 0, 0.09);
function torsoP(p, n, uv, isl) {
  const ny = NECK_Y(p);
  if (p.y > ny) return skinP(p);
  let c = blackF(p, n, uv, isl);
  const x = Math.abs(p.x);
  if (p.z > 0.02 && p.y > 1.04 && p.y < 1.4) {
    const w = 0.052 + 0.014 * sm(p.y, 1.22, 1.34), e = x - w;
    c = mix(c, purpleF(p, n, uv, isl), 1 - sm(e, -0.0012, 0.0012));
    if (e < 0) {
      const k = Math.round((p.y - 1.06) / 0.026), ey = 1.06 + k * 0.026;
      c = mix(c, hex(0x120618), stamp(Math.hypot(x - w + 0.012, p.y - ey) - 0.0028, 0.0009) * (k >= 0 && ey < 1.36 ? 1 : 0)); // ilhós
      const d = Math.abs(fract((p.y + (p.x > 0 ? x : -x) * 0.8) / 0.052) - 0.5) * 0.052;
      c = mix(c, hex(0x14081c), 0.75 * stamp(d - 0.0013, 0.0006) * (1 - sm(x, w - 0.02, w - 0.012))); // cordão cruzado
    }
    c = mix(c, PLUM, stamp(Math.abs(e) - 0.0012, 0.0007)); // vivo
  }
  c = mix(c, PLUM, 0.9 * stamp(Math.abs(p.y - (ny - 0.005)) - 0.0016, 0.0007)); // vivo do decote
  if (p.y < 1.07) c = mix(c, mul(c, 0.7), sm(1.07 - p.y, 0, 0.02));
  return c;
}

// Manga curta preta com vivo roxo; resto da pele. d = distância desde o peito (uv0·Lv no braço).
function armP(p, n, uv, isl) {
  const d = uv[1] * isl.Lv;
  if (d > 0.27) return skinP(p);
  return mix(blackF(p, n, uv, isl), PLUM, 0.9 * stamp(Math.abs(d - 0.255) - 0.0035, 0.0012));
}

// Saia: três camadas (preto, roxo, preto), renda de rosas tom sobre tom nas pretas, babado e renda na barra de cada camada;
// na última, a barra rasgada em zigue-zague deixa ver a anágua roxa com renda preta.
const TOP = 1.05, BOT = 0.1, TIERS = 3, ZS = 0.85;
const tierOf = (p) => Math.min(TIERS - 1, Math.max(0, Math.floor(((TOP - p.y) / (TOP - BOT)) * TIERS)));
const hemY = (p, t) => { const a = Math.atan2(p.x, p.z / ZS), vt = (t + 1) / TIERS; return lerp(TOP, BOT, vt) + 0.015 * vt * Math.sin(5 * a); };
function skirtP(p, n, uv, isl) {
  const t = tierOf(p), vt = (t + 1) / TIERS, r = lerp(0.142, 0.46, vt ** 0.6) * 0.92, N = Math.round((2 * PI * r) / 0.06), per = (2 * PI * r) / N;
  const a = Math.atan2(p.x, p.z / ZS), s = a * r, hem = hemY(p, t), d = p.y - hem;
  let c = (t === 1 ? purpleF : blackF)(p, n, uv, isl);
  if (t !== 1) c = rosePattern(c, s, p.y, { per: 0.13, r: 0.03, rose: t === 0 ? 0x2c2238 : 0x35263f, leaf: 0x18121e });
  const l = lace(s, d, per) * (d > -0.005 ? 1 : 0);
  if (t === 2) {
    const cut = hem + 0.014 + 0.05 * tri(s / 0.07);
    if (p.y < cut) { // anágua roxa à mostra sob a barra rasgada
      c = mix(purpleF(p, n, uv, isl), DEEP, 0.4);
      c = mix(c, INK, 0.9 * lace(s, d, per) * (d > -0.005 ? 1 : 0));
    }
    c = mix(c, PLUM, 0.8 * stamp(p.y - cut - 0.0025, 0.0012) * (1 - stamp(p.y - cut + 0.003, 0.001))); // fio da barra
  } else c = mix(c, t === 0 ? PLUM : INK, 0.9 * l);
  if (t > 0) c = mix(c, mul(c, 0.7), 0.5 * stamp(Math.abs(p.y - lerp(TOP, BOT, t / TIERS)) - 0.004, 0.002));
  return c;
}
const hairP = (p, n) => mix(hex(0x0a0708), hex(0x34203f), 0.35 * fbm(p, 90) + 0.3 * Math.max(0, Math.sin(Math.atan2(p.x, p.z) * 14 + p.y * 18)) * (n && n.z < 0 ? 1 : 0.3));
const roseP = (a, b) => (p, n) => mix(hex(a), hex(b), 0.6 * sm(Math.sin(Math.atan2(p.x - 0.08, p.z) * 5 + p.y * 160), -0.2, 0.9) + 0.2 * (1 - Math.max(0, n.y)));
const redR = R('RosaV', roseP(0xc4101e, 0x5a0810), { density: 0.8 }), blackR = R('RosaP', roseP(0x1a1418, 0x050405), { density: 0.8 });
const leafR = R('Folha', (p) => mix(hex(0x1d5a24), hex(0x33793a), 0.5 * noise(p.x * 140, p.z * 140, 2)), { density: 0.5 });
const silverR = R('Prata', (p, n, uv) => silver(uv), { swatch: 16, lit: false });

// ---------- Peças ----------

/** Rosa: miolo e duas pétalas em ellipsoids, com duas folhas; em c (absoluto), no osso `bone`; `out` aponta para fora do corpo. */
function rose(c, at, bone, region, k = 1) {
  c.part(ellipsoid(at, [0.021 * k, 0.019 * k, 0.014 * k], 7, 5), bone, region);
  for (const [dx, dy, dz, q] of [[0.008, 0.006, 0.004, 0.8], [-0.009, -0.005, 0.003, 0.7]]) c.part(ellipsoid(at.clone().add(V(dx * k, dy * k, dz * k)), [0.014 * q * k, 0.014 * q * k, 0.011 * k], 5, 4), bone, region);
  for (const s of [1, -1]) c.part(ellipsoid(at.clone().add(V(0.016 * k * s, -0.016 * k, -0.004 * k)), [0.007 * k, 0.02 * k, 0.01 * k], 5, 4).rotateZ(0.7 * s), bone, leafR);
}
/** Ponto na superfície do couro cabeludo (ellipsoid da cabeça), em direção d, 1,2 cm para fora. */
const onHead = (x, y, z) => { const d = V(x, y, z).normalize(); return HEAD.clone().add(V(d.x * 0.0945, d.y * 0.1155, d.z * 0.09975)).addScaledVector(d, 0.012); };

// Foice: haste em y (de y0 a YT) por (hx, hz), no repouso; lâmina em crescente que sai da ponta para −X (fora, à direita) e cai.
const YT = 1.9, RB = 0.62, PHI = 1.15, W0 = 0.085, TH = 0.008;
const ptBlade = (hx, hz, yB) => (u, v) => {
  const phi = v * PHI, w = W0 * (1 - v ** 1.5), th = 2 * PI * u, t = 0.5 - 0.5 * Math.cos(th), r = RB - w * t;
  return V(hx - r * Math.sin(phi), yB - RB + r * Math.cos(phi), hz + TH * Math.sin(th) * (1 - 0.6 * t) * (1 - v ** 1.2));
};
// Lâmina de prata com ramo de rosa gravado (haste ondulada, rosa de espiral e folhas), no uv da lâmina: uv[0] em volta, uv[1] ao longo.
function bladeP(p, n, uv, isl) {
  const t = 0.5 - 0.5 * Math.cos(2 * PI * uv[0]), y = uv[1] * isl.Lv;
  let c = silver(uv, n);
  if (t > 0.12 && t < 0.9 && uv[1] > 0.06 && uv[1] < 0.9) {
    const x = (t - 0.5) * 0.05, stem = Math.abs(x - 0.007 * Math.sin(y * 34)) - 0.0011;
    let m = stamp(stem, 0.0006) * sm(0.5 - y, 0, 0.04);
    const ry = 0.12, rr = Math.hypot(x, y - ry), ang = Math.atan2(y - ry, x);
    m = Math.max(m, stamp(rr - 0.0125, 0.0007) * (0.4 + 0.6 * stamp(Math.abs(fract(rr / 0.0036 - ang / (2 * PI)) - 0.5) * 0.0036 - 0.0008, 0.0005)));
    for (const k of [1, 2, 3]) { const ly = ry + 0.06 * k, sd = k & 1 ? 1 : -1; m = Math.max(m, stamp(Math.hypot((x - sd * 0.011) / 0.7, y - ly) - 0.008, 0.0007)); }
    c = mix(c, mul(c, 0.32), 0.85 * m);
  }
  return c;
}
const shaftP = (hx, hz, hy) => (p, n) => {
  const d = Math.abs(p.y - hy);
  let c = mix(hex(0x140d09), hex(0x2c1c12), noise(p.y * 60, Math.atan2(p.x - hx, p.z - hz) * 2, 3));
  if (d < 0.15) { // empunhadura: cordão marfim em espiral, pontas roxas
    const f = fract(p.y / 0.011 + Math.atan2(p.x - hx, p.z - hz) / (2 * PI));
    c = mix(c, mix(hex(0xd8cfbd), hex(0x8a7f6c), 0.5 * noise(p.y * 90, 1, 2)), (1 - sm(Math.abs(f - 0.5), 0.3, 0.42)) * (1 - sm(d, 0.13, 0.15)));
    c = mix(c, PLUM, 0.9 * stamp(Math.abs(d - 0.147) - 0.004, 0.0015));
  }
  return c;
};

// Fecha no punho (shapes.hand com grip). O direito é girado −90° em X em volta do punho: a haste (Z do cabo) vira Y.
const rotX = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -PI / 2);
export let HANDLE = V(0, 0), LEFT_HANDLE = V(0, 0);
function fist(c, s, region, grip) {
  const at = c.J(s > 0 ? 'LeftHand' : 'RightHand'), gs = hand(s, { at, grip, size: 0.9 });
  let handle = gs.handle;
  if (s < 0) {
    for (const g of gs) g.translate(-at.x, -at.y, -at.z).applyQuaternion(rotX).translate(at.x, at.y, at.z);
    handle = handle.clone().sub(at).applyQuaternion(rotX).add(at);
  }
  for (const g of gs) c.part(g, s > 0 ? 'LeftHand' : 'RightHand', region);
  return handle;
}

// Base: foice fincada na vertical à direita, leve inclinação à frente, cabeça inclinada, mão esquerda no quadril.
const STANCE = {
  Spine: [6, 0, 0], Chest: [2, 0, 0], Head: [4, 0, 9],
  LeftUpLeg: [-6, 0, 4], LeftLeg: [10, 0, 0], LeftFoot: [-4, 0, -4], RightUpLeg: [-2, 0, -4], RightLeg: [4, 0, 0], RightFoot: [-2, 0, 4],
  LeftArm: [58, -39, 4], LeftElbow: 90, RightArm: [60, 23, -22], RightElbow: 91,
};

export default {
  kind: 'hero', rig: { shoulder: 0.185 }, atlas: 512, runSpeed: 5.4, height: 1.902,
  model(c) {
    const { head, skin: skinR, handle } = body(c, {
      female: true, skin: SKIN, heel: 0.05, blink: false, hands: false, top: R('Tronco', torsoP), arm: R('Braco', armP), leg: R('Perna', skinP, { density: 0.6 }),
      shoe: { kind: 'heel', r: R('Sapato', flat(0x0b0a0c)) },
      face: { caveira: true, eye: { iris: 0x3a2414 } },
    });
    void handle;
    LEFT_HANDLE = fist(c, 1, skinR, 0.014);
    HANDLE = fist(c, -1, skinR, 0.015);

    // Cabelo preto longo (couro cabeludo + lençol que desce até as omoplatas)
    c.part(scalp(head, { front: 0.15, side: 0.34, back: 0.75 }), 'Head', R('Cabelo', hairP));
    drape(c, R('CabeloLongo', hairP), R('CabeloForro', flat(0x120c14), { density: 0.5 }), { bottom: 1.15, r1: 0.16, folds: 2.5, wave: 0.012, locks: 7, pow: 1.1 });
    // Saia de três camadas, babado na linha de cada uma
    skirt(c, R('Saia', skirtP), R('SaiaForro', flat(0x1c0a28), { density: 0.5 }), { top: TOP, bottom: BOT, chains: 8, tiers: TIERS, ruffle: 0.03, flare: 0.6, zs: ZS });

    // Coroa de rosas (3 vermelhas, 1 preta) e rosas no quadril e no peito
    rose(c, onHead(0.5, 0.85, 0.25), 'Head', redR);
    rose(c, onHead(0.85, 0.45, 0.2), 'Head', redR);
    rose(c, onHead(0.15, 0.97, -0.1), 'Head', redR, 0.9);
    rose(c, onHead(0.9, 0.2, -0.35), 'Head', blackR, 0.9);
    rose(c, V(-0.105, 1.03, 0.115), 'Hips', redR);
    rose(c, V(0.075, 1.345, 0.108), 'Chest', redR, 0.9);

    // Foice: o pé da haste a 3 cm do chão com a stance (a mão na stance fica no giro do repouso)
    const A = api(c), St = A.plant(STANCE);
    St.RightHand = A.level(St, 'RightHand');
    const hs = A.at(St, 'RightHand', HANDLE), { x: hx, y: hy, z: hz } = HANDLE, y0 = Math.max(0.02, hy - (hs.y - 0.03)), yB = YT - 0.09;
    c.part(new THREE.CylinderGeometry(0.0165, 0.0165, YT - y0 - 0.02, 8, 1).translate(hx, (y0 + YT - 0.02) / 2, hz), 'RightHand', R('Cabo', shaftP(hx, hz, hy), { density: 0.7 }));
    c.part(new THREE.CylinderGeometry(0.0185, 0.012, 0.09, 8, 1).translate(hx, y0 + 0.045, hz), 'RightHand', silverR); // ponteira de baixo
    c.part(new THREE.CylinderGeometry(0.021, 0.021, 0.025, 8, 1).translate(hx, YT - 0.105, hz), 'RightHand', silverR); // colar sob a lâmina
    c.part(new THREE.ConeGeometry(0.016, 0.06, 8, 1).translate(hx, YT - 0.03, hz), 'RightHand', silverR); // ponta da haste
    c.part(surface(8, 16, ptBlade(hx, hz, yB)), 'RightHand', R('Lamina', bladeP, { density: 0.9, lit: false }));
  },
  clips: (A) => {
    const H = HANDLE.clone(), LH = LEFT_HANDLE.clone(), { plant, level, at, clip, DUR, osc } = A;
    const S = plant(STANCE);
    S.RightHand = level(S, 'RightHand');
    const base = { base: S };

    // Orientação da mão direita: Y local = haste (ponta na direção ds), −X local = direção da lâmina (db, ortogonalizada).
    const eul = (q) => { const e = new THREE.Euler().setFromQuaternion(q, 'XYZ'); return [e.x / D2R, e.y / D2R, e.z / D2R]; };
    const orient = (ds, db) => {
      const y = ds.clone().normalize(), x = db.clone().addScaledVector(y, -db.dot(y)).normalize().negate(), z = new THREE.Vector3().crossVectors(x, y);
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    };
    const clamp = THREE.MathUtils.clamp;
    // Braço `side` até o ponto de repouso `rest` do osso da mão chegar em `target`, mão na orientação `aimE` (busca local em 4 ângulos)
    const solve = (pose, side, rest, target, aimE, guess) => {
      const arm = `${side}Arm`, el = `${side}Elbow`, hd = `${side}Hand`, r = side === 'Right';
      const lo = r ? [-180, -100, -20, 0] : [-180, -100, -170, 0], hi = r ? [70, 100, 170, 150] : [70, 100, 20, 150];
      const make = (q) => { const p = { ...pose, [arm]: [q[0], q[1], q[2]], [el]: q[3] }; p[hd] = level(p, hd, aimE); return p; };
      const err = (q) => at(make(q), hd, rest).distanceTo(target);
      let q = guess, e = Infinity;
      for (const g0 of [guess, ...(r ? [[-60, 0, 30, 40], [-100, 20, 60, 20], [20, 20, 10, 60]] : [[-60, 0, -40, 70], [-20, -30, -100, 40], [-100, -20, -60, 20], [-40, 0, -140, 10]])]) {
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
      if (e > 0.06) console.warn(`rosa-caveira: ${side}Hand a ${(e * 100).toFixed(1)} cm do alvo`, target.toArray().map((x) => +x.toFixed(2)));
      return make(q);
    };
    // Chave: pose parcial sobre a stance. ds = direção da ponta da haste, db = direção da lâmina (ambas no referencial do corpo;
    // giram com Hips/Spine/Chest y). hand = [dx, dy, dz] do punho direito ao ombro direito; grip = metros abaixo da direita onde a esquerda segura.
    const K = (part, ds, db, { hand: hd, grip, jump = 0, toe } = {}) => {
      const yaw = [part.Hips, part.Spine, part.Chest].reduce((a, e) => a + (e?.[1] ?? 0), 0) * D2R;
      const w = (v) => new THREE.Vector3(...v).applyAxisAngle(V(0, 1, 0), yaw);
      const q = orient(w(ds), w(db)), e = eul(q);
      let p = plant({ ...S, ...part }, toe);
      p.hips = [p.hips[0], p.hips[1] + jump, p.hips[2]];
      p.RightHand = level(p, 'RightHand', e);
      if (hd) p = solve(p, 'Right', H, at(p, 'RightArm').add(w(hd)), e, [...p.RightArm, p.RightElbow]);
      if (grip != null) {
        const eL = eul(q.clone().multiply(rotX));
        p = solve(p, 'Left', LH, at(p, 'RightHand', H.clone().add(V(0, -grip, 0))), eL, [-60, 0, -40, 70]);
      }
      return p;
    };
    const lunge = (l, wide = 5) => ({ LeftUpLeg: [-l, 0, wide], LeftLeg: [l * 1.2, 0, 0], LeftFoot: [-l * 0.2, 0, 0], RightUpLeg: [l * 0.3, 0, -wide], RightLeg: [l * 0.3, 0, 0] });
    const crouch = (l, wide = 8) => ({
      LeftUpLeg: [-l, 0, wide], LeftLeg: [l + Math.min(l, 45), 0, 0], LeftFoot: [-Math.min(l, 45), 0, 0],
      RightUpLeg: [-l, 0, -wide], RightLeg: [l + Math.min(l, 45), 0, 0], RightFoot: [-Math.min(l, 45), 0, 0],
    });
    const N = (x, y, z) => V(x, y, z);

    // ---- Clipes-base (heroBase) ----
    const up = { ...STANCE, RightArm: [59, 0, -25], RightElbow: 119 }; // foice erguida 13 cm, ainda de pé
    up.RightHand = level(up, 'RightHand');
    const carry = { RightArm: [-35, 0, 35], RightElbow: 60 };
    carry.RightHand = level({ Spine: [8, 0, 0], Chest: [6, 0, 0], ...carry }, 'RightHand', [41, -90, 0]); // haste diagonal, lâmina para trás
    const hb = A.heroBase({
      stance: STANCE,
      upright: 'RightHand', // mão no giro do repouso: a foice fica de pé
      idle: (t) => ({ Chest: [osc(t, 2.4, 1), 0, 0], Head: [0, 0, osc(t, 2.4, 7, 0.25)] }), // respiração lenta; a cabeça muda de inclinação
      run: { cycle: 0.58, stride: 38, lean: 14, swing: 32, carryR: carry }, // foice diagonal, corpo inclinado
      dodge: 'giro',
      arrive: [[2.2, up, 'out'], [2.32, {}, 'in'], [2.5, { Head: [4, 0, 16] }]], // finca a foice e inclina a cabeça
      kneel: { RightArm: [-82, 4, 11], RightElbow: 104 }, // ajoelha apoiada na foice fincada
    });

    // ---- Golpes próprios ----
    const o = { ...base };
    // Light1: ceifada horizontal da direita para a esquerda (quadril −35° → +30° no contato 0,12 → +42°)
    const L1 = clip('Light1', DUR.Light1, [
      [0.06, K({ Hips: [0, -35, 0], Chest: [0, -12, 0], Head: [-3, 24, 0], ...lunge(4), hips: [0, 0, -0.02] }, N(-0.85, 0.35, -0.4), N(-0.4, 0, 0.85), { hand: [-0.15, -0.2, -0.22] }), 'out'],
      [0.12, K({ Hips: [0, 30, 0], Chest: [4, 10, 0], Head: [-3, -22, 0], ...lunge(14), hips: [0, 0, 0.05] }, N(0.55, 0.1, 0.83), N(0.83, 0, -0.55), { hand: [0.0, -0.18, 0.44] }), 'in'],
      [0.2, K({ Hips: [0, 42, 0], Chest: [4, 12, 0], Head: [-3, -28, 0], ...lunge(14), hips: [0, 0, 0.05] }, N(0.95, 0.1, 0.3), N(0.3, 0, -0.95), { hand: [0.2, -0.16, 0.38] }), 'out'],
      [0.3, K({ Hips: [0, 12, 0], ...lunge(4) }, N(0.3, 0.9, 0.3), N(-1, 0, 0), {}), 'io'],
      [DUR.Light1, S],
    ], o);
    // Light2: revés com a haste (quadril +35° → −32° no contato), a lâmina vem atrás
    const L2 = clip('Light2', DUR.Light2, [
      [0.06, K({ Hips: [0, 35, 0], Chest: [0, 12, 0], Head: [-3, -22, 0], ...lunge(4), hips: [0, 0, -0.02] }, N(0.85, 0.1, 0.5), N(0.5, 0, -0.85), { hand: [0.1, -0.2, 0.36] }), 'out'],
      [0.12, K({ Hips: [0, -32, 0], Chest: [4, -10, 0], Head: [-3, 22, 0], ...lunge(14), hips: [0, 0, 0.05] }, N(-0.55, 0.1, 0.83), N(0.83, 0, 0.55), { hand: [-0.1, -0.18, 0.44] }), 'in'],
      [0.2, K({ Hips: [0, -45, 0], Chest: [4, -12, 0], Head: [-3, 28, 0], ...lunge(14), hips: [0, 0, 0.05] }, N(-0.95, 0.1, 0.3), N(0.3, 0, 0.95), { hand: [-0.25, -0.15, 0.34] }), 'out'],
      [0.3, K({ Hips: [0, -12, 0], ...lunge(4) }, N(-0.3, 0.9, 0.3), N(-1, 0, 0), {}), 'io'],
      [DUR.Light2, S],
    ], o);
    // Light3: corte vertical de baixo para cima com pulinho (a ponta sobe da frente do chão até o alto)
    const L3 = clip('Light3', DUR.Light3, [
      [0.06, K({ Chest: [10, 0, 0], Head: [-4, 0, 0], ...crouch(24, 8), hips: [0, 0, 0.02] }, N(0.05, -0.72, 0.69), N(0, 0.69, 0.72), { hand: [-0.08, -0.38, 0.2] }), 'out'],
      [0.12, K({ Chest: [-6, 0, 0], Head: [-2, 0, 0], ...lunge(10, 6) }, N(0, 0.75, 0.66), N(0, 0.66, -0.75), { hand: [-0.08, 0.08, 0.5], jump: 0.1, toe: 0.16 }), 'in'],
      [0.2, K({ Chest: [-8, 0, 0], Head: [-2, 0, 0], ...lunge(10, 6) }, N(0, 0.95, 0.3), N(0, 0.3, -0.95), { hand: [-0.08, 0.28, 0.36], jump: 0.04 }), 'out'],
      [0.3, K({ Chest: [4, 0, 0], ...lunge(4) }, N(0, 1, 0.1), N(-1, 0, 0), {}), 'io'],
      [DUR.Light3, S],
    ], o);
    // Heavy: sobe com as duas mãos (0,28), cravada no chão em 0,40 (Chest +40, quadril 15 cm mais baixo)
    const Hu1 = K({ Chest: [-4, 0, 0], ...lunge(6, 6) }, N(0, 0.55, -0.83), N(0, -0.83, 0.55), { hand: [0.1, 0.05, 0.32], grip: 0.22 });
    const Hu = K({ Chest: [-14, 0, 0], Head: [-10, 0, 0], ...lunge(6, 6) }, N(0, 0.8, -0.6), N(0, -0.6, -0.8), { hand: [0.12, 0.34, 0.14], grip: 0.22, toe: 0.12 });
    const Hc = K({ Chest: [40, 0, 0], Head: [-14, 0, 0], ...crouch(22, 10) }, N(0, -0.95, 0.3), N(0, 0.3, 0.95), { hand: [0.08, -0.38, 0.3], grip: 0.25 });
    const Hs = K({ Chest: [36, 0, 0], Head: [-12, 0, 0], ...crouch(26, 10) }, N(0, -0.95, 0.3), N(0, 0.3, 0.95), { hand: [0.08, -0.4, 0.3], grip: 0.25 });
    const Hv = clip('Heavy', DUR.Heavy, [[0.14, Hu1, 'io'], [0.28, Hu, 'io'], [0.4, Hc, 'in'], [0.48, Hs, 'out'], [DUR.Heavy, S]], o);
    // Special "Foice em meia-lua": sobre o ombro direito, quadril −80° (0,25); varrida até +80° com contato em 0,30 (lâmina no centro);
    // sobre o ombro esquerdo, quadril +100° (0,45); segura até ~0,55
    const Sa = K({ Hips: [0, -80, 0], Chest: [0, -6, 0], Head: [-2, 40, 0], ...crouch(14, 10) }, N(-0.5, 0.65, -0.55), N(-0.55, 0, 0.5), { hand: [0.06, -0.1, 0.24], grip: 0.22 });
    const Sx = K({ Hips: [0, -10, 0], Chest: [2, -8, 0], Head: [-2, 10, 0], ...crouch(14, 10) }, N(0.3, 0.1, 0.95), N(0.95, 0, -0.3), { hand: [0.06, -0.08, 0.4], grip: 0.22 });
    const Sy = K({ Hips: [0, 70, 0], Chest: [2, 8, 0], Head: [-2, -20, 0], ...crouch(14, 10) }, N(0.9, 0.1, 0.4), N(0.4, 0, -0.9), { hand: [0.2, -0.1, 0.34], grip: 0.22 });
    const Sz = K({ Hips: [0, 100, 0], Chest: [0, 6, 0], Head: [-2, -40, 0], ...crouch(14, 10) }, N(0.45, 0.75, -0.45), N(0.55, 0, 0.5), { hand: [0.24, -0.2, 0.22], grip: 0.22 });
    const SP = clip('Special', DUR.Special, [
      [0.25, Sa, 'io'], [0.3, Sx, 'in'], [0.38, Sy, 'out'], [0.45, Sz, 'io'], [0.55, Sz, 'hold'], [DUR.Special, S, 'out'],
    ], o);

    const own = new Set(['Light1', 'Light2', 'Light3', 'Heavy', 'Special']);
    return [...Object.values(hb).filter((k) => !own.has(k.name)), L1, L2, L3, Hv, SP];
  },
};
