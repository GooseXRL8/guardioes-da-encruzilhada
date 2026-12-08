// Tranca-Ruas (plano §7): protetor de pele escura, cavanhaque, camisa carvão de mangas dobradas, faixa vermelha com nó no quadril,
// calça de dobras no joelho, botas de cano dobrado com fivela de prata, capa preta forrada de cetim vermelho (damasco tom sobre
// tom), gola alta vermelha, corrente de ferro no peito (fecho) e na mão direita (arma, 10 elos), chave antiga no cinto e chapéu
// de aba larga com copa vincada. Molas: Cape 3×3, Chain 1×5, Skirt 2×1 (pontas da faixa) = 16. Clipes próprios da F2 (anim.mjs).
import { THREE, V, PI } from '../gen/three.mjs';
import { R } from '../gen/atlas.mjs';
import { body } from '../gen/body.mjs';
import { surface, ellipsoid, lined, cape, strip, clothBones, g1, MALE } from '../gen/shapes.mjs';
import { fabric, damask, iron, silver, stitch, skin, mix, sm, noise, fbm, hex } from '../gen/paint.mjs';

const { lerp } = THREE.MathUtils;
const SKIN = 0x5a3825, LINK = 0.042, RED = hex(0x8b0f14), RED_HI = hex(0xc4323a);
let HANDLE; // ponto do cabo da mão direita (model() grava, clips() lê)
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

// ---------- Pintura ----------

const skinP = (p) => skin(SKIN, p);
// Camisa carvão (sal e pimenta fino) e calça preta de lã; a calça tem vincos horizontais no joelho.
const shirt = fabric(0x252429, { motif: (c, x, y) => mul(c, 0.9 + 0.2 * noise(x / 0.002, y / 0.004, 5)) });
const kneeCrease = (c, p) => mul(c, 1 + 0.12 * g1(p.y - 0.53, 0.03) * Math.sin(p.y * 330 + 6 * Math.abs(p.x)) * (0.4 + 0.6 * sm(p.z, -0.02, 0.05)));
const trousers = fabric(0x1f1e25, { motif: (c, x, y, p) => kneeCrease(c, p) });
const leather = fabric(0x261a12, { hi: 0xb8a490 });
const SHIRT_Y = 0.93, SLEEVE_END = 0.475; // barra da camisa (y) e fim da manga dobrada (m desde o peito)

// V do decote: pele no pescoço e no peito aberto (a gola vermelha fica por cima).
const vNeck = (p) => p.y > 1.45 - 0.025 * sm(p.z, 0, 0.09) || (p.z > 0 && p.y > 1.34 + 1.6 * Math.abs(p.x));
function torsoP(p, n, uv, isl) {
  if (vNeck(p)) return skinP(p);
  if (p.y < SHIRT_Y) return mul(trousers(p, n, uv, isl), 1 - 0.35 * sm(p.y, SHIRT_Y - 0.03, SHIRT_Y)); // sombra da barra da camisa
  let c = shirt(p, n, uv, isl);
  const d = p.y - (1.34 + 1.6 * Math.abs(p.x)); // distância vertical da borda do V
  if (p.z > 0 && d < 0.04) c = mix(c, mul(c, 1.35), 0.8 * (1 - sm(d, 0.004, 0.012))); // lapela virada
  if (p.z > 0.05 && Math.abs(p.x) < 0.02 && p.y < 1.34) { // pala e botões
    c = mul(c, 1 - 0.25 * sm(0.004 - Math.abs(p.x), 0, 0.004));
    for (const y of [1.27, 1.19, 1.11, 1.03]) c = mix(c, hex(0x8a8d92), 1 - sm(Math.hypot(p.x, p.y - y), 0.004, 0.0055));
  }
  return c;
}
// Manga dobrada até o antebraço (uv[1]·Lv = m desde o peito): barra virada, mais clara, com pesponto; embaixo, pele.
function armP(p, n, uv, isl) {
  const d = uv[1] * isl.Lv;
  if (d > SLEEVE_END + 0.003) return skinP(p);
  let c = shirt(p, n, uv, isl);
  const cuff = d > SLEEVE_END - 0.045;
  if (cuff) c = mix(mul(c, 1.25), mul(c, 0.55), 0.7 * sm(d, SLEEVE_END - 0.004, SLEEVE_END));
  return mix(c, mul(c, 1.8), 0.7 * stitch(d - (SLEEVE_END - 0.03), uv[0] * isl.Lu));
}
// Perna: calça até y 0,41 e bota de couro abaixo, com a correia da fivela (y ≈ 0,23) e desgaste no joelho da bota.
function legP(p, n, uv, isl) {
  if (p.y >= 0.41) return trousers(p, n, uv, isl);
  let c = leather(p, n, uv, isl);
  c = mix(c, hex(0x5a4430), 0.35 * sm(noise(p.x * 60, p.y * 60, p.z * 60), 0.62, 0.8));
  const strap = sm(0.017 - Math.abs(p.y - 0.23), 0, 0.004);
  return mix(c, hex(0x0e0906), strap);
}
// Sapato (e o cano dobrado, y > 0,3): sola escura, biqueira e salto gastos; dobra mais clara com pesponto.
function shoeP(p, n, uv, isl) {
  if (p.y > 0.3) { // dobra do cano
    const d = 0.41 - p.y;
    return mix(mul(leather(p, n, uv, isl), 1.5), hex(0x6a5038), 0.5 * stitch(d - 0.012, p.x * 3 + p.z * 3, 0.012));
  }
  if (p.y < 0.013) return hex(0x110c09);
  let c = leather(p, n, uv, isl);
  const toe = sm(p.z, 0.1, 0.16), heel = sm(-p.z, 0.03, 0.06) * (1 - sm(p.y, 0.05, 0.09));
  return mix(c, hex(0x5e4a38), (toe + heel) * 0.55 * sm(fbm(p, 50), 0.4, 0.65));
}
// Cetim vermelho: fios longos mais claros em faixas (brilho de cetim), mais fortes onde o pano dobra.
const satin = (k = 1) => (p, n, uv, isl) => {
  const x = uv[0] * isl.Lu, y = uv[1] * isl.Lv, s = Math.sin(x * 70 + 5 * noise(x * 8, y * 2, 3)) * 0.5 + 0.5;
  return mix(mul(RED, 0.8 + 0.3 * fbm(p ?? { x, y, z: 0 }, 5)), RED_HI, k * 0.55 * sm(s, 0.55, 1) * (0.5 + 0.5 * Math.max(0, n?.y ?? 0.5)));
};
// Capa: preto com damasco tom sobre tom.
const capeP = fabric(0x0b0a0c, { hi: 0x6a7090, motif: (c, x, y) => mix(c, hex(0x2a2730), 0.6 * damask(x, y)) });
// Feltro do chapéu: preto com a borda da aba gasta (cinza); faixa vermelha com pesponto na copa.
const BAND = [1.672, 1.704];
function crownP(p, n, uv, isl) {
  let c = mul(hex(0x0d0d0e), 0.85 + 0.3 * fbm(p, 40));
  if (p.y > BAND[0] + 0.003 && p.y < BAND[1]) c = mix(mul(RED, 0.9 + 0.2 * noise(p.x * 200, p.z * 200, 4)), mul(RED, 0.6), stitch(Math.abs(p.y - 1.69) - 0.011, Math.atan2(p.x, p.z) * 0.1));
  return mix(c, hex(0x37332f), 0.5 * sm(fbm(p, 60), 0.55, 0.8) * sm(p.y, 1.75, 1.78)); // lustro no vinco do alto
}
const brimP = (under) => (p, n, uv, isl) => {
  const d = (1 - uv[1]) * isl.Lv; // m até a borda da aba
  const c = mul(hex(0x0d0d0e), (under ? 0.7 : 1) * (0.85 + 0.3 * fbm(p, 40)));
  return mix(c, hex(0x3c3833), (under ? 0.5 : 0.85) * (1 - sm(d, 0.002, 0.025)) * sm(fbm(p, 80), 0.3, 0.6)); // desgaste na borda
};
// Ferro e prata: swatch (sem luz pintada); o brilho corre em volta do tubo (v do uv de elos e hastes).
const ironR = R('Ferro', (c, n, uv) => iron([uv[1], uv[0]]), { swatch: 32, lit: false });
const silverR = R('Prata', (c, n, uv) => silver([uv[1], uv[0]]), { swatch: 16, lit: false });

// ---------- Peças ----------

const sm3 = (y, a, b) => sm(y, a, b);
// Interpolação linear do perfil MALE em y → [meia-largura, meia-profundidade] (o tronco usa Catmull-Rom; a faixa fica 1 cm por fora).
const prof = (y) => {
  const i = Math.max(0, MALE.findLastIndex((r) => r[0] <= y)), a = MALE[i], b = MALE[Math.min(i + 1, MALE.length - 1)], t = b[0] > a[0] ? (y - a[0]) / (b[0] - a[0]) : 0;
  return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
};
const ringAt = (y, k, off, a) => { // ponto do tronco superelíptico (largura 1,05) no ângulo a (0 = frente), `off` m para fora
  const [hw, hd] = prof(y), ca = Math.cos(a), sa = Math.sin(a), q = (Math.abs(ca) ** 2.6 + Math.abs(sa) ** 2.6) ** (-1 / 2.6);
  return V(sa * (q * hw * k + off), y, ca * (q * hd * k + off));
};

/** Faixa vermelha em volta da cintura (y 0,955–1,05), costura atrás. */
const sashBand = () => surface(24, 3, (u, v) => ringAt(lerp(0.955, 1.05, v), 1.05, 0.011, PI + 2 * PI * u));
/** Gola alta: tronco de cone aberto na frente (≈ 50°), do ombro ao queixo, forrada. */
const collar = () => surface(14, 3, (u, v) => {
  const a = PI + lerp(-(PI - 0.45), PI - 0.45, u), y = lerp(1.435, 1.56, v), r = lerp(1, 0.66, v);
  return V(Math.sin(a) * 0.15 * r * (1 + 0.1 * v), y + 0.008 * v * Math.cos(2 * a), Math.cos(a) * 0.115 * r * (1 + 0.1 * v) - 0.008);
});

/** Chapéu de aba larga: aba que sobe nas laterais e cai na frente e atrás, copa vincada (dobra no alto) e faixa pintada. */
const brimSheet = () => surface(28, 4, (u, v) => {
  const a = 2 * PI * u, r = lerp(0.092, 0.232, v);
  return V(Math.sin(a) * r, 1.672 - 0.016 * v * v * Math.cos(2 * a) - 0.004 * v, Math.cos(a) * r * 1.02);
});
const crownSheet = () => surface(20, 6, (u, v) => {
  const a = 2 * PI * u, top = sm(v, 0.78, 1), side = v / 0.78, r = (0.101 - 0.012 * sm(side, 0.1, 1)) * Math.sqrt(Math.max(0, 1 - (top ** 1.6))) + 0.001;
  const x = Math.sin(a) * r * 0.92 * (1 - 0.08 * v), z = Math.cos(a) * r * 1.08;
  const dent = 0.03 * Math.exp(-((x / 0.03) ** 2)) * sm(v, 0.55, 0.9); // vinco no alto, de frente para trás
  return V(x, 1.672 + 0.113 * Math.min(v / 0.78, 1) ** 0.8 * (1 - 0.1 * top) + 0.016 * top - dent, z);
});

export default {
  kind: 'hero', rig: { shoulder: 0.22 }, atlas: 512, runSpeed: 6.0, height: 1.785, brim: { y: 1.672, r: 0.232 },
  clips: (A) => {
    const stance = { // pés afastados, joelhos flexionados, punho esquerdo no cinto, a direita baixa com a corrente
      Spine: [4, 0, 0], Chest: [2, 0, 0], Head: [-3, 0, 0],
      LeftUpLeg: [-8, 0, 7], LeftLeg: [12, 0, 0], LeftFoot: [-4, 0, -7], RightUpLeg: [-8, 0, -7], RightLeg: [12, 0, 0], RightFoot: [-4, 0, 7],
      LeftArm: [45, -40, -3], LeftElbow: 88, RightArm: [11, 9, 36], RightElbow: 39,
    };
    const w = (t) => A.osc(t, 2.4, 1);
    const base = A.heroBase({
      stance,
      upright: 'RightHand', // mão no giro do repouso: a corrente pende reta
      idle: (t) => ({ // troca o peso de perna; a cabeça varre o ambiente
        hips: [0.015 * w(t), 0, 0], Hips: [0, 0, 2 * w(t)], LeftUpLeg: [0, 0, -2 * w(t)], RightUpLeg: [0, 0, -2 * w(t)],
        Head: [0, A.osc(t, 2.4, 8, 0.25), 0],
      }),
      run: { cycle: 0.56, stride: 40, lean: 10, swing: 40, carryR: { RightArm: [20, 0, 38], RightElbow: 25 } }, // o braço esquerdo bombeia; a corrente arrasta
      dodge: 'capa',
      arrive: { LeftArm: [-81, -55, -1], LeftElbow: 102, Head: [-5, 0, 0] }, // levanta a cabeça e toca a aba do chapéu
      kneel: { RightArm: [-7, 11, 21], RightElbow: 97 }, // ajoelhado, a corrente pende sem tocar o chão
    });
    // ---- Golpes próprios (plano §7; contato do leve 0,12, pesado 0,40, especial 0,30) ----
    const { plant, level, at, clip, c } = A, { DUR } = A;
    const keep = (p) => ({ ...p, RightHand: level(p, 'RightHand') }); // a corrente pende reta da mão
    const S = keep(plant(stance));
    // Pose = stance + canais dados, pé no chão; dx/dy/dz movem o Hips depois (dy > 0 = pulo, ponta dos pés: `toe`).
    const P = (d, { dx = 0, dy = 0, dz = 0, toe } = {}) => { const p = plant({ ...stance, ...d }, toe); return { ...p, hips: [p.hips[0] + dx, p.hips[1] + dy, p.hips[2] + dz] }; };
    const crouch = (l, wide) => ({ // agachado e largo: coxa à frente, canela inclinada, pé chato
      LeftUpLeg: [-l, 0, wide], LeftLeg: [l + 0.5 * l, 0, 0], LeftFoot: [-0.5 * l, 0, -wide], RightUpLeg: [-l, 0, -wide], RightLeg: [l + 0.5 * l, 0, 0], RightFoot: [-0.5 * l, 0, wide],
    });
    const tall = { LeftUpLeg: [-2, 0, 6], LeftLeg: [4, 0, 0], LeftFoot: [-2, 0, -6], RightUpLeg: [-2, 0, -6], RightLeg: [4, 0, 0], RightFoot: [-2, 0, 6] };
    // Mão esquerda no cabo (a ≤ 5 cm da direita): busca local sobre braço e cotovelo esquerdos a partir de várias partidas (determinística).
    const meet = (pose) => {
      const goal = at(pose, 'RightHand', HANDLE), mine = c.hand(1);
      const err = (q) => at({ ...pose, ...q }, 'LeftHand', mine).distanceTo(goal);
      let top = null;
      for (const x of [-180, -120, -60, 0]) for (const z of [-90, -45, 0]) for (const el of [0, 60, 120]) {
        let best = { LeftArm: [x, 0, z], LeftElbow: el }, e = err(best);
        for (const step of [32, 16, 8, 4, 2, 1, 0.5]) for (let it = 0; it < 8; it++) {
          let better = false;
          for (let k = 0; k < 4; k++) for (const d of [-step, step]) {
            const q = { LeftArm: [...best.LeftArm], LeftElbow: best.LeftElbow };
            if (k < 3) q.LeftArm[k] += d; else q.LeftElbow = Math.min(150, Math.max(0, q.LeftElbow + d));
            const e2 = err(q);
            if (e2 < e - 1e-6) { best = q; e = e2; better = true; }
          }
          if (!better) break;
        }
        if (!top || e < top.e) top = { e, best };
      }
      return { ...pose, ...top.best };
    };
    const opt = { base: S, post: keep };
    // Light1: chicotada de revés, da direita (aberta atrás) para a frente-esquerda
    const L1 = clip('Light1', DUR.Light1, [
      [0.06, P({ Hips: [0, -25, 0], Spine: [2, -8, 0], Chest: [0, -6, 0], Head: [-3, 18, 0], RightArm: [-70, 0, -10], RightElbow: 50 }, { dz: -0.02 }), 'out'],
      [0.12, P({ Hips: [0, 30, 0], Spine: [4, 8, 0], Chest: [2, 4, 0], Head: [-3, -26, 0], RightArm: [-90, 0, 45], RightElbow: 5 }, { dz: 0.07 }), 'in'],
      [0.2, P({ Hips: [0, 38, 0], Spine: [5, 10, 0], Chest: [2, 6, 0], Head: [-3, -30, 0], RightArm: [-75, 0, 85], RightElbow: 15 }, { dz: 0.06 }), 'out'],
      [0.3, P({ Hips: [0, 14, 0], Spine: [3, 4, 0], Head: [-3, -10, 0], RightArm: [-30, 0, 60], RightElbow: 30 }, { dz: 0.02 }), 'io'],
      [DUR.Light1, S],
    ], opt);
    // Light2: cruzado de esquerda (o tronco gira para a direita no contato; a direita recolhe a corrente)
    const L2 = clip('Light2', DUR.Light2, [
      [0.06, P({ Hips: [0, 20, 0], Spine: [2, 8, 0], Chest: [0, 6, 0], Head: [-3, -14, 0], LeftArm: [-20, -30, -20], LeftElbow: 118, RightArm: [20, 0, 40], RightElbow: 25 }, { dz: -0.02 }), 'out'],
      [0.12, P({ Hips: [0, -30, 0], Spine: [4, -10, 0], Chest: [2, -6, 0], Head: [-3, 28, 0], LeftArm: [-88, 0, -30], LeftElbow: 6, RightArm: [24, 0, 40], RightElbow: 30 }, { dz: 0.07 }), 'in'],
      [0.2, P({ Hips: [0, -34, 0], Spine: [5, -12, 0], Chest: [2, -8, 0], Head: [-3, 30, 0], LeftArm: [-76, 0, -32], LeftElbow: 18, RightArm: [24, 0, 40], RightElbow: 30 }, { dz: 0.06 }), 'out'],
      [0.3, P({ Hips: [0, -10, 0], Spine: [3, -4, 0], Head: [-3, 10, 0], LeftArm: [-20, -30, -10], LeftElbow: 90 }, { dz: 0.02 }), 'io'],
      [DUR.Light2, S],
    ], opt);
    // Light3: pulinho, a corrente sobe atrás (0,06) e desce em diagonal à frente com os joelhos dobrados (0,12)
    const L3 = clip('Light3', DUR.Light3, [
      [0.06, P({ ...tall, Hips: [0, -8, 0], Spine: [-8, 0, 0], Chest: [-6, 0, 0], Head: [-6, 0, 0], RightArm: [-190, 0, 35], RightElbow: 30 }, { dy: 0.05 }), 'out'],
      [0.12, P({ ...crouch(32, 7), Hips: [0, 16, 0], Spine: [22, 6, 0], Chest: [12, 4, 0], Head: [-14, -10, 0], RightArm: [-72, 0, 58], RightElbow: 10 }, { dz: 0.08 }), 'in'],
      [0.2, P({ ...crouch(34, 7), Hips: [0, 20, 0], Spine: [26, 8, 0], Chest: [14, 4, 0], Head: [-14, -12, 0], RightArm: [-40, 0, 50], RightElbow: 20 }, { dz: 0.08 }), 'out'],
      [0.3, P({ ...crouch(14, 7), Hips: [0, 6, 0], Spine: [10, 2, 0], RightArm: [-10, 0, 42], RightElbow: 30 }, { dz: 0.03 }), 'io'],
      [DUR.Light3, S],
    ], opt);
    // Heavy: a corrente sobe sobre a cabeça com as duas mãos, na ponta dos pés (0,28), e bate no chão, agachado e largo (0,40)
    const up = meet(P({ ...tall, LeftFoot: [32, 0, -6], RightFoot: [32, 0, 6], Spine: [-12, 0, 0], Chest: [-10, 0, 0], Head: [-8, 0, 0], RightArm: [-180, 0, 65], RightElbow: 15 }, { toe: 0.16 }));
    const slam = (l, dz) => meet(P({ ...crouch(l, 14), Spine: [10, 0, 0], Chest: [35, 0, 0], Head: [-18, 0, 0], RightArm: [-50, 0, 80], RightElbow: 50 }, { dz }));
    const H = clip('Heavy', DUR.Heavy, [
      [0.28, up, 'io'],
      [0.4, slam(48, 0.14), 'in'],
      [0.48, slam(58, 0.15), 'out'],
      [DUR.Heavy, S],
    ], opt);
    // Special "Corrente de fogo": torce para trás com a corrente erguida (0,25), gira com o braço direito na horizontal (contato 0,30), segura até 0,58
    const spin = (y, extra = {}) => P({ ...crouch(16, 8), Hips: [0, y, 0], Spine: [4, 0, 0], Chest: [2, 0, 0], Head: [-3, 0, 0], RightArm: [0, 0, -45], RightElbow: 0, LeftArm: [8, 0, 40], LeftElbow: 6, ...extra });
    const SP = clip('Special', DUR.Special, [
      [0.25, P({ ...crouch(22, 9), Hips: [0, -60, 0], Spine: [-4, -14, 0], Chest: [-2, -10, 0], Head: [-3, 40, 0], RightArm: [-170, 0, -25], RightElbow: 25, LeftArm: [10, 0, 30], LeftElbow: 40 }, { dz: -0.03 }), 'io'],
      [0.3, spin(-2), 'lin'],
      [0.58, spin(360), 'lin'],
      [DUR.Special, { ...S, Hips: [0, 360, 0] }, 'out'],
    ], { base: S });
    const names = new Set(['Light1', 'Light2', 'Light3', 'Heavy', 'Special']), own = [L1, L2, L3, H, SP];
    return [...Object.values(base).filter((k) => !names.has(k.name)), ...own];
  },
  model(c) {
    const leg = R('Perna', legP, { density: 0.7 });
    const { handle } = body(c, {
      skin: SKIN, width: 1.05, grip: 0.014, top: R('Tronco', torsoP), arm: R('Braco', armP), leg,
      shoe: { kind: 'boot', r: R('Sapato', shoeP) },
      face: { eye: { iris: 0x3a2414 }, brow: { thick: 1.1 }, beard: 'cavanhaque' },
      head: { extra: (q) => 0.004 * g1(q.x, 0.016) * g1(q.y + 0.085, 0.02) * g1(q.z - 0.075, 0.03) }, // cavanhaque esculpido no queixo
    });

    HANDLE = handle;
    // Faixa com nó no quadril esquerdo e duas pontas (Skirt_0, Skirt_1: pendem do Hips)
    const sashR = R('Faixa', satin(0.5), { density: 0.7 }), sashIn = R('FaixaForro', satin(0.3), { density: 0.4 });
    c.part(sashBand(), (p) => { const s = sm3(p.y, 1.0, 1.16); return [['Hips', 1 - s], ['Spine', s]]; }, sashR);
    c.part(ellipsoid(V(0.15, 1.0, 0.087), [0.024, 0.03, 0.026], 8, 6), 'Hips', sashR);
    strip(c, 'Skirt', 'Hips', sashR, sashIn, { top: V(0.158, 0.978, 0.088), down: V(0.25, -1, 0.1), side: V(0, 0, 1), out: V(1, 0, 0.2), length: 0.3, width: 0.05, taper: 0.8, segs: 1, rows: 4 });
    strip(c, 'Skirt', 'Hips', sashR, sashIn, { top: V(0.152, 0.975, 0.07), down: V(0.12, -1, -0.12), side: V(0, 0, 1), out: V(1, 0, -0.1), length: 0.26, width: 0.045, taper: 0.8, segs: 1, rows: 4 });

    // Capa forrada de cetim e gola alta vermelha
    cape(c, R('Capa', capeP, { density: 0.7 }), R('CapaForro', satin(1), { density: 0.4 }), { r0: 0.27, span: 1.25 });
    const col = collar();
    const colR = R('Gola', satin(0.6), { density: 0.7 });
    col.userData.wts = Array.from({ length: col.attributes.position.count }, (_, i) => { const s = sm3(col.attributes.position.getY(i), 1.44, 1.52); return [['Chest', 1 - s], ['Neck', s]]; });
    c.part(col, null, colR);
    const colIn = lined(col, 0.004);
    c.part(colIn, null, R('GolaForro', satin(0.3), { density: 0.4 }));

    // Chapéu (rígido na cabeça)
    const brim = brimSheet();
    c.part(brim, 'Head', R('Aba', brimP(false), { density: 0.8 }));
    c.part(lined(brim, 0.004), 'Head', R('AbaForro', brimP(true), { density: 0.5 }));
    c.part(crownSheet(), 'Head', R('Copa', crownP, { density: 0.8 }));

    // Fecho da capa: corrente de ferro em arco pelo peito, de um ombro ao outro (rígida em Chest)
    for (let i = 0; i < 11; i++) {
      const t = i / 10 * 2 - 1, y = 1.435 - 0.085 * (1 - t * t), x = 0.14 * t, dydx = (0.17 * t) / 0.14, z = 0.098 + 0.035 * (1 - t * t);
      const link = new THREE.TorusGeometry(0.014, 0.0045, 3, 6).scale(1, 1.4, 1);
      if (i % 2) link.rotateY(PI / 2);
      c.part(link.rotateZ(Math.atan2(-1, dydx)).translate(x, y, z), 'Chest', ironR);
    }

    // Chave antiga no cinto (lado direito, presa à faixa)
    const key = [new THREE.TorusGeometry(0.011, 0.003, 3, 8).translate(-0.15, 0.935, 0.115), new THREE.CylinderGeometry(0.004, 0.004, 0.06, 5).translate(-0.15, 0.894, 0.115), new THREE.BoxGeometry(0.02, 0.014, 0.004).translate(-0.158, 0.868, 0.115)];
    for (const g of key) c.part(g, 'Hips', ironR);
    // Fivelas de prata nas botas (lado de fora de cada canela)
    for (const [s, bone] of [[1, 'LeftLeg'], [-1, 'RightLeg']]) c.part(new THREE.BoxGeometry(0.008, 0.032, 0.026).translate(s * 0.151, 0.23, 0.005), bone, silverR);

    // Corrente de ferro na mão direita: 10 elos, 2 por osso (Chain_0_0..4), pendurada do cabo do punho
    const [chain] = clothBones(c, 'Chain', 'RightHand', { us: [0], segs: 5, place: (u, v) => handle.clone().add(V(0, -v * 10 * LINK)) });
    for (let i = 0; i < 10; i++) {
      const link = new THREE.TorusGeometry(0.02, 0.006, 4, 8).scale(1, 1.5, 1);
      if (i % 2) link.rotateY(PI / 2);
      c.part(link.translate(handle.x, handle.y - (i + 0.5) * LINK, handle.z), chain[i >> 1], ironR);
    }
  },
};
