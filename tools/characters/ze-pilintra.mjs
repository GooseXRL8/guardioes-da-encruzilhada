// Zé Pilintra (plano §7): malandro de pele morena, bigode fino e meio sorriso, terno de linho off-white aberto (lapelas,
// camisa, gravata vermelha listrada, lenço no bolso, barra com duas abas em mola), calça com vinco, sapato bicolor de brogue,
// panamá de palha com faixa vermelha e laço, navalha de prata na mão direita. Molas: Skirt 2×1 (abas do paletó) = 2.
// Clipes próprios da F2 (anim.mjs): ginga, navalhadas, martelo, meia-lua de compasso e navalhada relâmpago (5 contatos).
import { THREE, V, PI } from '../gen/three.mjs';
import { R, flat } from '../gen/atlas.mjs';
import { body } from '../gen/body.mjs';
import { surface, ellipsoid, lined, strip, scalp, g1, MALE } from '../gen/shapes.mjs';
import { fabric, silver, stitch, skin, mix, sm, noise, fbm, hex, dots } from '../gen/paint.mjs';

const { lerp } = THREE.MathUtils;
const SKIN = 0x7a4e32, W = 0.92, RED = hex(0xb0121b), RED_DK = hex(0x6a0c12), SUIT = 0xf1eee6;
let HANDLE, WRIST, FOOT; // pontos do rig (model() grava; as pinturas e clips() leem)
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------- Pintura ----------

const skinP = (p) => skin(SKIN, p);
// Linho off-white: fios horizontais com pequenas irregularidades (slub); sombras frias nas dobras vêm do fabric().
const linen = fabric(SUIT, { hi: 0xdfe8ff, lo: 0xb4a595, motif: (c, x, y) => mul(c, 0.95 + 0.1 * noise(x / 0.012, y / 0.0012, 3)) });
const shirtP = fabric(0xffffff, { hi: 0xf0f4ff, lo: 0xdcd6cc });

// Perfil do tronco (meia-largura e meia-profundidade em y), já com a largura 0,92.
const prof = (y) => {
  const i = Math.max(0, MALE.findLastIndex((r) => r[0] <= y)), a = MALE[i], b = MALE[Math.min(i + 1, MALE.length - 1)], t = b[0] > a[0] ? (y - a[0]) / (b[0] - a[0]) : 0;
  return [lerp(a[1], b[1], t) * W, lerp(a[2], b[2], t) * W];
};
const zFront = (x, y) => { const [hw, hd] = prof(y); return hd * Math.max(0, 1 - (Math.abs(x) / hw) ** 2.6) ** (1 / 2.6); }; // frente do tronco em (x, y)

// Abertura do paletó em V: meia-largura da camisa em y (fecha no botão, y ≈ 1,09).
const open = (y) => 0.082 * sm(y, 1.09, 1.44);
// Gravata: meia-largura em y (nó em 1,43, ponta em 1,13), levemente inclinada para a esquerda do peito.
const tieHW = (y) => (y > 1.2 ? lerp(0.021, 0.011, sm(y, 1.2, 1.42)) : 0.021 * sm(y, 1.13, 1.2));
function torsoP(p, n, uv, isl) {
  const neck = 1.45 - 0.025 * sm(p.z, 0, 0.09);
  if (p.y > neck) return skinP(p);
  const front = p.z > 0.02, d = Math.abs(p.x) - open(p.y); // d < 0 = dentro do V (camisa)
  if (front && d < 0 && p.y > 1.07) {
    let c = shirtP(p, n, uv, isl);
    c = mul(c, 1 - 0.3 * sm(0.01 - d, 0, 0.012) * 0.8); // sombra da lapela na camisa
    if (p.y > 1.4) c = mul(c, 0.94); // gola da camisa
    const tx = p.x + 0.12 * (p.y - 1.43) * 0.0, th = tieHW(p.y);
    if (p.y > 1.13 && Math.abs(tx) < th) { // gravata: listras na diagonal, filete de luz
      const st = sm(Math.sin((p.y + 1.8 * p.x) / 0.016 * PI) , -0.2, 0.2);
      c = mix(mul(RED, 0.95 + 0.1 * noise(p.x * 300, p.y * 300, 2)), RED_DK, 0.7 * st);
      c = mul(c, 1 - 0.3 * sm(Math.abs(tx), th - 0.004, th));
    }
    return c;
  }
  let c = linen(p, n, uv, isl);
  if (front && d < 0.05 && p.y > 1.07) c = mix(c, mul(c, 1.07), 0.7 * (1 - sm(d, 0.003, 0.05))); // lapela virada, mais clara, com pesponto
  if (front && d < 0.056 && p.y > 1.07) c = mix(c, mul(c, 0.6), 0.6 * stitch(d - 0.05, p.y * 2, 0.01));
  if (front && d < 0.004 && p.y > 1.07) c = mul(c, 0.55); // vinco da borda
  if (front) {
    for (const y of [1.055, 0.98]) c = mix(c, hex(0x9a9288), 1 - sm(Math.hypot(p.x, (p.y - y) * 1.2), 0.0045, 0.0062)); // botões do paletó
    if (p.x > 0.095 && p.x < 0.155 && Math.abs(p.y - 1.285) < 0.006) c = mul(c, 0.7); // boca do bolso do peito
    if (p.x < -0.04 && p.x > -0.14 && p.y > 0.93 && p.y < 0.95) c = mul(c, 0.78); // aba do bolso de baixo
  }
  return c;
}

// Manga do paletó até perto do punho; a camisa branca aparece no punho (dw = distância ao pulso).
function armP(p, n, uv, isl) {
  const dw = Math.hypot(Math.abs(p.x) - Math.abs(WRIST.x), p.y - WRIST.y, p.z - WRIST.z);
  if (dw < 0.026) return mul(shirtP(p, n, uv, isl), 0.97); // punho
  let c = linen(p, n, uv, isl);
  if (dw < 0.05) c = mul(c, 0.82 + 0.18 * sm(dw, 0.026, 0.05)); // bainha da manga
  return c;
}
// Calça: vinco na frente de cada perna, joelhos levemente marcados, barra.
function legP(p, n, uv, isl) {
  let c = linen(p, n, uv, isl);
  const cx = Math.abs(p.x) - lerp(0.077, Math.abs(FOOT.x), sm(0.92 - p.y, 0, 0.84)); // distância ao eixo da perna
  c = mul(c, 1 - 0.13 * g1(cx, 0.005) * sm(p.z, -0.01, 0.03)); // vinco
  c = mul(c, 1 - 0.07 * g1(p.y - 0.52, 0.02)); // dobra do joelho
  return mul(c, 1 - 0.28 * (1 - sm(p.y, 0.05, 0.17))); // sombra na barra
}
// Sapato bicolor: branco com biqueira e contraforte pretos, brogue (furinhos e bico recortado), sola escura.
const BLK = hex(0x151210), SH_W = hex(0xf4f1ea);
function shoeP(p, n, uv, isl) {
  if (p.y < 0.012) return hex(0x1a1410);
  const dx = Math.abs(p.x) - Math.abs(FOOT.x), zb = 0.125 - 0.9 * Math.abs(dx) + 0.014 * Math.cos(dx * 140); // linha do bico recortado
  let c = mul(SH_W, 0.96 + 0.08 * fbm(p, 40));
  const heel = sm(-p.z, 0.035, 0.045) * 1, toe = sm(p.z, zb - 0.002, zb + 0.002), black = Math.max(heel, toe, 1 - sm(p.y, 0.004, 0.02));
  c = mix(c, mul(BLK, 0.9 + 0.2 * fbm(p, 60)), black);
  const edge = zb - p.z; // furinhos paralelos à emenda do bico, no lado branco
  if (edge > 0.005 && edge < 0.02 && p.z > 0.03) c = mix(c, mul(BLK, 1.4), 0.7 * dots(dx * 1.0, p.z * 1.0, 0.0085, 0.0017));
  if (p.y > 0.075) c = mix(c, mul(SH_W, 0.82), 0.5 * sm(p.y, 0.075, 0.1)); // boca do sapato
  c = mix(c, mul(c, 1.15), 0.25 * g1(p.y - 0.06, 0.006));
  return mix(c, mul(c, 0.75), 0.5 * (1 - sm(p.y, 0.012, 0.03)));
}
// Palha do panamá: trama fina e fibras concêntricas na aba; faixa vermelha com pesponto na copa.
const STRAW = 0xe4d6ad, HAT_Y = 1.668;
const strawC = (p, k) => mul(hex(STRAW), k * (0.93 + 0.12 * noise(p.x * 160, p.z * 160, 1) * (0.7 + 0.3 * noise(p.y * 120, Math.atan2(p.x, p.z) * 20, 3))));
function crownP(p, n, uv, isl) {
  let c = strawC(p, 1);
  if (p.y > HAT_Y + 0.004 && p.y < HAT_Y + 0.03) c = mix(mul(RED, 0.9 + 0.2 * noise(p.x * 200, p.z * 200, 4)), mul(RED, 0.6), 0.8 * stitch(Math.abs(p.y - (HAT_Y + 0.017)) - 0.011, Math.atan2(p.x, p.z) * 0.1));
  return mix(c, mul(c, 0.82), 0.5 * g1(p.x, 0.012) * sm(p.y, HAT_Y + 0.07, HAT_Y + 0.1)); // sombra do vinco central
}
const brimP = (under) => (p) => mul(strawC(p, under ? 0.8 : 1.03), 0.97 + 0.04 * Math.sin(Math.hypot(p.x, p.z) * 640)); // fibras concêntricas
const hairP = (p) => mix(hex(0x0f0b0a), hex(0x2a2220), 0.5 * fbm(p, 120) + 0.4 * sm(Math.abs(p.x - 0.03), 0, 0.002) * 0 + 0.5 * g1(p.x - 0.035, 0.0025) * sm(p.y, 1.68, 1.7)); // risca de lado
const silverR = R('Prata', (c, n, uv) => silver([uv[1], uv[0]]), { swatch: 16, lit: false });

// ---------- Peças ----------

/** Barra do paletó: volta pelas laterais e costas (aberta na frente), y 0,94 → 0,77, forrada. Rígida em Hips. */
const hem = () => surface(20, 3, (u, v) => {
  const a = lerp(0.75, 2 * PI - 0.75, u), y = lerp(0.945, 0.77, v), hw = lerp(0.152, 0.19, v ** 0.8), hd = lerp(0.108, 0.136, v ** 0.8);
  const ca = Math.cos(a), sa = Math.sin(a), q = (Math.abs(ca) ** 2.6 + Math.abs(sa) ** 2.6) ** (-1 / 2.6);
  return V(sa * q * hw, y - 0.006 * Math.sin(3 * a) * v, ca * q * hd);
});
/** Chapéu: aba que cai na frente e atrás, copa com vinco central e beliscões na frente. */
const brimSheet = () => surface(28, 4, (u, v) => {
  const a = 2 * PI * u, r = lerp(0.094, 0.17, v);
  return V(Math.sin(a) * r * 0.96, HAT_Y - 0.012 * v * v * Math.cos(2 * a) - 0.003 * v - 0.012 * v * v * Math.max(0, Math.cos(a)), Math.cos(a) * r * 1.04);
});
const crownSheet = () => surface(20, 6, (u, v) => {
  const a = 2 * PI * u, top = sm(v, 0.78, 1), side = v / 0.78, r = (0.1 - 0.008 * sm(side, 0.1, 1)) * Math.sqrt(Math.max(0, 1 - (top ** 1.6))) + 0.001;
  let x = Math.sin(a) * r * 0.94, z = Math.cos(a) * r * 1.06;
  const front = Math.max(0, Math.cos(a)) * sm(v, 0.4, 0.8); // beliscões: a frente da copa afunda em dois lados
  x *= 1 - 0.1 * front * g1(Math.abs(Math.sin(a)) - 0.5, 0.35);
  const dent = 0.016 * g1(x / 0.03, 1) * sm(v, 0.55, 0.9); // vinco central de frente para trás
  return V(x, HAT_Y + 0.088 * Math.min(v / 0.78, 1) ** 0.8 * (1 - 0.05 * top) + 0.012 * top - dent, z);
});

export default {
  kind: 'hero', rig: { shoulder: 0.22 }, atlas: 512, runSpeed: 7.2, height: 1.762, brim: { y: HAT_Y, r: 0.17 },
  clips: (A) => {
    const stance = { // malandro à vontade: mão esquerda perto do bolso, a direita (navalha) solta
      Spine: [2, 0, 0], Head: [0, 0, 3],
      LeftUpLeg: [-4, 0, 5], LeftLeg: [8, 0, 0], LeftFoot: [-4, 0, -5], RightUpLeg: [-2, 0, -5], RightLeg: [6, 0, 0], RightFoot: [-4, 0, 5],
      LeftArm: [27, -27, -29], LeftElbow: 63, RightArm: [20, 13, 34], RightElbow: 55,
    };
    const g = (t) => A.osc(t, 2.4, 1); // ginga: +1 peso na esquerda, −1 na direita
    const base = A.heroBase({
      stance, upright: 'RightHand',
      idle: (t) => ({ // o peso balança, o quadril gira e o peito contragira; o joelho da perna livre dobra
        hips: [0.03 * g(t), 0, 0], Hips: [0, 8 * g(t), 0], Spine: [0, -6 * g(t), 0], Chest: [0, -6 * g(t), 0], Head: [0, 4 * g(t), 0],
        LeftLeg: [-6 * g(t), 0, 0], RightLeg: [6 * g(t), 0, 0],
      }),
      run: { cycle: 0.5, stride: 44, lean: 8, bounce: 0.06, swing: 35 }, // passos leves e quicados
      dodge: 'au',
      arrive: [[2.3, { RightArm: [-87, 58, 4], RightElbow: 104, Head: [-4, 0, 0] }, 'out'], [2.5, {}]], // ajeita a aba do panamá
    });
    const { plant, clip, level, DUR } = A;
    const keep = (p) => ({ ...p, RightHand: level(p, 'RightHand', [0, 0, p.rollElbow ?? 0]) }); // a lâmina segue para a frente; rollElbow (nome terminado em Elbow: o anim.mjs zera como número, não como tripla) gira o fio (+90 = para a esquerda)
    const S = plant(stance);
    // Pose = stance + canais dados, pé no chão; dx/dy/dz movem o Hips (dy > 0 = pulo).
    const P = (d, { dx = 0, dy = 0, dz = 0, toe, roll = 0 } = {}) => { const p = plant({ ...stance, ...d }, toe); return { ...p, rollElbow: roll || d.roll || 0, hips: [p.hips[0] + dx, p.hips[1] + dy, p.hips[2] + dz] }; };
    const crouch = (l, wide = 8) => ({ LeftUpLeg: [-l, 0, wide], LeftLeg: [l * 1.5, 0, 0], LeftFoot: [-l * 0.5, 0, -wide], RightUpLeg: [-l, 0, -wide], RightLeg: [l * 1.5, 0, 0], RightFoot: [-l * 0.5, 0, wide] });
    const opt = { base: S, post: keep };
    // Light1: navalhada horizontal, da direita para a esquerda (o braço abre atrás e varre à frente do corpo)
    const L1 = clip('Light1', DUR.Light1, [
      [0.06, P({ Hips: [0, -30, 0], Spine: [3, -10, 0], Chest: [0, -8, 0], Head: [-2, 20, 0], RightArm: [-80, -50, 50], RightElbow: 20 }, { dz: -0.02, roll: 90 }), 'out'],
      [0.12, P({ Hips: [0, 35, 0], Spine: [5, 10, 0], Chest: [2, 6, 0], Head: [-2, -24, 0], RightArm: [-90, 40, 10], RightElbow: 5, LeftArm: [10, 0, -35], LeftElbow: 60 }, { dz: 0.07, roll: 90 }), 'in'],
      [0.2, P({ Hips: [0, 42, 0], Spine: [6, 12, 0], Chest: [2, 8, 0], Head: [-2, -28, 0], RightArm: [-80, 60, 0], RightElbow: 25, LeftArm: [10, 0, -35], LeftElbow: 60 }, { dz: 0.06, roll: 90 }), 'out'],
      [0.3, P({ Hips: [0, 16, 0], Spine: [3, 4, 0], Head: [-2, -8, 0], RightArm: [-30, 30, 30], RightElbow: 40 }, { dz: 0.02 }), 'io'],
      [DUR.Light1, S],
    ], opt);
    // Light2: revés da esquerda para a direita, com meio passo à frente
    const L2 = clip('Light2', DUR.Light2, [
      [0.06, P({ Hips: [0, 38, 0], Spine: [3, 10, 0], Chest: [0, 8, 0], Head: [-2, -22, 0], RightArm: [-75, 65, 0], RightElbow: 25, LeftUpLeg: [-14, 0, 5], LeftLeg: [18, 0, 0], RightUpLeg: [8, 0, -5] }, { dz: -0.02, roll: -90 }), 'out'],
      [0.12, P({ Hips: [0, -32, 0], Spine: [5, -10, 0], Chest: [2, -6, 0], Head: [-2, 26, 0], RightArm: [-90, -45, 55], RightElbow: 5, LeftUpLeg: [-26, 0, 5], LeftLeg: [30, 0, 0], RightUpLeg: [10, 0, -6], RightLeg: [14, 0, 0] }, { dz: 0.1, roll: -90 }), 'in'],
      [0.2, P({ Hips: [0, -40, 0], Spine: [6, -12, 0], Chest: [2, -8, 0], Head: [-2, 28, 0], RightArm: [-80, -60, 70], RightElbow: 25, LeftUpLeg: [-26, 0, 5], LeftLeg: [30, 0, 0], RightUpLeg: [10, 0, -6], RightLeg: [14, 0, 0] }, { dz: 0.09, roll: -90 }), 'out'],
      [0.3, P({ Hips: [0, -12, 0], Spine: [3, -4, 0], RightArm: [0, 0, 40], RightElbow: 40 }, { dz: 0.03 }), 'io'],
      [DUR.Light2, S],
    ], opt);
    // Light3: martelo (chute circular de capoeira): a perna direita sobe aberta (0,06) e vem estendida à frente, na altura do quadril (0,12)
    const kick = (d) => ({ Spine: [-4, 0, 6], Chest: [0, 0, 4], ...d });
    const L3 = clip('Light3', DUR.Light3, [
      [0.06, P(kick({ Hips: [0, -40, 0], Head: [-2, 30, 0], LeftUpLeg: [-6, 0, 3], LeftLeg: [14, 0, 0], RightUpLeg: [-50, 0, -75], RightLeg: [70, 0, 0], RightFoot: [10, 0, 0], LeftArm: [-20, 0, -80], LeftElbow: 40, RightArm: [-10, 0, 70], RightElbow: 20 })), 'out'],
      [0.12, P(kick({ Hips: [0, 25, 0], Spine: [-8, 8, 14], Head: [-4, -20, 0], LeftUpLeg: [-6, 0, 3], LeftLeg: [14, 0, 0], RightUpLeg: [-92, 20, -18], RightLeg: [4, 0, 0], RightFoot: [-10, 0, 0], LeftArm: [-20, 0, -80], LeftElbow: 40, RightArm: [-10, 0, 80], RightElbow: 20 })), 'in'],
      [0.2, P(kick({ Hips: [0, 45, 0], Spine: [-6, 10, 12], Head: [-4, -25, 0], LeftUpLeg: [-6, 0, 3], LeftLeg: [14, 0, 0], RightUpLeg: [-86, 30, -14], RightLeg: [14, 0, 0], RightFoot: [-4, 0, 0], LeftArm: [-20, 0, -75], LeftElbow: 40, RightArm: [-10, 0, 75], RightElbow: 20 })), 'out'],
      [0.3, P({ Hips: [0, 15, 0], RightUpLeg: [-30, 0, -10], RightLeg: [40, 0, 0] }), 'io'],
      [DUR.Light3, S],
    ], opt);
    // Heavy: meia-lua de compasso: agacha girando para trás com a mão esquerda no chão (0,28) e varre a perna para a frente (contato 0,40)
    const down = { LeftArm: [30, 0, -10], LeftElbow: 5, RightArm: [-30, 0, 90], RightElbow: 10, Head: [-25, 0, 0] };
    const H = clip('Heavy', DUR.Heavy, [
      [0.28, P({ ...crouch(70, 6), ...down, Hips: [0, -160, 0], Spine: [60, 0, 0], Chest: [10, 0, 0], RightUpLeg: [-20, 0, -30], RightLeg: [60, 0, 0] }), 'io'],
      [0.4, P({ ...crouch(60, 6), ...down, Hips: [0, 20, 0], Spine: [50, 0, 0], Chest: [8, 0, 0], RightUpLeg: [-85, -5, -20], RightLeg: [5, 0, 0], RightFoot: [-10, 0, 0] }, { dz: 0.05 }), 'in'],
      [0.48, P({ ...crouch(60, 6), ...down, Hips: [0, 28, 0], Spine: [40, 0, 0], RightUpLeg: [-75, 5, -15], RightLeg: [20, 0, 0] }, { dz: 0.05 }), 'out'],
      [DUR.Heavy, S],
    ], opt);
    // Special "Navalhada relâmpago": carga agachada com a navalha no quadril esquerdo (0,22); cinco cortes (0,30 horizontal, 0,42 revés,
    // 0,54 diagonal para baixo, 0,66 diagonal para cima, 0,78 horizontal larga com passo), cada um com 0,04 de antecipação e giro de quadril ±25°.
    const cut = (arm, yaw, d = {}, dz = 0.05) => P({ ...crouch(14, 9), Hips: [0, yaw, 0], Spine: [5, yaw * 0.3, 0], Chest: [2, yaw * 0.2, 0], Head: [-3, -yaw * 0.7, 0], LeftArm: [10, 0, -40], LeftElbow: 50, ...arm, ...d }, { dz });
    const SP = clip('Special', DUR.Special, [
      [0.22, P({ ...crouch(26, 10), Hips: [0, -30, 0], Spine: [12, -10, 0], Chest: [4, -8, 0], Head: [-3, 25, 0], RightArm: [-15, 80, 45], RightElbow: 85, LeftArm: [-25, -20, -40], LeftElbow: 70 }, { dz: -0.03 }), 'io'],
      [0.26, cut({ RightArm: [-70, -40, 60], RightElbow: 30, roll: 90 }, -25, {}, 0), 'out'],
      [0.30, cut({ RightArm: [-90, 35, 10], RightElbow: 5, roll: 90 }, 25), 'in'],
      [0.38, cut({ RightArm: [-80, 55, 0], RightElbow: 30, roll: 90 }, 28), 'out'],
      [0.42, cut({ RightArm: [-92, -35, 50], RightElbow: 5, roll: -90 }, -25), 'in'],
      [0.50, cut({ RightArm: [-55, -50, 60], RightElbow: 40, roll: -90 }, -28), 'out'],
      [0.54, cut({ RightArm: [-45, 10, 5], RightElbow: 5, roll: 45 }, 25), 'in'], // diagonal para baixo
      [0.62, cut({ RightArm: [-30, 25, 10], RightElbow: 30, roll: 45 }, 28), 'out'],
      [0.66, cut({ RightArm: [-130, -15, 40], RightElbow: 5, roll: -45 }, -25), 'in'], // diagonal para cima
      [0.74, cut({ RightArm: [-110, -25, 70], RightElbow: 30, roll: -45 }, -28), 'out'],
      [0.78, cut({ RightArm: [-90, 60, 0], RightElbow: 5, roll: 90 }, 40, { LeftUpLeg: [-34, 0, 9], LeftLeg: [38, 0, 0], RightUpLeg: [5, 0, -9], RightLeg: [10, 0, 0] }, 0.14), 'in'], // larga, com passo
      [0.9, S, 'out'],
    ], opt);
    const own = new Set(['Light1', 'Light2', 'Light3', 'Heavy', 'Special']);
    return [...Object.values(base).filter((k) => !own.has(k.name)), L1, L2, L3, H, SP];
  },
  model(c) {
    WRIST = c.J('LeftHand'); FOOT = c.J('LeftFoot');
    const { head, handle } = body(c, {
      skin: SKIN, width: W, grip: 0.012, top: R('Tronco', torsoP), arm: R('Braco', armP), leg: R('Perna', legP, { density: 0.7 }),
      shoe: { kind: 'shoe', r: R('Sapato', shoeP) },
      face: { eye: { iris: 0x3a2414 }, lip: { smile: 1 }, beard: 'bigode-fino' },
    });
    HANDLE = handle;
    // Cabelo preto curto, repartido de lado
    c.part(scalp(head, { front: 0.16, side: 0.33, back: 0.72 }), 'Head', R('Cabelo', hairP));

    // Barra do paletó (rígida, forrada) e as duas abas da frente em mola (Skirt_0, Skirt_1)
    const h = hem(), suitR = R('Barra', (p, n, uv, isl) => linen(p, n, uv, isl), { density: 0.7 }), inR = R('BarraForro', flat(0xcfc8bc), { density: 0.4 });
    c.part(h, 'Hips', suitR);
    c.part(lined(h), 'Hips', inR);
    for (const s of [1, -1]) {
      strip(c, 'Skirt', 'Hips', suitR, inR, { top: V(s * 0.078, 0.945, 0.104), down: V(s * 0.08, -1, 0.07), side: V(1, 0, -s * 0.2), out: V(0, 0, 1), length: 0.2, width: 0.085, taper: 0.9, segs: 1, rows: 4 });
    }
    // Nó da gravata e lenço vermelho no bolso do peito (esquerda do personagem)
    c.part(ellipsoid(V(0, 1.425, zFront(0, 1.425) + 0.002), [0.017, 0.016, 0.012], 8, 6), 'Chest', R('Gravata', (p) => mul(RED, 0.9 + 0.3 * noise(p.x * 200, p.y * 200, 1)), { density: 0.6 }));
    const hk = surface(2, 1, (u, v) => V(0.125 + lerp(-0.017, 0.017, u) * (1 - 0.3 * v), 1.283 + 0.032 * v + 0.006 * u * v, zFront(0.125, 1.283) + 0.016 + 0.006 * v));
    c.part(lined(hk, 0.002), 'Chest', R('LencoV', flat(0xd8d0c4), { density: 0.3 }));
    c.part(hk, 'Chest', R('Lenco', (p, n, uv) => mix(mul(RED, 1.1), RED_DK, 0.5 * sm(Math.sin(uv[0] * 18), 0.3, 0.9)), { density: 0.5 }));

    // Chapéu panamá (rígido na cabeça), faixa vermelha pintada e laço no lado esquerdo
    const brim = brimSheet();
    c.part(brim, 'Head', R('Aba', brimP(false), { density: 0.8 }));
    c.part(lined(brim, 0.004), 'Head', R('AbaForro', brimP(true), { density: 0.5 }));
    c.part(crownSheet(), 'Head', R('Copa', crownP, { density: 0.8 }));
    const bowR = R('Laco', (p) => mul(RED, 0.85 + 0.3 * noise(p.x * 250, p.y * 250, 3)), { density: 0.6 });
    for (const s of [1, -1]) c.part(ellipsoid(V(0, 0, 0), [0.004, 0.012, 0.022], 6, 5).rotateX(s * 0.45).translate(0.1, HAT_Y + 0.017, 0.022 + s * 0.02), 'Head', bowR); // laço: duas alças achatadas
    c.part(ellipsoid(V(0.104, HAT_Y + 0.017, 0.022), [0.006, 0.009, 0.007], 6, 5), 'Head', bowR);

    // Navalha de prata na mão direita: cabo de ébano no punho (eixo Z) e lâmina aberta para a frente, fio para baixo
    const hx = handle.x, hy = handle.y, hz = handle.z;
    c.part(new THREE.CylinderGeometry(0.0105, 0.0105, 0.115, 6).rotateX(PI / 2).translate(hx, hy, hz), 'RightHand', R('Cabo', flat(0x2b1a12), { density: 0.4 }));
    for (const z of [-0.0575, 0.0575]) c.part(ellipsoid(V(hx, hy, hz + z), [0.0115, 0.0115, 0.004], 5, 4), 'RightHand', silverR); // espiga
    c.part(new THREE.BoxGeometry(0.0035, 0.019, 0.12).translate(hx, hy - 0.002, hz + 0.118), 'RightHand', silverR);
  },
};

