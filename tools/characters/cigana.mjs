// Cigana (plano §7): blusa camponesa branca com mangas bufantes e decote bordado de florzinhas, cinto-corpete vermelho com 16 moedas
// de ouro, saia rodada de 6 faixas (listras com filetes de ouro, zigue-zague e pontinhos nas barras), lenço vermelho estampado com
// borda dourada, 9 moedas na testa e nó atrás com duas pontas, cabelo longo, argolas, pulseiras, colar de moedas e punhal de ouro
// (pegada invertida: a lâmina sai pelo lado do mindinho). Molas: Skirt 8×2 + Scarf 2×2 + Hair 2×1 = 22.
// Clipes próprios da F2 (anim.mjs): estocada, revés com torção, salto com estocada, cravada e leque de punhais.
import { THREE, V, PI } from '../gen/three.mjs';
import { R, flat } from '../gen/atlas.mjs';
import { armDir } from '../gen/rig.mjs';
import { body } from '../gen/body.mjs';
import { ellipsoid, scalp, drape, skirt, strip, g1 } from '../gen/shapes.mjs';
import { fabric, skin, gold, silver, coin, stripes, dots, stamp, mix, sm, noise, hex, INK, GOLD } from '../gen/paint.mjs';

const { lerp } = THREE.MathUtils;
const SKIN = 0x7a4e32, RED = 0xc0141f, CREAM = 0xf2ece0;
const BANDS = [0xb5121c, 0xe0a91f, 0x1f7a3a, 0x1f4fa0, 0xe0661c, 0x6a2a8a];
const FLOWER = [hex(0xc0141f), hex(0x2f7a3a)];

// ---------- Pintura ----------

const skinP = (p) => skin(SKIN, p);
const linen = fabric(CREAM, { hi: 0xdde6ff, lo: 0xd8b48a });
const redCloth = fabric(RED, { hi: 0xe0707a, lo: 0x5a0710 });

// Florzinhas do decote: fileira de flores vermelhas (miolo dourado) alternadas com folhas verdes, ao longo de s, a d m da borda.
function flowers(c, s, d) {
  const cell = 0.034, i = Math.floor(s / cell), u = s - (i + 0.5) * cell, k = i & 1;
  const dd = Math.hypot(u, d - 0.011);
  if (k === 0) { // flor: 5 pétalas pintadas como um disco recortado
    const a = Math.atan2(d - 0.011, u), r = 0.0075 * (0.75 + 0.25 * Math.abs(Math.cos(2.5 * a)));
    c = mix(c, FLOWER[0], stamp(dd - r, 0.0008));
    return mix(c, GOLD, stamp(dd - 0.0026, 0.0006));
  }
  return mix(c, FLOWER[1], stamp(Math.hypot(u / 1.5, d - 0.011) - 0.0052, 0.0008));
}

// Tronco: pele acima do decote; blusa branca com bordado; cinto-corpete vermelho (16 moedas, ilhoses) sobre a cintura; cós sob a saia.
const NECK = (p) => 1.395 - 0.07 * sm(p.z, 0, 0.09);
const BELT_LO = 1.04, BELT_HI = 1.2, COINS = 16;
function torsoP(p, n, uv, isl) {
  const ny = NECK(p);
  if (p.y > ny) return skinP(p);
  if (p.y > BELT_HI + 0.004) {
    let c = linen(p, n, uv, isl);
    const d = ny - p.y;
    if (d < 0.024) { // bordado no decote: filete vermelho e fileira de flores (frente e costas)
      c = mix(c, hex(0xc0141f), stamp(Math.abs(d - 0.004) - 0.0013, 0.0006));
      c = flowers(c, p.x, d);
    }
    return mix(c, mix(c, hex(0x8a6a4a), 0.5), 0.35 * sm(BELT_HI + 0.03 - p.y, 0, 0.03)); // sombra da dobra sobre o corpete
  }
  let c = redCloth(p, n, uv, isl);
  const a = Math.atan2(p.x, p.z), k = Math.round((a / (2 * PI)) * COINS), ak = (k * 2 * PI) / COINS, rr = 0.118;
  c = mix(c, hex(0x7a0d14), 0.5 * (1 - sm(Math.abs(p.y - BELT_LO), 0.004, 0.012)) + 0.5 * sm(Math.abs(p.y - BELT_HI), -0.004, 0.0)); // bordas escurecidas
  c = mix(c, GOLD, stamp(Math.abs(p.y - (BELT_HI - 0.004)) - 0.0018, 0.0007)); // filete de ouro no alto
  c = coin(c, (a - ak) * rr, p.y - (BELT_LO + 0.05), 0.019); // moedas em volta
  if (p.z > 0.02) { // ilhoses e cordão no meio da frente
    const x = Math.abs(p.x), kk = Math.round((p.y - 1.06) / 0.024), ey = 1.06 + kk * 0.024;
    if (kk >= 0 && ey < BELT_HI - 0.008 && x < 0.03) c = mix(c, hex(0x2a0508), 1 - sm(Math.hypot(x - 0.014, p.y - ey), 0.0022, 0.0034));
  }
  return c;
}

// Saia: 6 faixas de listras (t = distância abaixo da cintura), filetes de ouro, zigue-zague e pontinhos nas barras.
const TOP = 1.05, BOT = 0.12, W = (TOP - BOT) / BANDS.length, ZS = 0.85;
const skirtP = fabric(RED, {
  hi: 0xffe6c0, lo: 0x4a1a10,
  motif: (c, x, y, p) => stripes(TOP - p.y, Math.atan2(p.x, p.z / ZS) * lerp(0.15, 0.47, ((TOP - p.y) / (TOP - BOT)) ** 0.6), BANDS, { w: W, sep: GOLD, sepW: 0.007, trim: 0xf2ece0 }),
});

// Mangas bufantes: franzidas (vincos nos fios) com bainha bordada na boca; o eixo vai do ombro em direção à mão.
const SH = 0.185, SLEEVE_C = 0.1, SLEEVE_L = 0.125;
const sleeveP = (p, n, uv, isl) => {
  const s = p.x > 0 ? 1 : -1, ax = armDir(s), q = p.clone().sub(V(s * SH, 1.41)), t = q.dot(ax);
  let c = linen(p, n, uv, isl);
  c = mix(c, mix(c, hex(0xb89a78), 0.6), 0.3 * sm(Math.sin(q.clone().addScaledVector(ax, -t).angleTo(V(0, 0, 1)) * 14 + t * 20), 0.2, 1)); // franzido
  const e = SLEEVE_C + SLEEVE_L - t; // distância à boca
  if (e < 0.04) {
    c = mix(c, hex(0xc0141f), stamp(Math.abs(e - 0.026) - 0.0016, 0.0007));
    c = mix(c, GOLD, stamp(Math.abs(e - 0.012) - 0.0012, 0.0006));
  }
  return c;
};

// Lenço: vermelho estampado com florzinhas douradas, borda dourada e 9 moedas pendendo na testa (frente).
const kerchiefP = (p, n, uv, isl) => {
  const e = (1 - uv[1]) * isl.Lv, x = uv[0] * isl.Lu, y = uv[1] * isl.Lv;
  let c = redCloth(p, n, uv, isl);
  c = mix(c, hex(0xe8b84a), 0.8 * dots(x, y, 0.028, 0.0032) * sm(e, 0.022, 0.026));
  c = mix(c, hex(0xf2ece0), 0.7 * dots(x + 0.014, y + 0.014, 0.028, 0.0018) * sm(e, 0.022, 0.026));
  c = mix(c, GOLD, stamp(Math.abs(e - 0.0075) - 0.0042, 0.0009)); // faixa de ouro na borda
  c = mix(c, hex(0x5a0710), 0.5 * stamp(Math.abs(e - 0.016) - 0.0008, 0.0006));
  return c;
};
const hairP = (p, n) => mix(hex(0x0d0907), hex(0x3a2a26), 0.45 * noise(p.x * 90, p.y * 90, p.z * 90) + 0.35 * g1(Math.sin(Math.atan2(p.x, p.z) * 14 + p.y * 18), 0.18) * (n && n.z < 0 ? 1 : 0.3));
const goldR = R('Ouro', (c, n, uv) => gold([uv[1], uv[0]]), { swatch: 16, lit: false });
const goldRod = R('OuroCabo', (c, n, uv) => gold(uv), { swatch: 16, lit: false });
const steel = R('Lamina', (c, n, uv) => silver(uv), { swatch: 16, lit: false });

// ---------- Peças ----------

/** Aro (torus) de centro c e eixo ax, no osso do chamador. */
const ring = (c, ax, r, tube = 0.004, seg = 14) => {
  const g = new THREE.TorusGeometry(r, tube, 5, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), ax.clone().normalize()));
  return g.translate(c.x, c.y, c.z);
};
/** Elipsoide de eixo maior ao longo de dir, com semi-eixos (a ao longo, b na seção). */
const along = (c, dir, a, b, cols = 12, rows = 8) =>
  ellipsoid(V(0, 0, 0), [b, a, b], cols, rows).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir)).translate(c.x, c.y, c.z);

export default {
  kind: 'hero', rig: { shoulder: 0.185 }, atlas: 512, runSpeed: 6.8, height: 1.73,
  clips: (A) => {
    const { plant, clip, DUR, at, level } = A, RAD = PI / 180;
    // Pegada invertida: a lâmina é o −Z da mão e o punho aponta para o lado do antebraço. aim(pose, d) gira a mão no mundo para a lâmina
    // apontar para d (o punho segue o antebraço, torcido o mínimo): o punhal fica legível em qualquer pose do braço.
    const H0 = armDir(-1), Mr = new THREE.Matrix4().makeBasis(H0, V(0, 0, -1), new THREE.Vector3().crossVectors(H0, V(0, 0, -1))).invert();
    const aim = (pose, d) => {
      const f = at(pose, 'RightHand').sub(at(pose, 'RightForeArm')).normalize(), dn = V(...d).normalize();
      const a = f.addScaledVector(dn, -f.dot(dn));
      if (a.lengthSq() < 1e-3) a.set(0, -1, 0).addScaledVector(dn, dn.y);
      a.normalize();
      const e = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(a, dn, a.clone().cross(dn)).multiply(Mr), 'XYZ');
      return { ...pose, RightHand: level(pose, 'RightHand', [e.x / RAD, e.y / RAD, e.z / RAD]) };
    };
    const DOWN = [0, -1, 0];
    const base0 = { // dança: punhal na cintura com a lâmina para baixo, braço esquerdo curvo acima da cabeça
      Hips: [0, 0, -5], Chest: [0, 0, 5], Head: [-3, 15, 0],
      LeftUpLeg: [-10, 0, 6], LeftLeg: [15, 0, 0], LeftFoot: [20, 0, 0], RightUpLeg: [0, 0, -3], RightLeg: [3, 0, 0], RightFoot: [-3, 0, 8],
      RightArm: [54, 38, -11], RightElbow: 86, LeftArm: [-120, -80, 5], LeftElbow: 56,
    };
    const stance = aim(base0, DOWN);
    const cx = (t) => A.osc(t, 2.4, 3), cz = (t) => A.osc(t, 2.4, 3, 0.25);
    const base = A.heroBase({
      stance,
      idle: (t) => ({ // círculo suave de quadril (as coxas compensam, os pés ficam); o punho esquerdo gira
        Hips: [cx(t), 0, cz(t)], LeftUpLeg: [-cx(t), 0, -cz(t)], RightUpLeg: [-cx(t), 0, -cz(t)], Spine: [-cx(t) / 1.5, 0, -cz(t) / 1.5],
        LeftHand: [0, A.osc(t, 1.2, 25), A.osc(t, 1.2, 15, 0.25)],
      }),
      run: { cycle: 0.52, stride: 43, lean: 6, swing: 30, carryL: { LeftArm: [10, 0, -30], LeftElbow: 25 }, carryR: { RightArm: stance.RightArm, RightElbow: 86, RightHand: stance.RightHand } },
      dodge: 'giro',
      arrive: { Hips: [0, 360, -5], LeftArm: [-150, 0, -10], LeftElbow: 30, RightArm: [-150, 0, 10], RightElbow: 30 },
    });
    const S = plant(stance), opt = { base: S };
    // pose de golpe: delta d sobre a stance, lâmina em dir; dx/dy/dz deslocam o quadril (dy = salto ou agachada)
    const P = (d, dir, { dx = 0, dy = 0, dz = 0 } = {}) => { const p = plant(aim({ ...stance, ...d }, dir)); return { ...p, hips: [p.hips[0] + dx, p.hips[1] + dy, p.hips[2] + dz] }; };
    const hold = { LeftArm: [-120, -80, 5], LeftElbow: 56 }; // braço esquerdo curvo no alto
    const lunge = (l, wide = 5) => ({ LeftUpLeg: [-l, 0, wide], LeftLeg: [l * 1.2, 0, 0], LeftFoot: [-l * 0.2, 0, 0], RightUpLeg: [l * 0.35, 0, -wide], RightLeg: [l * 0.3, 0, 0] });
    const crouch = (k) => ({ LeftUpLeg: [-k, 0, 8], LeftLeg: [k * 1.6, 0, 0], LeftFoot: [-k * 0.5, 0, 0], RightUpLeg: [-k, 0, -8], RightLeg: [k * 1.6, 0, 0], RightFoot: [-k * 0.5, 0, 0] });

    // Light1: estocada rápida: o punhal recolhe junto à cintura (0,06) e dispara à frente com o braço estendido (0,12)
    const L1 = clip('Light1', DUR.Light1, [
      [0.06, P({ ...hold, Hips: [0, -16, -5], Chest: [-4, -10, 5], Head: [0, 20, 0], RightArm: [20, 25, -10], RightElbow: 120 }, [0, -0.3, 1], { dz: -0.03 }), 'out'],
      [0.12, P({ ...hold, Hips: [0, 14, -5], Chest: [8, 8, 4], Head: [0, -10, 0], RightArm: [-84, 0, 40], RightElbow: 6, ...lunge(22) }, [0, -0.55, 0.85], { dz: 0.1 }), 'in'],
      [0.2, P({ ...hold, Hips: [0, 18, -5], Chest: [10, 10, 4], Head: [0, -12, 0], RightArm: [-76, 0, 42], RightElbow: 12, ...lunge(22) }, [0, -0.6, 0.8], { dz: 0.09 }), 'out'],
      [0.3, P({ ...hold, Hips: [0, 6, -5], RightArm: [30, 30, -10], RightElbow: 90 }, [0, -0.9, 0.4], { dz: 0.03 }), 'io'],
      [DUR.Light1, S],
    ], opt);
    // Light2: revés com torção: o tronco gira de −90° (0,06: quadril −35, coluna −30, peito −25) a +30° (0,12) e o punhal varre da direita
    // para a esquerda (o quadril fica menos para as pernas não torcerem junto)
    const tw = (h, sp, ch) => ({ Hips: [0, h, -5], Spine: [0, sp, 0], Chest: [0, ch, 5] });
    const L2 = clip('Light2', DUR.Light2, [
      [0.06, P({ ...hold, ...tw(-35, -30, -25), Head: [-2, 60, 0], RightArm: [-68, 0, 25], RightElbow: 70, ...lunge(8) }, [-0.3, -0.2, -1], { dz: -0.02 }), 'out'],
      [0.12, P({ ...hold, ...tw(10, 10, 10), Head: [-2, -26, 0], RightArm: [-78, 0, 66], RightElbow: 10, ...lunge(18) }, [0.8, -0.3, 0.5], { dz: 0.08 }), 'in'],
      [0.2, P({ ...hold, ...tw(16, 12, 12), Head: [-2, -32, 0], RightArm: [-68, 0, 86], RightElbow: 35, ...lunge(18) }, [0.8, -0.4, 0.3], { dz: 0.07 }), 'out'],
      [0.3, P({ ...hold, ...tw(4, 3, 3), RightArm: [20, 30, -10], RightElbow: 90 }, [0, -0.9, 0.3], { dz: 0.02 }), 'io'],
      [DUR.Light2, S],
    ], opt);
    // Light3: salto curto com estocada para baixo: encolhe (0,06), no ar com o punhal vindo de cima (0,12), pousa em 0,2
    const L3 = clip('Light3', DUR.Light3, [
      [0.06, P({ ...hold, Hips: [0, 0, -5], Chest: [-8, 0, 5], ...crouch(24), RightArm: [-150, 0, 40], RightElbow: 40 }, [0, 0.4, -1], { dy: -0.02 }), 'out'],
      [0.12, P({ ...hold, Hips: [0, 0, -5], Chest: [22, 0, 3], Head: [10, 0, 0], RightArm: [-105, 0, 40], RightElbow: 10, LeftUpLeg: [-34, 0, 8], LeftLeg: [50, 0, 0], RightUpLeg: [-20, 0, -8], RightLeg: [45, 0, 0] }, [0, -1, 0.5], { dy: 0.12, dz: 0.08 }), 'in'],
      [0.2, P({ ...hold, Hips: [0, 0, -5], Chest: [18, 0, 3], Head: [6, 0, 0], RightArm: [-75, 0, 40], RightElbow: 14, ...crouch(20) }, [0, -1, 0.4], { dz: 0.08 }), 'out'],
      [0.3, P({ ...hold, Hips: [0, 0, -5], RightArm: [30, 25, -10], RightElbow: 90 }, [0, -1, 0.1], { dz: 0.02 }), 'io'],
      [DUR.Light3, S],
    ], opt);
    // Heavy: agacha com o punhal erguido (até 0,28), salta (0,30–0,40) e crava no chão à frente em 0,40; assenta em 0,48
    const H = clip('Heavy', DUR.Heavy, [
      [0.12, P({ ...hold, Hips: [0, 10, -5], Chest: [-6, 0, 5], ...crouch(28), RightArm: [-165, 0, 40], RightElbow: 55 }, [0, 0.3, -1], { dz: -0.03 }), 'io'],
      [0.28, P({ ...hold, Hips: [0, 10, -5], Chest: [-12, 0, 5], Head: [-6, 0, 0], ...crouch(34), RightArm: [-175, 0, 40], RightElbow: 30 }, [0, 0.6, -1], { dz: -0.04 }), 'io'],
      [0.34, P({ ...hold, Hips: [0, 0, -5], Chest: [8, 0, 4], ...crouch(16), RightArm: [-150, 0, 40], RightElbow: 20 }, [0, -0.6, 1], { dy: 0.15, dz: 0.06 }), 'out'],
      [0.4, P({ ...hold, Hips: [0, 0, -5], Chest: [40, 0, 3], Head: [14, 0, 0], RightArm: [-105, 0, 40], RightElbow: 5, ...lunge(30, 8), LeftLeg: [40, 0, 0] }, [0, -1, 0.35], { dy: 0.02, dz: 0.16 }), 'in'],
      [0.48, P({ ...hold, Hips: [0, 0, -5], Chest: [36, 0, 3], Head: [12, 0, 0], RightArm: [-100, 0, 40], RightElbow: 8, ...lunge(34, 8), LeftLeg: [44, 0, 0] }, [0, -1, 0.3], { dy: 0.02, dz: 0.16 }), 'out'],
      [DUR.Heavy, S],
    ], opt);
    // Special "Leque de punhais": o braço direito cruza o corpo até o ombro esquerdo num quarto de volta (0,25); em 0,30 chicoteia da
    // esquerda para a direita e termina estendido à frente, com o esquerdo atrás; segura até 0,55
    const cross = { RightArm: [-70, 20, 100], RightElbow: 80, LeftArm: [-30, 20, -25], LeftElbow: 40 };
    const whip = { RightArm: [-86, 0, 40], RightElbow: 5, LeftArm: [30, 20, -45], LeftElbow: 15 };
    const legsA = { LeftUpLeg: [-10, 0, 8], LeftLeg: [24, 0, 0], RightUpLeg: [0, 0, -6], RightLeg: [8, 0, 0] };
    const legsB = { LeftUpLeg: [-24, 0, 8], LeftLeg: [30, 0, 0], RightUpLeg: [24, 0, -6], RightLeg: [4, 0, 0], RightFoot: [-20, 0, 0] };
    const SP = clip('Special', DUR.Special, [
      [0.25, P({ ...cross, ...tw(30, 25, 20), Head: [0, -50, 0], ...legsA }, [0.2, 1, 0.3], { dz: -0.03 }), 'io'],
      [0.3, P({ ...whip, ...tw(-10, -8, -8), Head: [-4, 14, 0], ...legsB }, [0, -0.5, 0.9], { dz: 0.12 }), 'in'],
      [0.55, P({ ...whip, ...tw(-12, -8, -8), Head: [-4, 14, 0], ...legsB }, [0, -0.5, 0.9], { dz: 0.12 }), 'hold'],
      [DUR.Special, S, 'out'],
    ], opt);
    const own = new Set(['Light1', 'Light2', 'Light3', 'Heavy', 'Special']);
    return [...Object.values(base).filter((k) => !own.has(k.name)), L1, L2, L3, H, SP];
  },
  model(c) {
    const WRIST = { Left: c.J('LeftHand'), Right: c.J('RightHand') };
    const { head, handle } = body(c, {
      female: true, skin: SKIN, grip: 0.012, top: R('Tronco', torsoP), leg: R('Perna', skinP, { density: 0.6 }),
      shoe: R('Sapato', (p) => mix(hex(0x5a3a22), hex(0x2a160c), 0.7 * (1 - sm(p.y, 0.004, 0.03)))),
      face: { eye: { liner: 'kohl', iris: 0x2e3a18 }, lip: { color: 0xd0584a } },
    });

    // Saia rodada de 6 faixas, com babado na linha de cada uma
    skirt(c, R('Saia', skirtP), R('SaiaForro', flat(0x3a0a14), { density: 0.5 }), { top: TOP, bottom: BOT, r0: 0.15, r1: 0.47, chains: 8, tiers: BANDS.length, ruffle: 0.012, zs: ZS });

    // Cabelo preto longo por baixo do lenço (2 cadeias de 1 trecho) e lenço por cima
    c.part(scalp(head, { front: 0.17, side: 0.35, back: 0.75 }), 'Head', R('Cabelo', hairP));
    drape(c, R('CabeloLongo', hairP), R('CabeloForro', flat(0x120c0a), { density: 0.5 }), { bottom: 1.2, r1: 0.15, us: [0.3, 0.7], segs: 1, locks: 7, pow: 1.1 });
    c.part(scalp(head, { off: 0.016, front: 0.2, side: 0.36, back: 0.5, cols: 28, rows: 8 }), 'Head', R('Lenco', kerchiefP, { density: 1.2 }));
    // nó atrás do lenço e duas pontas pendendo (2 cadeias × 2 trechos)
    // 9 moedas de ouro pendendo da borda do lenço na testa (discos pequenos: pintadas ficavam com 5 texels)
    const HC = V(0, 1.6, 0);
    for (let k = -4; k <= 4; k++) {
      let best = 0.5, bd = 9;
      for (let u = 0.3; u <= 0.7; u += 0.001) { const q = head(u, 0.5).sub(HC), d = Math.abs(Math.atan2(q.x, q.z) - k * 0.3); if (d < bd) { bd = d; best = u; } }
      const q = head(best, 0.5).sub(HC), a = q.z / Math.hypot(q.x, q.z), line = lerp(0.36, 0.2, a), pe = head(best, line), nrm = pe.clone().sub(HC).normalize();
      const pos = pe.clone().addScaledVector(nrm, 0.02).add(V(0, -0.008, 0));
      c.part(new THREE.CylinderGeometry(0.0105, 0.0105, 0.003, 10).rotateX(PI / 2).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), nrm)).translate(pos.x, pos.y, pos.z), 'Head', goldRod);
    }
    const knot = V(0, 1.625, -0.1);
    c.part(ellipsoid(knot, [0.03, 0.026, 0.024], 8, 6), 'Head', R('LencoNo', redCloth, { density: 0.7 }));
    const tails = (k) => strip(c, 'Scarf', 'Head', R(`Ponta${k}`, redCloth, { density: 0.8 }), R(`PontaForro${k}`, flat(0x6a0a12), { density: 0.4 }),
      { top: knot.clone().add(V(0, -0.01, -0.014)), down: V(0.32 * k, -0.9, -0.3), side: V(1, 0.2 * k, 0), out: V(0, 0.3, -1), length: 0.2, width: 0.05, taper: 0.55, segs: 2, point: 0.02 });
    tails(1); tails(-1);

    // Mangas bufantes
    const mangaR = R('Manga', sleeveP);
    for (const [side, s] of [['Left', 1], ['Right', -1]]) {
      const ax = armDir(s), sh = V(s * SH, 1.41);
      c.part(along(sh.clone().addScaledVector(ax, SLEEVE_C), ax, SLEEVE_L, 0.07), `${side}Arm`, mangaR);
    }

    // Argolas grandes, colar de moedas, pulseiras
    for (const s of [1, -1]) c.part(ring(V(s * 0.1, 1.56, 0.005), V(0.3, 0, 1), 0.026, 0.0035, 16), 'Head', goldR);
    c.part(ring(V(0, 1.4, 0.0), V(0, 1, 0.45), 0.072, 0.0032, 18), 'Chest', goldR);
    for (let i = -3; i <= 3; i++) {
      const a = i * 0.32, pt = V(Math.sin(a) * 0.072, 1.4 - Math.cos(a) * 0.072 * 0.45 * 0 - 0.01 * i * i * 0.4 - 0.016, Math.cos(a) * 0.072 * 0.9 + 0.01);
      c.part(new THREE.CylinderGeometry(0.0125, 0.0125, 0.003, 10).rotateX(PI / 2 - 0.5).translate(pt.x, pt.y, pt.z), 'Chest', goldRod);
    }
    for (const side of ['Left', 'Right']) {
      const s = side === 'Left' ? 1 : -1, ax = V(s * Math.SQRT1_2, -Math.SQRT1_2, 0);
      for (const d of [-0.03, -0.019, -0.008]) c.part(ring(WRIST[side].clone().addScaledVector(ax, d), ax, 0.033, 0.0028, 12), `${side}ForeArm`, goldR);
    }

    // Punhal na mão direita, pegada invertida: cabo de ouro no punho (eixo Z), remate atrás, guarda e lâmina pelo lado do mindinho (−Z)
    const hx = handle.x, hy = handle.y, hz = handle.z;
    c.part(new THREE.CylinderGeometry(0.0105, 0.0105, 0.11, 8).rotateX(PI / 2).translate(hx, hy, hz), 'RightHand', goldRod);
    c.part(ellipsoid(V(hx, hy, hz + 0.062), [0.014, 0.014, 0.012], 8, 6), 'RightHand', goldR);
    c.part(new THREE.BoxGeometry(0.075, 0.014, 0.012).translate(hx, hy, hz - 0.062), 'RightHand', goldRod);
    c.part(new THREE.ConeGeometry(0.0185, 0.21, 4).rotateX(-PI / 2).scale(1, 0.32, 1).translate(hx, hy, hz - 0.17), 'RightHand', steel);
  },
};
