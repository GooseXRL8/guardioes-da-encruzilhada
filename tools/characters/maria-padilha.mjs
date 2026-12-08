// Maria Padilha (plano §7): corpete vermelho com decote ombro a ombro em renda preta e amarração pintada, saia longa rodada em
// três camadas (vermelho, preto, vermelho) com babados e renda preta nas barras, cabelo preto longo ondulado, rosa atrás da orelha
// esquerda, argolas, gargantilha com pingente e pulseiras de ouro, salto vermelho e leque fechado preto e vermelho na mão direita.
// Molas: Skirt 8×2 + Hair 3×2 = 22. Clipes próprios da F2 (anim.mjs): cortes de leque, empurrão com as palmas, rodopio e leque de pétalas.
import { THREE, V, PI } from '../gen/three.mjs';
import { R, flat } from '../gen/atlas.mjs';
import { body } from '../gen/body.mjs';
import { surface, ellipsoid, scalp, drape, skirt, g1 } from '../gen/shapes.mjs';
import { fabric, gold, lace, stitch, skin, mix, sm, noise, fbm, hex, INK } from '../gen/paint.mjs';

const { lerp } = THREE.MathUtils;
const SKIN = 0x8d5f3f, RED = 0x9e0f1a, RED_H = hex(0x9e0f1a), BLACK = hex(0x0e0a0d);
let WRIST_L, WRIST_R;
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------- Pintura ----------

const skinP = (p) => skin(SKIN, p);
// Cetim vermelho: trama fina, brilho frio nas dobras e sombra quente (fabric()).
const satin = fabric(RED, { hi: 0xd85a64, lo: 0x4a0710 });
const blackSilk = fabric(0x0e0a0d, { hi: 0x4a4458, lo: 0x050304 });

// Corpete: pele no pescoço e nos ombros; faixa de renda preta (tule + festões) do peito ao decote, ombro a ombro (frente e costas);
// amarração pintada no meio da frente (ilhoses e cordão cruzado); cós escuro sob a saia.
const NECK_Y = (p) => 1.42 - 0.05 * sm(p.z, 0, 0.09);
const LACE_Y = 1.3;
function torsoP(p, n, uv, isl) {
  const ny = NECK_Y(p);
  if (p.y > ny) return skinP(p);
  if (p.y > LACE_Y - 0.004) { // renda sobre a pele (a pele aparece pelo tule)
    const s = skinP(p), l = Math.max(lace(p.x, p.y - LACE_Y), lace(p.x + 0.03, p.y - LACE_Y - 0.06));
    return mix(mix(s, INK, 0.38), INK, 0.9 * l);
  }
  let c = satin(p, n, uv, isl);
  const front = p.z > 0.02;
  if (front && p.y > 1.07) {
    const x = Math.abs(p.x), yy = (p.y - 1.07) / 0.022; // ilhoses a cada 2,2 cm
    const k = Math.round(yy), ey = 1.07 + k * 0.022;
    if (k >= 0 && ey < 1.29) {
      c = mix(c, hex(0x2a0508), 1 - sm(Math.hypot(x - 0.014, p.y - ey), 0.0022, 0.0034)); // ilhós
      if (x < 0.017) c = mix(c, hex(0x120608), 0.8 * (1 - sm(Math.abs(Math.abs(((p.y - 1.07 + (p.x > 0 ? 1 : -1) * x * 0.9) % 0.044) - 0.022) - 0.011), 0.0012, 0.0024))); // cordão cruzado
    }
    c = mix(c, mul(c, 0.78), 0.6 * g1(x - 0.016, 0.0018)); // sulco da amarração
  }
  if (p.y < 1.07) c = mix(c, mul(c, 0.8), sm(1.07 - p.y, 0, 0.02)); // cós
  return c;
}

// Saia: três camadas (vermelho, preto, vermelho); renda preta (preta sobre o vermelho, vinho sobre o preto) perto de cada barra.
const TOP = 1.05, BOT = 0.12, TIERS = 3, ZS = 0.85;
const tierOf = (p) => { const v = (TOP - p.y) / (TOP - BOT); return Math.min(TIERS - 1, Math.max(0, Math.floor(v * TIERS))); };
const hemY = (p, t) => { const a = Math.atan2(p.x, p.z / ZS), vt = (t + 1) / TIERS; return lerp(TOP, BOT, vt) + 0.015 * vt * Math.sin(5 * a); };
function skirtP(p, n, uv, isl) {
  const t = tierOf(p), dark = t === 1, base = dark ? blackSilk : satin;
  let c = base(p, n, uv, isl);
  const vt = (t + 1) / TIERS, r = lerp(0.142, 0.46, vt ** 0.6) * 0.92, N = Math.round((2 * PI * r) / 0.06), per = (2 * PI * r) / N;
  const a = Math.atan2(p.x, p.z / ZS), d = p.y - hemY(p, t);
  const l = lace(a * r, d, per) * (d > -0.005 ? 1 : 0);
  c = mix(c, dark ? hex(0x7a0c16) : BLACK, 0.9 * l);
  const top = lerp(TOP, BOT, t / TIERS); // costura onde a camada começa (pesponto dourado fosco)
  if (t > 0) c = mix(c, mul(c, 0.7), 0.5 * g1(p.y - top, 0.004));
  return c;
}
const hairP = (p, n) => mix(hex(0x0d0907), hex(0x3a2a26), 0.45 * fbm(p, 90) + 0.35 * g1(Math.sin(Math.atan2(p.x, p.z) * 14 + p.y * 18), 0.18) * (n && n.z < 0 ? 1 : 0.3));
const goldR = R('Ouro', (c, n, uv) => gold([uv[1], uv[0]]), { swatch: 16, lit: false });
const roseR = R('Rosa', (p, n, uv) => mix(hex(0xc4101e), hex(0x6a0a12), 0.6 * sm(Math.sin(Math.atan2(p.x - 0.087, p.z) * 5 + p.y * 160), -0.2, 0.9)), { density: 0.7 });
const leafR = R('Folha', (p) => mix(hex(0x1d5a24), hex(0x33793a), 0.5 * noise(p.x * 140, p.z * 140, 2)), { density: 0.5 });
const fanP = (hz) => (p) => {
  const z = p.z - hz, rib = sm(Math.sin(Math.atan2(p.y, p.x) * 24), -0.2, 0.2);
  let c = mix(hex(0x0f0a0c), hex(0x2a2226), 0.5 * noise(p.x * 400, p.y * 400, 1));
  if (z > 0.05 && z < 0.2) c = mix(c, mix(hex(0xb0121b), hex(0x6a0c12), 0.5 * rib), 0.9 * sm(z, 0.05, 0.055)); // papel vermelho entre as varetas
  return mix(c, hex(0xd4a63a), 0.9 * (1 - sm(Math.abs(z - 0.018), 0.0035, 0.005))); // pino de ouro
};

// ---------- Peças ----------

/** Aro de ouro no ponto c, em torno do eixo ax, no osso do chamador. */
const ring = (c, ax, r, tube = 0.004) => {
  const g = new THREE.TorusGeometry(r, tube, 5, 14);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), ax.clone().normalize()));
  return g.translate(c.x, c.y, c.z);
};

export default {
  kind: 'hero', rig: { shoulder: 0.185 }, atlas: 512, runSpeed: 6.3, height: 1.728,
  clips: (A) => {
    const stance = { // contrapposto (peso na direita), mão esquerda no quadril, leque erguido junto ao ombro direito
      Hips: [0, 0, -4], Chest: [0, 0, 4], Head: [-2, 0, -2],
      LeftUpLeg: [-12, 0, -2], LeftLeg: [20, 0, 0], LeftFoot: [-8, 0, 0], RightUpLeg: [2, 0, -2], RightLeg: [3, 0, 0], RightFoot: [-5, 0, 6],
      LeftArm: [60, -41, 2], LeftElbow: 92, RightArm: [-16, -9, 9], RightElbow: 151,
    };
    const s = (t) => A.osc(t, 2.4, 1);
    const base = A.heroBase({
      stance,
      idle: (t) => ({ Hips: [0, 0, 4 * s(t)], Chest: [0, 0, -3 * s(t)], LeftUpLeg: [0, 0, -4 * s(t)], RightUpLeg: [0, 0, -4 * s(t)] }), // balanço lento do quadril
      run: { cycle: 0.54, stride: 41, lean: 6, swing: 30, carryL: { LeftArm: [10, 0, -30], LeftElbow: 25 } }, // graciosa; a esquerda segura a saia
      dodge: 'giro',
      arrive: [[2.1, { RightArm: [-55, -15, 25], RightElbow: 80, Head: [2, 0, 0] }, 'out'], [2.4, { RightArm: [-70, -20, 20], RightElbow: 15, Head: [-10, 0, -2] }, 'out'], [2.5, { RightArm: [-70, -20, 20], RightElbow: 15, Head: [-10, 0, -2] }]], // abre o leque à frente e ergue o queixo
    });
    const { plant, clip, DUR } = A;
    const S = plant(stance), opt = { base: S };
    const P = (d, { dx = 0, dy = 0, dz = 0 } = {}) => { const p = plant({ ...stance, ...d }); return { ...p, hips: [p.hips[0] + dx, p.hips[1] + dy, p.hips[2] + dz] }; };
    const hold = { LeftArm: [60, -41, 2], LeftElbow: 92 }; // mão esquerda no quadril (stance)
    const lunge = (l, wide = 5) => ({ LeftUpLeg: [-l, 0, wide], LeftLeg: [l * 1.2, 0, 0], LeftFoot: [-l * 0.2, 0, 0], RightUpLeg: [l * 0.35, 0, -wide], RightLeg: [l * 0.3, 0, 0] });

    // Light1: corte de leque de frente: o braço sobe atrás do ombro (0,06) e desce em diagonal à frente (0,12)
    const L1 = clip('Light1', DUR.Light1, [
      [0.06, P({ ...hold, Hips: [0, -12, -4], Chest: [-4, -6, 4], Head: [-3, 8, 0], RightArm: [-135, 10, 30], RightElbow: 70 }, { dz: -0.02 }), 'out'],
      [0.12, P({ ...hold, Hips: [0, 14, -4], Chest: [8, 10, 3], Head: [2, -8, 0], RightArm: [-80, 18, 22], RightElbow: 5, RightHand: [55, 0, 0], ...lunge(14) }, { dz: 0.07 }), 'in'],
      [0.2, P({ ...hold, Hips: [0, 18, -4], Chest: [10, 12, 3], Head: [2, -10, 0], RightArm: [-45, 20, 20], RightElbow: 15, RightHand: [40, 0, 0], ...lunge(14) }, { dz: 0.06 }), 'out'],
      [0.3, P({ ...hold, Hips: [0, 6, -4], RightArm: [-25, -5, 12], RightElbow: 90 }, { dz: 0.02 }), 'io'],
      [DUR.Light1, S],
    ], opt);
    // Light2: revés com torção: o quadril gira −40° (0,06) e vem a +35° (0,12), o leque varre de fora para dentro
    const L2 = clip('Light2', DUR.Light2, [
      [0.06, P({ ...hold, Hips: [0, -40, -4], Chest: [0, -10, 4], Head: [-2, 24, 0], RightArm: [-60, -60, 40], RightElbow: 40, ...lunge(8) }, { dz: -0.02 }), 'out'],
      [0.12, P({ ...hold, Hips: [0, 35, -4], Chest: [4, 12, 3], Head: [-2, -22, 0], RightArm: [-85, 55, 5], RightElbow: 5, RightHand: [45, 0, 0], ...lunge(20) }, { dz: 0.09 }), 'in'],
      [0.2, P({ ...hold, Hips: [0, 42, -4], Chest: [4, 14, 3], Head: [-2, -26, 0], RightArm: [-70, 70, 0], RightElbow: 20, ...lunge(20) }, { dz: 0.08 }), 'out'],
      [0.3, P({ ...hold, Hips: [0, 14, -4], RightArm: [-30, 20, 15], RightElbow: 80 }, { dz: 0.03 }), 'io'],
      [DUR.Light2, S],
    ], opt);
    // Light3: empurrão com as duas palmas à frente (cotovelos junto ao peito em 0,06, braços estendidos em 0,12)
    const palms = (e, a) => ({ LeftArm: [a, 0, -22], LeftElbow: e, RightArm: [a, 0, 22], RightElbow: e });
    const L3 = clip('Light3', DUR.Light3, [
      [0.06, P({ ...palms(115, -55), Hips: [0, 0, -4], Chest: [-6, 0, 2], Head: [-4, 0, 0], ...lunge(6) }, { dz: -0.03 }), 'out'],
      [0.12, P({ ...palms(8, -88), Hips: [0, 0, -4], Chest: [10, 0, 2], Head: [3, 0, 0], ...lunge(26) }, { dz: 0.1 }), 'in'],
      [0.2, P({ ...palms(14, -84), Hips: [0, 0, -4], Chest: [12, 0, 2], Head: [3, 0, 0], ...lunge(26) }, { dz: 0.09 }), 'out'],
      [0.3, P({ ...palms(70, -30), Hips: [0, 0, -4], ...lunge(10) }, { dz: 0.03 }), 'io'],
      [DUR.Light3, S],
    ], opt);
    // Heavy: rodopio lento (Hips y 0→360 até 0,30), o leque ergue-se na volta; em 0,40 desce em diagonal num avanço fundo
    const turn = (y) => ({ Hips: [0, y, -4] });
    const H = clip('Heavy', DUR.Heavy, [
      [0.12, P({ ...hold, ...turn(150), Chest: [0, 0, 6], RightArm: [-100, 40, 60], RightElbow: 40, LeftUpLeg: [-6, 0, 3], LeftLeg: [30, 0, 0] }, { dy: -0.03 }), 'in'],
      [0.28, P({ ...hold, ...turn(340), Chest: [-8, 0, 4], RightArm: [-160, 0, 20], RightElbow: 25, Head: [-6, 0, 0], ...lunge(20, 6) }, { dy: -0.02 }), 'io'],
      [0.4, P({ ...hold, ...turn(365), Chest: [26, 0, 2], Head: [8, 0, 0], RightArm: [-45, -5, 25], RightElbow: 5, RightHand: [50, 0, 0], ...lunge(50, 8), RightLeg: [25, 0, 0] }, { dz: 0.12 }), 'in'],
      [0.48, P({ ...hold, ...turn(365), Chest: [22, 0, 2], Head: [6, 0, 0], RightArm: [-30, -5, 28], RightElbow: 10, RightHand: [40, 0, 0], ...lunge(46, 8), RightLeg: [25, 0, 0] }, { dz: 0.12 }), 'out'],
      [DUR.Heavy, { ...S, Hips: [S.Hips[0], 360, S.Hips[2]] }],
    ], opt);
    // Special "Leque de pétalas": braços cruzados junto ao ombro esquerdo e quarto de volta (0,25); em 0,30 abrem-se em leque de ±50°,
    // peito erguido e perna de trás estendida; segura até 0,6
    const cross = { LeftArm: [-70, 25, -20], LeftElbow: 120, RightArm: [-65, -20, 30], RightElbow: 125 };
    const open = { LeftArm: [-55, 0, 40], LeftElbow: 8, RightArm: [-55, 0, -40], RightElbow: 8 };
    const SP = clip('Special', DUR.Special, [
      [0.25, P({ ...cross, Hips: [0, -45, -4], Chest: [4, -10, 4], Head: [0, 20, 0], ...lunge(10, 6), LeftUpLeg: [-8, 0, 6], LeftLeg: [24, 0, 0] }, { dz: -0.03 }), 'io'],
      [0.3, P({ ...open, Hips: [0, 8, -4], Chest: [-14, 0, 0], Head: [-8, 0, 0], LeftUpLeg: [-22, 0, 6], LeftLeg: [28, 0, 0], RightUpLeg: [24, 0, -6], RightLeg: [4, 0, 0], RightFoot: [-20, 0, 0] }, { dz: 0.12 }), 'in'],
      [0.55, P({ ...open, Hips: [0, 10, -4], Chest: [-16, 0, 0], Head: [-8, 0, 0], LeftUpLeg: [-22, 0, 6], LeftLeg: [28, 0, 0], RightUpLeg: [24, 0, -6], RightLeg: [4, 0, 0], RightFoot: [-20, 0, 0] }, { dz: 0.12 }), 'hold'],
      [DUR.Special, S, 'out'],
    ], opt);
    const own = new Set(['Light1', 'Light2', 'Light3', 'Heavy', 'Special']);
    return [...Object.values(base).filter((k) => !own.has(k.name)), L1, L2, L3, H, SP];
  },
  model(c) {
    WRIST_L = c.J('LeftHand'); WRIST_R = c.J('RightHand');
    const { head, handle } = body(c, {
      female: true, skin: SKIN, heel: 0.05, grip: 0.012, top: R('Tronco', torsoP), leg: R('Perna', skinP, { density: 0.6 }),
      shoe: { kind: 'heel', r: R('Sapato', (p) => mix(hex(0xa8101e), hex(0x4a0508), 0.6 * (1 - sm(p.y, 0.005, 0.05)))) },
      face: { eye: { iris: 0x3a2414, shadow: 0x5a1a22 }, lip: { color: 0xb0182a } },
    });

    // Cabelo preto longo ondulado (couro cabeludo + lençol com mechas que desce até as omoplatas)
    c.part(scalp(head, { front: 0.15, side: 0.34, back: 0.75 }), 'Head', R('Cabelo', hairP));
    drape(c, R('CabeloLongo', hairP), R('CabeloForro', flat(0x120c0a), { density: 0.5 }), { bottom: 1.15, r1: 0.16, folds: 2.5, wave: 0.012, locks: 7, pow: 1.1 });

    // Saia longa rodada em três camadas, com babado na linha de cada barra
    skirt(c, R('Saia', skirtP), R('SaiaForro', flat(0x3a0a14), { density: 0.5 }), { top: TOP, bottom: BOT, chains: 8, tiers: TIERS, ruffle: 0.03, flare: 0.6, zs: ZS });

    // Rosa vermelha atrás da orelha esquerda, com duas folhas
    const rc = V(0.085, 1.64, -0.03);
    c.part(ellipsoid(rc, [0.02, 0.02, 0.014], 8, 6), 'Head', roseR);
    for (const [dx, dy, dz, k] of [[0.004, 0.006, 0.006, 0.8], [-0.008, -0.004, 0.004, 0.7], [0.012, -0.003, 0.002, 0.6]]) c.part(ellipsoid(rc.clone().add(V(dx, dy, dz)), [0.014 * k, 0.014 * k, 0.012], 6, 5), 'Head', roseR);
    for (const s of [-1, 1]) c.part(ellipsoid(rc.clone().add(V(0.012, -0.022, -0.008 * s)), [0.007, 0.022, 0.012], 5, 4).rotateZ(0.5 * s), 'Head', leafR);

    // Argolas, gargantilha com pingente, pulseiras de ouro
    for (const s of [1, -1]) c.part(ring(V(s * 0.1, 1.56, 0.005), V(0.3, 0, 1), 0.017), 'Head', goldR);
    c.part(ring(V(0, 1.435, -0.008), V(0, 1, 0.12), 0.049, 0.0036), 'Chest', goldR);
    c.part(ellipsoid(V(0, 1.418, 0.044), [0.007, 0.011, 0.004], 6, 5), 'Chest', goldR);
    for (const [side, w] of [['Left', WRIST_L], ['Right', WRIST_R]]) {
      const s = side === 'Left' ? 1 : -1, ax = V(s * Math.SQRT1_2, -Math.SQRT1_2, 0);
      for (const d of [-0.03, -0.018]) c.part(ring(w.clone().addScaledVector(ax, d), ax, 0.034, 0.0032), `${side}ForeArm`, goldR);
    }

    // Leque fechado na mão direita: varetas pretas lacadas com papel vermelho nas pontas, pino de ouro no cabo; eixo Z, cabo no punho
    const hx = handle.x, hy = handle.y, hz = handle.z;
    const fan = new THREE.CylinderGeometry(0.019, 0.011, 0.3, 8, 3).rotateX(PI / 2).scale(0.55, 1, 1).translate(hx, hy, hz + 0.09);
    c.part(fan, 'RightHand', R('Leque', fanP(hz), { density: 0.8 }));
  },
};
