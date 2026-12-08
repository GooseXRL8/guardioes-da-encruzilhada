// Maria Mulambo (plano §7): corpete roxo com amarração, saia de retalhos em 4 fileiras (tijolos lisos, listrados, de bolinhas e xadrez,
// pesponto claro e barra desfiada em zigue-zague), xale roxo com franjas e triângulo nas costas, turbante roxo com coque, três guias
// (vermelha, dourada, branca) de contas pintadas, brincos e pulseiras de contas. Molas: Skirt 8×2 + Shawl 3×2 = 22.
// Clipes próprios da F2 (anim.mjs): chicote do xale (direita e espelhado), meia volta varrendo a saia, xale erguido que estala e Rodopio da saia.
import { THREE, V, PI } from '../gen/three.mjs';
import { R, flat } from '../gen/atlas.mjs';
import { body } from '../gen/body.mjs';
import { ellipsoid, scalp, cape, skirt } from '../gen/shapes.mjs';
import { fabric, patchwork, skin, mix, sm, fbm, hex, stitch, stamp, INK, GOLD } from '../gen/paint.mjs';

const SKIN = 0x5a3825, PURPLE = 0x5b2a86, CREAM = hex(0xf2e6c8);
const TAU = 2 * PI, fract = (x) => x - Math.floor(x);
const skinP = (p) => skin(SKIN, p);
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const PATCH = [0x5b2a86, 0xc0621b, 0x2a8a7e, 0xd8b23a, 0xa0275e, 0x4c7a2b, 0x2d4f9a, 0xb5302a].map(hex);

// ---------- Pintura ----------

// Corpete: pele no pescoço e nos ombros; roxo com decote e cós em ouro fosco; amarração cruzada no meio da frente (ilhoses e cordão claro).
const purple = fabric(PURPLE, { hi: 0xa070d8, lo: 0x24103c });
const NECK_Y = (p) => 1.42 - 0.05 * sm(p.z, 0, 0.09);
function torsoP(p, n, uv, isl) {
  const ny = NECK_Y(p);
  if (p.y > ny) return skinP(p);
  let c = purple(p, n, uv, isl);
  c = mix(c, GOLD, 0.85 * stamp(Math.abs(p.y - (ny - 0.01)) - 0.0035, 0.001)); // debrum do decote
  if (p.z > 0.02 && p.y > 1.07 && p.y < 1.3) {
    const x = Math.abs(p.x), k = Math.round((p.y - 1.07) / 0.022), ey = 1.07 + k * 0.022;
    c = mix(c, hex(0x1c0a2e), 1 - sm(Math.hypot(x - 0.014, p.y - ey), 0.0022, 0.0034)); // ilhós
    if (x < 0.018) c = mix(c, CREAM, 0.85 * (1 - sm(Math.abs(Math.abs(((p.y - 1.07 + (p.x > 0 ? 1 : -1) * x * 0.9) % 0.044) - 0.022) - 0.011), 0.0012, 0.0024))); // cordão cruzado
  }
  if (p.y < 1.07) c = mix(c, GOLD, 0.8 * stamp(Math.abs(p.y - 1.06) - 0.004, 0.001)); // cós
  return c;
}

// Saia de retalhos (patchwork) + barra desfiada: dentes de zigue-zague alternando as cores da paleta e fios claros pintados.
const TOP = 1.05, BOT = 0.12;
function skirtP(p) {
  let c = patchwork(p, { top: TOP, bottom: BOT, rows: 4, cols: 9 });
  const a = Math.atan2(p.x, p.z), d = p.y - (BOT + 0.015 * Math.sin(5 * a)), s = a * 0.46 / 0.06, i = Math.floor(s);
  if (d < 0.035) {
    const tooth = 0.034 * (1 - Math.abs(fract(s) * 2 - 1)); // altura do dente
    c = mix(c, PATCH[(((i * 3 + 1) % 8) + 8) % 8], 0.95 * sm(tooth - d, -0.001, 0.001));
    c = mix(c, CREAM, 0.55 * stamp(Math.abs(fract(s * 5) - 0.5) * 0.012 - 0.0012, 0.0008) * sm(0.012 - d, -0.002, 0.002)); // fios soltos
    c = mix(c, CREAM, 0.8 * stitch(Math.abs(d - 0.038) - 0.0015, a * 0.46)); // pesponto da barra
  }
  return c;
}

// Xale: roxo mais escuro; triângulo de ouro nas costas (borda e miolo mais claro) e franjas pintadas na barra.
const shawlBase = fabric(0x3a1857, { hi: 0x8a5ac0, lo: 0x1a0a2c }), SH_BOT = 1.0;
function shawlP(p, n, uv, isl) {
  let c = shawlBase(p, n, uv, isl);
  const w = 0.2 * (p.y - SH_BOT) / 0.44, e = Math.abs(p.x) - w; // triângulo de ponta para baixo: a largura cresce com a altura
  if (p.z < 0 && p.y > SH_BOT + 0.02) {
    c = mix(c, hex(0x6a3aa0), 0.55 * (1 - sm(e, -0.002, 0.002)));
    c = mix(c, GOLD, 0.9 * stamp(Math.abs(e + 0.012) - 0.003, 0.0008));
  }
  const d = p.y - SH_BOT;
  if (d < 0.07) { // franjas: fios claros e roxos alternados
    const f = Math.abs(fract(Math.atan2(p.x, p.z) * 55) - 0.5);
    c = mix(c, mix(CREAM, hex(0x7a4ab0), f > 0.25 ? 1 : 0), 0.9 * sm(0.05 - d, -0.003, 0.003));
  }
  return c;
}

// Turbante: tecido roxo com dobras torcidas pintadas; faixa clara mais escura embaixo.
const turbanBase = fabric(0x4a1f70, { hi: 0xa070d8, lo: 0x1c0a30 });
const turbanP = (p, n, uv, isl) => {
  const c = turbanBase(p, n, uv, isl), a = Math.atan2(p.x, p.z);
  return mul(c, 0.82 + 0.18 * sm(Math.sin(a * 5 + (p.y - 1.7) * 60), -0.3, 0.8));
};

// Contas pintadas num toro fino (uv[0] ao longo do anel, uv[1] em volta do tubo): N contas, cores em ciclo, brilho redondo por conta.
const beadR = (name, cols, N, d = 1) => R(name, (p, n, uv) => {
  const i = Math.floor(uv[0] * N), f = fract(uv[0] * N), k = hex(cols[i % cols.length]);
  return mul(k, (0.55 + 0.45 * Math.sin(PI * Math.min(1, Math.max(0, f)))) * (0.85 + 0.15 * Math.sin(PI * uv[1])));
}, { swatch: 0, density: d });
const redB = beadR('GuiaVermelha', [0xb3121a, 0xefe9dc, 0xb3121a, 0x7a0a10], 40, 0.6), goldB = beadR('GuiaDourada', [0xd9a42e, 0xf2c86a, 0xd9a42e, 0x9a6a14], 44, 0.6), whiteB = beadR('GuiaBranca', [0xefe9dc, 0xd8d0be], 48, 0.6);
const hairR = R('Cabelo', (p) => mix(hex(0x0d0907), hex(0x2a1e18), 0.5 * fbm(p, 80)), { density: 0.5 });

// ---------- Peças ----------

/** Guia: anel de contas em elipse (rx × rz) na altura y; a frente cai `drop` m. */
const guia = (y, rx, rz, drop, tube = 0.0075) => {
  const g = new THREE.TorusGeometry(1, tube / 1, 4, 26);
  g.scale(rx, rz, 1).rotateX(PI / 2); // elipse no plano XZ; a frente (z+) desce
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) + y - drop * Math.max(0, pos.getZ(i) / rz) ** 2);
  return g;
};
/** Pulseira de contas: anel de raio r no ponto w, em torno do eixo ax. */
const band = (w, ax, r, tube = 0.005) => {
  const g = new THREE.TorusGeometry(r, tube, 4, 14);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), ax.clone().normalize()));
  return g.translate(w.x, w.y, w.z);
};

export default {
  kind: 'hero', rig: { shoulder: 0.185 }, atlas: 512, runSpeed: 6.2, height: 1.728,
  clips: (A) => {
    const stance = { // mãos na cintura, postura altiva
      Spine: [-3, 0, 0], Chest: [-5, 0, 0], Head: [-5, 0, 0],
      LeftUpLeg: [-3, 0, 5], LeftLeg: [5, 0, 0], LeftFoot: [-2, 0, -5], RightUpLeg: [-3, 0, -5], RightLeg: [5, 0, 0], RightFoot: [-2, 0, 5],
      LeftArm: [64, -37, 5], LeftElbow: 97, RightArm: [64, 37, -5], RightElbow: 97,
    };
    const s = (t) => A.osc(t, 2.4, 1);
    const base = A.heroBase({
      stance,
      idle: (t) => ({ // balanço lateral e os ombros rolando
        hips: [0.02 * s(t), 0, 0], Hips: [0, 0, 3 * s(t)], LeftUpLeg: [0, 0, -3 * s(t)], RightUpLeg: [0, 0, -3 * s(t)], Chest: [0, 0, -2 * s(t)],
        LeftShoulder: [0, A.osc(t, 1.2, 4), A.osc(t, 1.2, 3, 0.25)], RightShoulder: [0, A.osc(t, 1.2, 4, 0.5), -A.osc(t, 1.2, 3, 0.75)],
      }),
      run: { cycle: 0.54, stride: 40, lean: 6, swing: 0, carryL: { LeftArm: [5, 0, -28], LeftElbow: 15 }, carryR: { RightArm: [5, 0, 28], RightElbow: 15 } }, // segura as laterais da saia
      dodge: 'giro',
      arrive: [[2.25, { Head: [-5, 30, 0] }], [2.5, { Head: [-5, -15, 0] }]], // mãos na cintura, olhar lento em volta
    });
    const { plant, clip, DUR, mirror } = A;
    const S = plant(stance), opt = { base: S };
    // Chaves em forma crua [t, pose, dz, ease]; `flip` espelha a pose (a stance é simétrica) e o resto sai igual.
    const build = (name, raw, flip = false, end = S) => clip(name, DUR[name], [...raw.map(([t, d, dz = 0, e]) => {
      const q = plant({ ...stance, ...(flip ? mirror(d) : d) });
      return [t, { ...q, hips: [q.hips[0] * (flip ? -1 : 1), q.hips[1], q.hips[2] + dz] }, e];
    }), [DUR[name], end]], opt);
    const lunge = (l, wide = 5) => ({ LeftUpLeg: [-l, 0, wide], LeftLeg: [l * 1.2, 0, 0], LeftFoot: [-l * 0.2, 0, 0], RightUpLeg: [l * 0.35, 0, -wide], RightLeg: [l * 0.3, 0, 0] });
    const holdL = { LeftArm: stance.LeftArm, LeftElbow: 97 };

    // Light1: chicote com a ponta do xale na direita: o braço arma atrás do ombro (0,06) e estala para a frente e para baixo (0,12)
    const w1 = [
      [0.06, { ...holdL, Hips: [0, -14, 0], Chest: [-4, -8, 0], Head: [-3, 8, 0], RightArm: [-140, 15, 28], RightElbow: 75 }, -0.02, 'out'],
      [0.12, { ...holdL, Hips: [0, 14, 0], Chest: [8, 10, 0], Head: [2, -8, 0], RightArm: [-85, -12, 18], RightElbow: 4, ...lunge(14) }, 0.07, 'in'],
      [0.2, { ...holdL, Hips: [0, 18, 0], Chest: [10, 12, 0], Head: [2, -10, 0], RightArm: [-55, -10, 22], RightElbow: 12, ...lunge(14) }, 0.06, 'out'],
      [0.3, { ...holdL, Hips: [0, 6, 0], RightArm: [30, 20, 5], RightElbow: 90 }, 0.02, 'io'],
    ];
    const L1 = build('Light1', w1), L2 = build('Light2', w1, true); // Light2: o mesmo com a esquerda (mirror)

    // Light3: meia volta varrendo a saia com os braços abertos; Hips y recua −30 (0,06), chega a 180 em 0,12 e fecha a volta em 360
    const open = { LeftArm: [-8, 0, -12], LeftElbow: 8, RightArm: [-8, 0, 12], RightElbow: 8 };
    const L3 = clip('Light3', DUR.Light3, [
      [0.06, { ...stance, ...open, Hips: [0, -30, 0], Chest: [0, -6, 0], Head: [-4, 12, 0], ...lunge(6) }, 'out'],
      [0.12, { ...stance, ...open, Hips: [0, 180, 0], Chest: [-4, 0, 0], Head: [-4, 0, 0], ...lunge(18) }, 'in'],
      [0.2, { ...stance, ...open, Hips: [0, 230, 0], ...lunge(14) }, 'out'],
      [0.3, { ...stance, ...open, Hips: [0, 320, 0] }, 'io'],
      [DUR.Light3, { ...S, Hips: [0, 360, 0] }],
    ].map(([t, d, e]) => { const q = plant(d); return [t, { ...q, hips: [q.hips[0], q.hips[1], t > 0.1 && t < 0.25 ? q.hips[2] + 0.06 : q.hips[2]] }, e]; }), opt);

    // Heavy: o xale sobe acima da cabeça com as duas mãos (0,28, peito arqueado); em 0,40 estala para baixo e para a frente, agachada
    const up = { LeftArm: [-165, -10, -22], LeftElbow: 25, RightArm: [-165, 10, 22], RightElbow: 25 };
    const slam = { LeftArm: [-62, 0, -14], LeftElbow: 6, RightArm: [-62, 0, 14], RightElbow: 6 };
    const H = build('Heavy', [
      [0.12, { ...up, Hips: [0, 0, 0], Chest: [-4, 0, 0], LeftUpLeg: [-6, 0, 3], LeftLeg: [18, 0, 0], RightUpLeg: [-6, 0, -3], RightLeg: [18, 0, 0] }, -0.03, 'in'],
      [0.28, { ...up, Chest: [-14, 0, 0], Head: [-10, 0, 0], ...lunge(10, 6) }, -0.03, 'io'],
      [0.4, { ...slam, Chest: [28, 0, 0], Head: [8, 0, 0], Spine: [8, 0, 0], ...lunge(46, 8), RightLeg: [24, 0, 0] }, 0.11, 'in'],
      [0.48, { ...slam, Chest: [24, 0, 0], Head: [6, 0, 0], ...lunge(43, 8), RightLeg: [24, 0, 0] }, 0.11, 'out'],
    ]);

    // Special "Rodopio da saia": Hips y 0→720 até 0,30 com os braços abrindo até a horizontal (contato em 0,30); 720→1080 desacelerando até 0,65; base em 0,9
    const sp = (y, arm, extra = {}) => { const q = plant({ ...stance, LeftArm: [-8, 0, -arm], RightArm: [-8, 0, arm], LeftElbow: 8, RightElbow: 8, Hips: [0, y, 0], ...extra }); return q; };
    const SP = clip('Special', DUR.Special, [
      [0.1, { ...plant({ ...stance, Hips: [0, -20, 0], Chest: [8, 0, 0], ...lunge(22, 8), LeftArm: [30, -20, -20], RightArm: [30, 20, 20] }) }, 'io'],
      [0.3, { ...sp(720, 8), }, 'in'],
      [0.65, { ...sp(1080, 8), }, 'out'],
      [DUR.Special, { ...S, Hips: [0, 1080, 0] }, 'io'],
    ], opt);

    const own = new Set(['Light1', 'Light2', 'Light3', 'Heavy', 'Special']);
    return [...Object.values(base).filter((k) => !own.has(k.name)), L1, L2, L3, H, SP];
  },
  model(c) {
    const WRIST = { Left: c.J('LeftHand'), Right: c.J('RightHand') };
    const { head } = body(c, {
      female: true, skin: SKIN, grip: 0, top: R('Tronco', torsoP), leg: R('Perna', skinP, { density: 0.6 }),
      shoe: { kind: 'shoe', r: flat(0x2b1a12) },
      face: { eye: { iris: 0x3a2414, shadow: 0x3a1a4a }, lip: { color: 0x6e1e45 } },
    });

    // Turbante roxo (boné e faixa torcida) com coque; sob ele o couro cabeludo
    c.part(scalp(head, { front: 0.17, side: 0.34, back: 0.7 }), 'Head', hairR);
    const tur = R('Turbante', turbanP);
    c.part(ellipsoid(V(0, 1.678, -0.006), [0.112, 0.06, 0.116], 14, 8), 'Head', tur);
    c.part(new THREE.TorusGeometry(0.108, 0.011, 5, 22).scale(1, 1.06, 1).rotateX(PI / 2 + 0.12).translate(0, 1.668, -0.005), 'Head', tur);
    c.part(ellipsoid(V(0, 1.705, -0.075), [0.048, 0.04, 0.048], 10, 7), 'Head', tur);

    // Saia de retalhos em 4 fileiras, forro roxo escuro, e o xale com franjas
    skirt(c, R('Saia', skirtP), R('SaiaForro', flat(0x2a1244), { density: 0.5 }), { top: TOP, bottom: BOT, chains: 8, tiers: 4, ruffle: 0.012, flare: 0.6 });
    cape(c, R('Xale', shawlP), R('XaleForro', flat(0x241040), { density: 0.5 }), { group: 'Shawl', segs: 2, top: 1.44, bottom: SH_BOT, r0: 0.25, r1: 0.3, span: 1.25, folds: 2.5, cols: 18, rows: 8 });

    // Guias: vermelha, dourada e branca, cada uma mais baixa que a anterior
    [[redB, 1.425, 0.118, 0.085, 0.012], [goldB, 1.405, 0.128, 0.09, 0.03], [whiteB, 1.385, 0.136, 0.095, 0.05]].forEach(([r, y, rx, rz, drop]) => c.part(guia(y, rx, rz, drop), 'Chest', r));

    // Brincos e pulseiras de contas
    for (const s of [1, -1]) {
      c.part(ellipsoid(V(s * 0.1, 1.555, 0.005), [0.009, 0.009, 0.009], 6, 5), 'Head', goldB);
      c.part(ellipsoid(V(s * 0.1, 1.535, 0.005), [0.012, 0.012, 0.012], 6, 5), 'Head', redB);
    }
    for (const side of ['Left', 'Right']) {
      const s = side === 'Left' ? 1 : -1, ax = V(s * Math.SQRT1_2, -Math.SQRT1_2, 0);
      [[-0.03, redB], [-0.018, goldB], [-0.006, whiteB]].forEach(([d, r]) => c.part(band(WRIST[side].clone().addScaledVector(ax, d), ax, 0.034), `${side}ForeArm`, r));
    }
  },
};
