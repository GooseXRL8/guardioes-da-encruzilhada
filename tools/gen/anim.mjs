// Clipes dos personagens: poses-chave em graus, assadas a 30 fps em THREE.AnimationClip (plano §5 trilha B, §6 e §7).
//
// Convenções (todo osso tem repouso identidade; esquerda = +X, frente = +Z; Euler 'XYZ' em graus sobre o repouso):
//   LeftArm z −45 / RightArm z +45 = braços colados ao corpo; Arm x < 0 levanta à frente; Arm y gira o braço caído.
//   LeftElbow / RightElbow (pseudo-ossos) = flexão do cotovelo em graus (> 0 dobra para a frente), aplicada sobre o ForeArm:
//     o ForeArm em Euler puro não dobra como cotovelo, porque o repouso do braço é em "A" a 45°.
//   UpLeg x < 0 = coxa à frente; Leg x > 0 dobra o joelho; Foot x > 0 abaixa a ponta; Spine/Chest x > 0 curva à frente;
//   Head x > 0 olha para baixo; Hips y > 0 gira para a esquerda do personagem.
//   hips: [dx, dy, dz] em metros sobre o repouso (0, 0.95, 0); a trilha Hips.position sai absoluta (com o 0.95).
//   scale: escala do Hips (só no Death que dissolve).
// Pose = { Osso: [x, y, z], LeftElbow: graus, hips: [dx, dy, dz], scale }. Canal ausente = base do clipe (ou repouso).
import assert from 'node:assert';
import { THREE } from './three.mjs';
import { CORE, CLOTH, joints, rig } from './rig.mjs';

export { CORE };
/** Durações dos clipes sincronizados = tempos do Rust (core/src/lib.rs: dur(), kind().windup, STRIKE, abertura). */
export const DUR = { Light1: 0.38, Light2: 0.38, Light3: 0.38, Heavy: 0.70, Special: 0.90, Dodge: 0.35, Hurt: 0.30, Windup: 0.45, Strike: 0.35, Arrive: 2.5, Rise: 2.0 };
/** Momentos de contato (s): o quadro do golpe cai no tick do dano. */
export const HIT = { Light: 0.12, ComboOpen: 0.22, Heavy: 0.40, HeavyLunge: [0.30, 0.40], Special: 0.30, ZeSpecial: [0.30, 0.42, 0.54, 0.66, 0.78] };

const FPS = 30, RAD = Math.PI / 180, ANKLE = 0.08; // tornozelo no repouso: abaixo disso a sola entra no chão
const MAXSTEP = 45; // graus entre amostras: o slerp do mixer vai pelo caminho curto, então giro rápido ganha amostras extras
const PARENT = Object.fromEntries(Object.entries(joints()).map(([n, [p]]) => [n, p]));
// Eixo do cotovelo no espaço do braço: com o braço caído (z ∓45) ele vira o X do mundo, e a flexão leva a mão para a frente.
const HINGE = { Left: new THREE.Vector3(1, 1, 0).normalize(), Right: new THREE.Vector3(1, -1, 0).normalize() };
const LOOP = ['Idle', 'Run', 'Cower', 'Stagger']; // modo 'loop' no jogo (CLIP em src/models.ts); Death é 'once'; o resto, 'sync'
const REQUIRED = {
  hero: ['Idle', 'Run', 'Light1', 'Light2', 'Light3', 'Heavy', 'Special', 'Dodge', 'Hurt', 'Death', 'Arrive'],
  obsessor: ['Idle', 'Run', 'Windup', 'Strike', 'Hurt', 'Death', 'Rise', 'Windup_3', 'Strike_3'],
  human: ['Idle', 'Run', 'Cower', 'Stagger'],
  test: [],
};

// ---------- Poses (funções puras) ----------

/** Seno de período `period` (s); `phase` em frações do ciclo. Para loops fecharem, o período tem de dividir a duração. */
export const osc = (t, period, amp, phase = 0) => amp * Math.sin(2 * Math.PI * (t / period + phase));
const bump = (t, at, w) => Math.exp(-(((t - at) / w) ** 2)); // pulso curto (tiques); ~0 longe de `at`
const zero = (k) => (k === 'scale' ? 1 : k.endsWith('Elbow') ? 0 : [0, 0, 0]);
const swap = (k) => k.replace(/^(Left|Right)/, (s) => (s === 'Left' ? 'Right' : 'Left'));
/** Espelha a pose no plano YZ: troca Left/Right, nega y e z das rotações e o dx do Hips. */
export const mirror = (pose) =>
  Object.fromEntries(Object.entries(pose).map(([k, v]) => [swap(k), !Array.isArray(v) ? v : k === 'hips' ? [-v[0], v[1], v[2]] : [v[0], -v[1], -v[2]]]));
/** Soma poses canal a canal (camadas: base + respiração + tique); scale multiplica. */
export function add(...poses) {
  const r = {};
  for (const p of poses)
    for (const [k, v] of Object.entries(p)) {
      const a = r[k] ?? zero(k);
      r[k] = Array.isArray(v) ? v.map((x, i) => a[i] + x) : k === 'scale' ? a * v : a + v;
    }
  return r;
}
const mix = (a, b, u) => (Array.isArray(a) ? a.map((x, i) => x + (b[i] - x) * u) : a + (b - a) * u);
// 'in' acelera até a chave (golpe), 'out' desacelera (recuperação), 'hold' segura a anterior e salta na chave.
const EASE = { io: (u) => u * u * (3 - 2 * u), in: (u) => u * u, out: (u) => 1 - (1 - u) ** 2, lin: (u) => u, hold: (u) => (u < 1 ? 0 : 1) };

/** Catmull-Rom periódico em u ∈ [0, 1): chaves [[u, valor], …] com a primeira em u = 0. */
function cyc(K, u) {
  const n = K.length, v = (i) => K[(i + n) % n][1];
  let i = n - 1;
  while (i > 0 && K[i][0] > u) i--;
  const s = (u - K[i][0]) / ((i + 1 < n ? K[i + 1][0] : 1) - K[i][0]), [p0, p1, p2, p3] = [v(i - 1), v(i), v(i + 1), v(i + 2)];
  return 0.5 * (2 * p1 + (p2 - p0) * s + (2 * p0 - 5 * p1 + 4 * p2 - p3) * s * s + (3 * p1 - p0 - 3 * p2 + p3) * s ** 3);
}
// Uma perna correndo (graus; u = 0 no toque do calcanhar, apoio até STANCE): coxa, joelho e ponta do pé somada ao pé chato.
const STANCE = 0.35;
const THIGH = [[0, -32], [0.17, -6], [0.35, 22], [0.5, 12], [0.7, -25], [0.85, -44]];
const KNEE = [[0, 18], [0.12, 38], [0.35, 12], [0.55, 100], [0.75, 85], [0.9, 35]];
const TOE = [[0, -8], [0.1, 0], [0.3, 10], [0.4, 35], [0.6, 20], [0.85, 0]];
const THIGH_MEAN = Array.from({ length: 100 }, (_, i) => cyc(THIGH, i / 100)).reduce((a, b) => a + b) / 100;

const euler = new THREE.Euler(), qa = new THREE.Quaternion();
const quat = (e) => new THREE.Quaternion().setFromEuler(euler.set(e[0] * RAD, e[1] * RAD, e[2] * RAD, 'XYZ'));
/** Pose → rotações locais dos 19 ossos (cotovelo aplicado sobre o ForeArm), deslocamento e escala do Hips. */
function local(pose) {
  const q = Object.fromEntries(CORE.map((n) => [n, pose[n] ? quat(pose[n]) : new THREE.Quaternion()]));
  for (const s of ['Left', 'Right']) if (pose[s + 'Elbow']) q[s + 'ForeArm'].premultiply(qa.setFromAxisAngle(HINGE[s], -pose[s + 'Elbow'] * RAD));
  return { q, hips: new THREE.Vector3(...(pose.hips ?? [0, 0, 0])), s: pose.scale ?? 1 };
}
/** FK no rig `c`: posição e orientação de cada osso no espaço do modelo. */
function world(c, { q, hips, s }) {
  const W = {};
  for (const n of CORE) {
    const p = PARENT[n];
    W[n] = p
      ? { p: c.J(n).sub(c.J(p)).multiplyScalar(s).applyQuaternion(W[p].q).add(W[p].p), q: W[p].q.clone().multiply(q[n]) }
      : { p: c.J(n).add(hips), q: q[n].clone() };
  }
  return W;
}
const low = (W) => Math.min(W.LeftFoot.p.y, W.RightFoot.p.y);

// ---------- Amostragem ----------

/** Avaliador de chaves: cada canal interpola só entre as chaves que o citam (antes: a base em t = 0; depois: a última). */
// shortcut: interpola os graus de Euler (é o que deixa o Hips dar 720°); entre triplas muito distantes (mão nivelada por
// level) o osso pode torcer no caminho; se aparecer, ponha uma chave no meio ou use post/upright, que nivelam a cada quadro.
function keyed(keys, base, wrap) {
  assert.ok(keys.every((k, i) => !i || k[0] >= keys[i - 1][0]), 'chaves fora de ordem');
  const ch = {};
  for (const [t, pose, ease = 'io'] of keys) {
    assert.ok(EASE[ease], `ease desconhecido: ${ease}`);
    for (const [k, v] of Object.entries(pose)) (ch[k] ??= []).push([t, v, ease]);
  }
  for (const [k, list] of Object.entries(ch)) {
    if (list[0][0] > 0) list.unshift([0, base[k] ?? zero(k), 'io']);
    if (wrap && list.at(-1)[0] < wrap) list.push([wrap, list[0][1], 'io']); // loop: volta ao começo no fim
  }
  return (t) => {
    const pose = { ...base };
    for (const [k, list] of Object.entries(ch)) {
      const i = list.findIndex((x) => x[0] > t);
      if (i < 0) pose[k] = list.at(-1)[1];
      else {
        const [t0, v0] = list[i - 1], [t1, v1, e] = list[i];
        pose[k] = mix(v0, v1, EASE[e]((t - t0) / (t1 - t0)));
      }
    }
    return pose;
  };
}
/** Tempos: grade de 30 fps + os tempos exatos das chaves (o contato cai num quadro). */
function grid(dur, keyTimes) {
  const ts = [...keyTimes.filter((t) => t >= 0 && t <= dur), dur];
  for (let k = 0; k / FPS < dur - 1e-9; k++) if (!ts.some((x) => Math.abs(x - k / FPS) < 2e-3)) ts.push(k / FPS);
  return [...new Set(ts)].sort((a, b) => a - b);
}
const ANGLES = [...CORE, 'LeftElbow', 'RightElbow'];
const step = (a, b) =>
  Math.max(...ANGLES.flatMap((n) => { const x = [a[n] ?? 0].flat(), y = [b[n] ?? 0].flat(); return x.map((v, i) => Math.abs(v - (y[i] ?? 0))); }));
/** Subdivide os intervalos em que algum ângulo anda mais que MAXSTEP (giros de 360°+). */
function refine(times, f) {
  const out = [times[0]];
  let a = f(times[0]);
  for (const t of times.slice(1)) {
    const b = f(t), t0 = out.at(-1), n = Math.ceil(step(a, b) / MAXSTEP);
    for (let k = 1; k < n; k++) out.push(t0 + ((t - t0) * k) / n);
    out.push(t);
    a = b;
  }
  return out;
}
/** Quaternions contínuos: q·q_anterior < 0 → nega (o mixer e outros leitores não dão a volta longa). */
function continuous(qs) {
  const out = [];
  qs.forEach((q, i) => { if (i && qs[i - 1].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); out.push(q.x, q.y, q.z, q.w); });
  return out;
}

// ---------- API ligada ao rig de um personagem ----------

function bind(c) {
  const fk = (pose) => world(c, local(pose));
  /** Posição da junta `bone` na pose (espaço do modelo). Com `p` (ponto absoluto do repouso preso ao osso), onde esse ponto vai:
   *  ponta da arma, mão livre no cabo, alcance. */
  const at = (pose, bone, p) => {
    const L = local(pose), B = world(c, L)[bone];
    return p ? p.clone().sub(c.J(bone)).multiplyScalar(L.s).applyQuaternion(B.q).add(B.p) : B.p.clone();
  };
  /** Euler local (graus) que deixa `bone` com a orientação `w` (graus, no mundo; padrão = a do repouso) dado o resto da pose:
   *  tridente e foice de pé, pé chato. Use em Hand, Foot ou Head. */
  const level = (pose, bone, w = [0, 0, 0]) => {
    const e = new THREE.Euler().setFromQuaternion(fk(pose)[PARENT[bone]].q.invert().multiply(quat(w)), 'XYZ');
    return [e.x / RAD, e.y / RAD, e.z / RAD];
  };
  /** Sobe ou desce o Hips para o tornozelo mais baixo ficar na altura `y` (pé no chão; y maior = na ponta dos pés). */
  const plant = (pose, y = ANKLE) => {
    const h = pose.hips ?? [0, 0, 0];
    return { ...pose, hips: [h[0], h[1] + y - low(fk(pose)), h[2]] };
  };

  /** clip(nome, duração, chaves | (t) => pose, { loop, base, post }) → THREE.AnimationClip.
   *  chaves: [[t, pose, ease = 'io'], …], ease ∈ io | in | out | lin | hold (vale do trecho que termina na chave).
   *  post: (pose) => pose em cada quadro (restrição, ex.: mão nivelada para a haste ficar de pé).
   *  Sempre 19 QuaternionKeyframeTrack + Hips.position (+ Hips.scale se alguma pose usa scale). Nenhum quadro deixa o
   *  tornozelo abaixo do repouso: o Hips sobe o que faltar. Loop com chaves volta à primeira em t = dur. */
  function clip(name, dur, keysOrFn, { loop = false, base = {}, post } = {}) {
    const fn = typeof keysOrFn === 'function';
    const f0 = fn ? (t) => ({ ...base, ...keysOrFn(t) }) : keyed(keysOrFn, base, loop && dur);
    const f = post ? (t) => post(f0(t)) : f0;
    const times = refine(grid(dur, fn ? [] : keysOrFn.map((k) => k[0])), f);
    const L = times.map((t) => {
      const l = local(f(t)), floor = ANKLE * l.s - low(world(c, l));
      if (floor > 0) l.hips.y += floor;
      return l;
    });
    const tracks = CORE.map((n) => new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, times, continuous(L.map((l) => l.q[n]))));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, L.flatMap((l) => c.J('Hips').add(l.hips).toArray())));
    if (L.some((l) => l.s !== 1)) tracks.push(new THREE.VectorKeyframeTrack('Hips.scale', times, L.flatMap((l) => [l.s, l.s, l.s])));
    return new THREE.AnimationClip(name, dur, tracks).optimize(); // tira quadros iguais aos vizinhos (osso parado): GLB menor, mesmo movimento
  }

  /** Corrida: 2 passos por `cycle`; fase 0 = calcanhar esquerdo tocando o chão. `stride` escala o vaivém da coxa (40 = as chaves),
   *  `knee` é a dobra máxima no balanço. A perna toca de canela quase vertical e sai com a coxa só 22° atrás: o quadril fica
   *  ~8 cm abaixo do repouso (seno simétrico de ±40° afundava 20 cm e a barra da saia entrava no chão). */
  function gait(t, { cycle, stride = 40, knee = 100, swing = 35, elbow = 80, lean = 10, twist = 8, out = 7 }) {
    const u0 = t / cycle, dev = (u) => cyc(THIGH, u) - THIGH_MEAN;
    const tw = (twist * dev(u0 % 1)) / 38; // coxa esquerda à frente → quadril esquerdo à frente (Hips y < 0)
    const pose = {
      Hips: [0, tw, 0], Spine: [lean * 0.6, -tw * 0.9, 0], Chest: [lean * 0.4, -tw * 0.9, 0], // ombros contra o quadril
      Neck: [-lean * 0.3, 0, 0], Head: [-lean * 0.5, tw * 0.8, 0], // a cabeça olha para a frente
    };
    for (const [side, s, du] of [['Left', 1, 0], ['Right', -1, 0.5]]) {
      const u = (u0 + du) % 1, d = dev(u), th = THIGH_MEAN + (d * stride) / 40, k0 = cyc(KNEE, u);
      const k = k0 > 40 ? 40 + ((k0 - 40) * (knee - 40)) / 60 : k0;
      pose[`${side}UpLeg`] = [th, 0, s * 2];
      pose[`${side}Leg`] = [k, 0, 0];
      pose[`${side}Foot`] = [-(th + k) + cyc(TOE, u), 0, 0]; // chato no apoio; ponta empurra na saída
      const a = (-d * swing) / 40; // braço contrário à perna do mesmo lado
      pose[`${side}Arm`] = [a, 0, -s * (45 - out)];
      pose[`${side}Elbow`] = elbow - 0.3 * a; // o antebraço sobe quando o braço vem à frente
    }
    return pose;
  }
  /** Pé no chão em cada quadro (plant), mais o voo entre os passos: 2 por ciclo, depois que o pé de apoio sai do chão. */
  const stride = (pose, t, cycle, bounce) => {
    const p = plant(pose), f = (((t / cycle) % 0.5) - STANCE) / (0.5 - STANCE);
    if (f > 0) p.hips[1] += bounce * Math.sin(Math.PI * f) ** 2;
    return p;
  };

  /** Clipes-base de um herói: { Idle, Run, Dodge, Hurt, Death, Arrive, Light1, Light2, Light3, Heavy, Special }.
   *  o = { stance, idle?: (t) => camada somada à stance (períodos que dividem 2,4 s),
   *        run?: { cycle, lean, bounce, stride, knee, swing, elbow, twist, carryR?, carryL? (pose fixa do braço que carrega algo) },
   *        dodge?: 'capa' | 'au' | 'giro',
   *        arrive?: pose-assinatura (sobre a stance, chega em 2,4 s) | [[t, pose, ease], …] (2,0 < t ≤ 2,5, poses sobre a stance),
   *        kneel?: pose por cima do ajoelhar do Death (braço da arma: haste fincada em vez de enterrada),
   *        upright?: osso (ex.: 'RightHand') mantido no giro do repouso em cada quadro da stance, Idle, Hurt e Death:
   *                  tridente e foice de pé, corrente e punhal pendendo, sem a haste girar no caminho entre as chaves }.
   *  Light1–3, Heavy e Special são provisórios: porte do pose() de src/models.ts no ritmo do Rust (a F2 troca). */
  function heroBase(o) {
    const held = o.upright, keep = (p) => (held ? { ...p, [held]: level(p, held) } : p);
    const S = keep(plant(o.stance)), [hx, hy, hz] = S.Hips ?? [0, 0, 0], sh = S.hips;
    const turn = (y, z = 0) => ({ Hips: [hx, hy + y, hz + z] }); // giro inteiro termina em +360: mesmo quaternion, sem desenrolar
    const rel = (d) => add(Object.fromEntries(Object.keys(d).map((k) => [k, S[k] ?? zero(k)])), d); // delta sobre a stance
    const crouch = (deg, extra = {}) => plant({ ...S, ...extra, ...legs(deg, deg) });
    const r = { cycle: 0.56, lean: 10, bounce: 0.04, ...o.run };
    const idle = (t) => plant(add(S, { Chest: [osc(t, 2.4, 1.5), 0, 0] }, o.idle?.(t) ?? {}));

    // Golpe leve da direita (pose(): braço de −126° a +34°): [t, absoluto, delta sobre a stance, ease]; Light2 = espelho
    const light = [
      [0.06, { RightArm: [-125, 0, 30], RightElbow: 30 }, { Spine: [-4, -10, 0], Chest: [-2, -10, 0], hips: [0, 0, -0.02] }, 'out'],
      [HIT.Light, { RightArm: [-80, 0, 40], RightElbow: 5 }, { Spine: [8, 14, 0], Chest: [4, 10, 0], hips: [0, 0, 0.06] }, 'in'],
      [0.2, { RightArm: [15, 0, 42], RightElbow: 10 }, { Spine: [10, 18, 0], Chest: [5, 12, 0], hips: [0, 0, 0.05] }, 'out'],
    ];
    const lightKeys = (m) => [...light.map(([t, a, d, e]) => [t, { ...m(a), ...rel(m(d)) }, e]), [DUR.Light1, S]];
    const armsOut = { LeftArm: [-15, 0, 40], RightArm: [-15, 0, -40], LeftElbow: 10, RightElbow: 10 };
    const up = { LeftArm: [-165, 0, -25], RightArm: [-165, 0, 25], LeftElbow: 25, RightElbow: 25 };
    const slam = (d) => crouch(d, { LeftArm: [-35, 0, -35], RightArm: [-35, 0, 35], LeftElbow: 5, RightElbow: 5, ...rel({ Spine: [22, 0, 0], Chest: [14, 0, 0], Head: [-10, 0, 0], hips: [0, 0, 0.08] }) });
    const hug = { LeftArm: [-75, 0, -70], RightArm: [-75, 0, 70], LeftElbow: 100, RightElbow: 100 };
    const hit = add(S, { Spine: [-12, 0, 0], Chest: [-8, 0, 0], Head: [-14, 0, 0], LeftArm: [-20, 0, 0], RightArm: [-20, 0, 0], hips: [0, 0, -0.05] });
    const kneel = (bow) => plant({
      ...S, Hips: [0, 0, 0], Spine: [12 + bow, 0, 0], Chest: [6, 0, 0], Neck: [10, 0, 0], Head: [20 + bow, 0, 0],
      LeftUpLeg: [-92, 0, 6], LeftLeg: [92, 0, 0], LeftFoot: [0, 0, 0], RightUpLeg: [5, 0, -4], RightLeg: [95, 0, 0], RightFoot: [40, 0, 0],
      LeftArm: [-35, 0, -38], LeftElbow: 50, RightArm: [-5, 0, 40], RightElbow: 15, hips: [0, 0, -0.12], // recua ajoelhando
      ...o.kneel,
    });
    const bowed = { ...S, ...rel({ Spine: [8, 0, 0], Neck: [10, 0, 0], Head: [30, 0, 0] }) };
    const sign = Array.isArray(o.arrive)
      ? o.arrive.map(([t, p, e = 'io']) => [t, plant({ ...S, ...p }), e])
      : [[2.4, o.arrive ? plant({ ...S, ...o.arrive }) : S, 'out'], [DUR.Arrive, o.arrive ? plant({ ...S, ...o.arrive }) : S]];
    const wrap = (y) => ({ ...crouch(50, { LeftArm: [-55, -50, -20], RightArm: [-55, 50, 20], LeftElbow: 115, RightElbow: 115, ...rel({ Spine: [25, 0, 0], Chest: [15, 0, 0], Head: [10, 0, 0] }) }), ...turn(y) });
    const DODGE = {
      capa: () => [ // agachado, girando envolto na capa (toda chave diz o giro: a stance pode ter Hips)
        [0.07, wrap(25), 'out'],
        [0.27, turn(320), 'lin'],
        [0.29, wrap(340), 'io'],
        [DUR.Dodge, { ...S, ...turn(360) }, 'out'],
      ],
      au: () => [ // estrela de capoeira: giro de 360° no plano do corpo, apoiando as mãos
        [0.05, { LeftArm: [0, 0, 130], RightArm: [0, 0, -130], LeftElbow: 0, RightElbow: 0, LeftUpLeg: [0, 0, 25], RightUpLeg: [0, 0, -25], LeftLeg: [0, 0, 0], RightLeg: [0, 0, 0], ...turn(0, 15) }, 'in'],
        [0.17, { hips: [sh[0], sh[1] + 0.25, sh[2]] }, 'out'],
        [0.29, turn(0, 345), 'lin'],
        [0.31, { hips: sh }, 'in'],
        [DUR.Dodge, { ...S, ...turn(0, 360) }, 'out'],
      ],
      giro: () => [ // giro de dança na ponta dos pés
        [0.05, { LeftArm: [-10, 0, 120], LeftElbow: 40, RightArm: [-20, 0, -25], RightElbow: 30, LeftFoot: [25, 0, 0], RightFoot: [25, 0, 0], hips: [sh[0], sh[1] + 0.05, sh[2]], ...turn(20) }, 'in'],
        [0.28, turn(330), 'lin'],
        [DUR.Dodge, { ...S, ...turn(360) }, 'out'],
      ],
    };
    const base = { base: S };
    return {
      Idle: clip('Idle', 2.4, (t) => keep(idle(t)), { loop: true }),
      Run: clip('Run', r.cycle, (t) => stride({ ...gait(t, r), ...r.carryR, ...r.carryL }, t, r.cycle, r.bounce), { loop: true }),
      Dodge: clip('Dodge', DUR.Dodge, DODGE[o.dodge ?? 'giro'](), base),
      Hurt: clip('Hurt', DUR.Hurt, [[0.05, hit, 'out'], [DUR.Hurt, S]], { ...base, post: keep }), // pico em ~0,05
      Death: clip('Death', 1.5, [[0.12, hit, 'out'], [0.45, plant(mix2(hit, kneel(0), 0.5)), 'io'], [0.85, kneel(0), 'io'], [1.5, kneel(14), 'io']], { ...base, post: keep }),
      Arrive: clip('Arrive', DUR.Arrive, [[0, bowed], [2.0, bowed, 'lin'], ...sign], base), // a raiz sobe do chão até 2,0 (p 0,8)
      Light1: clip('Light1', DUR.Light1, lightKeys((p) => p), base),
      Light2: clip('Light2', DUR.Light2, lightKeys(mirror), base),
      Light3: clip('Light3', DUR.Light3, [ // finalizador: giro com os braços abertos (pose() combo 2)
        [0.06, { ...armsOut, ...turn(-45) }, 'out'],
        [HIT.Light, turn(60), 'in'],
        [0.24, { ...armsOut, ...turn(250) }, 'lin'],
        [0.32, turn(345), 'out'],
        [DUR.Light3, { ...S, ...turn(360) }],
      ], base),
      Heavy: clip('Heavy', DUR.Heavy, [ // levanta os dois braços e desce (pose() caso 3): preparo até 0,28, contato 0,40
        [0.28, { ...up, ...rel({ Spine: [-10, 0, 0], Chest: [-8, 0, 0], Head: [-8, 0, 0], hips: [0, 0, -0.03] }) }, 'io'],
        [HIT.Heavy, slam(35), 'in'],
        [0.48, slam(45), 'out'],
        [DUR.Heavy, S],
      ], base),
      Special: clip('Special', DUR.Special, [ // giro duplo com os braços abertos e pulo (pose() caso 4); gira até os 5 cortes do Zé
        [0.25, { ...crouch(35, hug), ...turn(-35) }, 'io'],
        [HIT.Special, { ...S, LeftArm: [0, 0, 40], RightArm: [0, 0, -40], LeftElbow: 5, RightElbow: 5, ...turn(40) }, 'in'],
        [0.45, { hips: [sh[0], sh[1] + 0.2, sh[2]] }, 'out'],
        [0.62, { hips: [sh[0], sh[1] + 0.2, sh[2]] }, 'io'],
        [0.78, { ...turn(700), hips: sh }, 'lin'],
        [DUR.Special, { ...S, ...turn(720) }, 'out'],
      ], base),
    };
  }
  // Agachamento com pé chato: coxa `l` graus à frente; a canela inclina até 45° (joelho = coxa + canela), o pé compensa.
  // Acima de 45° a coxa sobe e a canela fica: o joelho não passa de ~150° nem o quadril entra no chão.
  const legs = (l, r) => ({
    LeftUpLeg: [-l, 0, 6], LeftLeg: [l + Math.min(l, 45), 0, 0], LeftFoot: [-Math.min(l, 45), 0, 0],
    RightUpLeg: [-r, 0, -6], RightLeg: [r + Math.min(r, 45), 0, 0], RightFoot: [-Math.min(r, 45), 0, 0],
  });
  const mix2 = (a, b, u) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, mix(a[k] ?? zero(k), b[k] ?? zero(k), u)]));

  /** Obsessor (final, §7): flutua curvado; bote; garrada; dissolve; Rise; pancada do Obsessor-mor (_3). */
  function obsessorClips() {
    const O = plant({
      Spine: [25, 0, 0], Chest: [12, 0, 0], Neck: [-14, 0, 0], Head: [-14, 0, 0], LeftShoulder: [0, 0, -6], RightShoulder: [0, 0, 6],
      LeftArm: [-42, 0, -38], RightArm: [-42, 0, 38], LeftElbow: 25, RightElbow: 25, LeftHand: [25, 0, 0], RightHand: [25, 0, 0],
      LeftUpLeg: [-18, 0, 4], RightUpLeg: [-10, 0, -4], LeftLeg: [30, 0, 0], RightLeg: [20, 0, 0], LeftFoot: [-12, 0, 0], RightFoot: [-10, 0, 0],
    });
    const float = 0.05; // os pés não tocam o chão
    const idle = (t) => add(O, {
      hips: [0, float + osc(t, 2.4, 0.03), 0], Spine: [osc(t, 2.4, 2, 0.25), 0, osc(t, 2.4, 2)],
      LeftArm: [osc(t, 2.4, 7), 0, osc(t, 1.2, 2)], RightArm: [osc(t, 2.4, 7, 0.37), 0, osc(t, 1.2, -2, 0.2)], // fora de compasso
      LeftHand: [30 * bump(t, 0.7, 0.06), 0, 0], RightHand: [30 * bump(t, 1.65, 0.06), 0, 0], // tique de garras
      Head: [8 * bump(t, 1.15, 0.05), 14 * bump(t, 1.15, 0.05) - 10 * bump(t, 2.0, 0.06), 12 * bump(t, 1.15, 0.05)], // tique de cabeça
    });
    const cocked = plant({ // bote armado: recua o tronco (o Hips fica: sincronizado termina a ≤ 2 cm), garras erguidas, cabeça para trás
      ...O, Spine: [-14, 0, 0], Chest: [-14, 0, 0], Neck: [-10, 0, 0], Head: [-22, 0, 0],
      LeftArm: [-120, 0, 5], RightArm: [-120, 0, -5], LeftElbow: 70, RightElbow: 70, LeftHand: [-35, 0, 0], RightHand: [-35, 0, 0],
      ...legs(28, 28), LeftUpLeg: [-40, 0, 6], hips: [0, 0, -0.02],
    });
    const impact = plant({ // quadro 0 do Strike: investida, garras varrendo para baixo
      ...O, Spine: [40, 0, 0], Chest: [18, 0, 0], Neck: [-15, 0, 0], Head: [-22, 0, 0],
      LeftArm: [-60, 0, -30], RightArm: [-60, 0, 30], LeftElbow: 10, RightElbow: 10, LeftHand: [30, 0, 0], RightHand: [30, 0, 0],
      LeftUpLeg: [-45, 0, 6], LeftLeg: [45, 0, 0], LeftFoot: [0, 0, 0], RightUpLeg: [15, 0, -6], RightLeg: [20, 0, 0], RightFoot: [-35, 0, 0], hips: [0, 0, 0.15],
    });
    const jerk = (k) => add(O, { Spine: [-8 + 6 * k, 14 * k, 8 * k], Head: [-20, -22 * k, 15 * k], LeftArm: [-40 + 30 * k, 0, 25 * k], RightArm: [-40 - 30 * k, 0, 25 * k], hips: [0, float, -0.04] });
    const fold = { // desaba à frente encolhendo até sumir no chão
      ...O, Hips: [25, 0, 0], Spine: [55, 0, 0], Chest: [25, 0, 0], Head: [20, 0, 0], LeftArm: [-80, 0, -30], RightArm: [-80, 0, 30],
      ...legs(60, 60), scale: 0.05, hips: [0, -0.88, 0.1],
    };
    const curled = plant({ // encolhido no chão
      ...O, Spine: [60, 0, 0], Chest: [35, 0, 0], Neck: [10, 0, 0], Head: [20, 0, 0], LeftArm: [-70, 0, -50], RightArm: [-70, 0, 50],
      LeftElbow: 90, RightElbow: 90, ...legs(100, 100),
    });
    const overhead = plant({ // Windup_3: punhos sobre a cabeça, na ponta dos pés
      ...O, Spine: [-12, 0, 0], Chest: [-10, 0, 0], Neck: [0, 0, 0], Head: [-15, 0, 0],
      LeftArm: [-165, 0, -20], RightArm: [-165, 0, 20], LeftElbow: 35, RightElbow: 35, LeftHand: [0, 0, 0], RightHand: [0, 0, 0],
      LeftUpLeg: [0, 0, 4], RightUpLeg: [0, 0, -4], LeftLeg: [0, 0, 0], RightLeg: [0, 0, 0], LeftFoot: [40, 0, 0], RightFoot: [40, 0, 0],
    }, 0.15);
    const ground = plant({ // Strike_3 quadro 0: punhos cravados no chão, agachamento fundo
      ...O, Spine: [55, 0, 0], Chest: [20, 0, 0], Neck: [-10, 0, 0], Head: [-20, 0, 0],
      LeftArm: [-45, 0, -25], RightArm: [-45, 0, 25], LeftElbow: 0, RightElbow: 0, LeftHand: [0, 0, 0], RightHand: [0, 0, 0], ...legs(85, 85),
    });
    const base = { base: O };
    return [
      clip('Idle', 2.4, idle, { loop: true }),
      clip('Run', 0.6, (t) => stride(add(gait(t, { cycle: 0.6, stride: 32, knee: 70, swing: 0, lean: 0, twist: 10 }), { // cambaleante, 35° à frente
        Hips: [0, 0, osc(t, 0.6, 6)], Spine: [22 + osc(t, 0.3, 3), 0, osc(t, 0.6, -4)], Chest: [13, 0, 0], Head: [-24, osc(t, 0.6, 8, 0.1), osc(t, 0.6, -8)],
        LeftArm: [45 + osc(t, 0.6, 8), 0, 7], RightArm: [45 + osc(t, 0.6, -8), 0, -7], LeftElbow: -70, RightElbow: -70, LeftHand: [20, 0, 0], RightHand: [20, 0, 0],
      }), t, 0.6, 0.03), { loop: true }),
      clip('Windup', DUR.Windup, [[0.28, mix2(O, cocked, 0.85), 'out'], [DUR.Windup, cocked, 'io']], base), // o jogo estica 0,30–0,80
      clip('Strike', DUR.Strike, [[0, impact], [0.1, add(impact, { Spine: [8, 0, 0], LeftArm: [25, 0, 0], RightArm: [25, 0, 0] }), 'out'], [DUR.Strike, idle(0), 'io']], base),
      clip('Hurt', DUR.Hurt, [[0.05, add(O, { Hips: [0, -12, 0], Spine: [-15, 20, 6], Chest: [-8, 10, 0], Head: [-18, -15, 10], LeftArm: [25, 0, 10], RightArm: [15, 0, -20], hips: [0, float, -0.1] }), 'out'], [DUR.Hurt, idle(0), 'io']], base),
      clip('Death', 0.85, [[0.05, jerk(1), 'out'], [0.1, jerk(-1)], [0.15, jerk(0.8)], [0.2, jerk(-0.8)], [0.25, jerk(0.5)], [0.3, { ...jerk(-0.3), scale: 1 }], [0.8, fold, 'in'], [0.85, fold]], base),
      clip('Rise', DUR.Rise, [[0, curled], [0.5, curled, 'lin'], [1.4, mix2(curled, idle(0), 0.6), 'io'], [DUR.Rise, idle(0), 'out']], base),
      clip('Windup_3', DUR.Windup, [[0.28, mix2(O, overhead, 0.85), 'out'], [DUR.Windup, overhead, 'io']], base),
      clip('Strike_3', DUR.Strike, [[0, ground], [0.12, add(ground, { Spine: [5, 0, 0], hips: [0, 0.02, 0] }), 'out'], [DUR.Strike, idle(0), 'io']], base),
    ];
  }

  /** Humano (final, §7): curvado com a mão na barriga; trote com medo; encolhido; tonto na abertura. */
  function humanoClips() {
    const H = plant({
      Spine: [10, 0, 0], Chest: [6, 0, 0], Neck: [4, 0, 0], Head: [8, 0, 0],
      RightArm: [-25, 45, 38], RightElbow: 100, RightHand: [0, 0, -15], LeftArm: [5, 0, -42], LeftElbow: 12, // mão direita na barriga
      LeftUpLeg: [-6, 0, 3], LeftLeg: [14, 0, 0], LeftFoot: [-8, 0, 0], RightUpLeg: [-2, 0, -3], RightLeg: [4, 0, 0], RightFoot: [-2, 0, 0],
    });
    const give = (t) => bump(t, 2.0, 0.18); // o joelho cede aos 2 s
    const C = plant({
      Spine: [35, 0, 0], Chest: [15, 0, 0], Neck: [15, 0, 0], Head: [25, 0, 0],
      LeftArm: [-140, -30, -20], RightArm: [-140, 30, 20], LeftElbow: 120, RightElbow: 120, ...legs(105, 105),
    });
    const tremble = 1.2 / 9; // ~7,5 Hz, 9 ciclos por loop
    const G = {
      Spine: [8, 0, 0], Chest: [4, 0, 0], Head: [10, 0, 0], RightArm: [-110, 20, 30], RightElbow: 130, LeftArm: [-10, 0, -30], LeftElbow: 30, // mão na cabeça
      LeftUpLeg: [-4, 0, 4], RightUpLeg: [-4, 0, -4], LeftLeg: [8, 0, 0], RightLeg: [8, 0, 0], LeftFoot: [-4, 0, 0], RightFoot: [-4, 0, 0],
    };
    return [
      clip('Idle', 3.0, (t) => plant(add(H, {
        Hips: [0, 0, osc(t, 3, 2.5)], LeftUpLeg: [0, 0, -osc(t, 3, 2.5)], RightUpLeg: [0, 0, -osc(t, 3, 2.5)], hips: [osc(t, 3, 0.015), 0, 0],
        Chest: [osc(t, 1.5, 1.5), 0, 0], LeftLeg: [25 * give(t), 0, 0], RightLeg: [18 * give(t), 0, 0], Spine: [6 * give(t), 0, 0], Head: [8 * give(t), 0, 0],
      })), { loop: true }),
      clip('Run', 0.6, (t) => stride(add(gait(t, { cycle: 0.6, stride: 30, knee: 70, swing: 22, elbow: 95, lean: 14, twist: 6 }), {
        LeftShoulder: [0, 0, 8], RightShoulder: [0, 0, -8], Neck: [0, 25, 0], Head: [-6, osc(t, 0.6, 12), 0], // ombros tensos, olha para trás
      }), t, 0.6, 0.03), { loop: true }),
      clip('Cower', 1.2, (t) => add(C, {
        Spine: [osc(t, tremble, 1.2), 0, osc(t, tremble, 1.5, 0.25)], Head: [0, osc(t, tremble, 2), 0],
        LeftArm: [osc(t, tremble, 2), 0, 0], RightArm: [osc(t, tremble, 2, 0.5), 0, 0], hips: [0, osc(t, tremble, 0.004), 0],
      }), { loop: true }),
      clip('Stagger', 2.0, (t) => {
        const z = osc(t, 2, 10), side = 10 * (1 - Math.cos(Math.PI * t)) / 2; // balanço grande e um passo de lado que volta
        return plant(add(G, {
          Hips: [0, osc(t, 2, 6, 0.25), z], LeftUpLeg: [0, 0, -z + side], RightUpLeg: [0, 0, -z], Spine: [0, 0, -0.4 * z], Head: [0, 0, osc(t, 2, 8, 0.15)], hips: [osc(t, 2, 0.06), 0, 0],
        }));
      }, { loop: true }),
    ];
  }

  return { at, level, plant, clip, heroBase, obsessorClips, humanoClips };
}

/** API de clipes ligada ao rig `c` de um personagem (o `at` e o `level` fazem FK nele). Os arquivos de personagem recebem isto como A. */
export const api = (c) => ({ c, CORE, DUR, HIT, mirror, osc, add, ...bind(c) });
// Versões soltas no rig padrão (ombro 0,22): pernas e tronco são iguais em todos os rigs; braços, não. Prefira A.at, A.level.
export const { at, level, plant, clip, heroBase, obsessorClips, humanoClips } = bind(rig());

// ---------- Conferências (plano §10.1) ----------

/** Confere os clipes antes da exportação e, com `before`, a releitura (mesmos nomes, durações ± 1e-3 e número de trilhas). */
export function checkClips(clips, kind, A, before) {
  const req = REQUIRED[kind] ?? assert.fail(`checkClips: kind desconhecido: ${kind}`);
  const names = clips.map((k) => k.name);
  assert.equal(new Set(names).size, names.length, `clipes com nome repetido: ${names}`);
  for (const n of req) assert.ok(names.includes(n), `${kind}: falta o clipe ${n}`);
  if (before) {
    assert.deepEqual([...names].sort(), before.map((k) => k.name).sort(), 'a releitura mudou os nomes dos clipes');
    for (const k of before) {
      const r = clips.find((x) => x.name === k.name);
      assert.ok(Math.abs(r.duration - k.duration) <= 1e-3, `${k.name}: duração ${r.duration} ≠ ${k.duration} na releitura`);
      assert.equal(r.tracks.length, k.tracks.length, `${k.name}: a releitura perdeu trilhas (osso inexistente?)`);
    }
  }
  // Junta as falhas de todos os clipes num erro só: quem afina um herói vê tudo de uma vez.
  const errs = [];
  for (const k of clips) try { checkClip(k, kind, A?.c ?? rig()); } catch (e) { errs.push(e.message); }
  assert.ok(!errs.length, errs.join('\n'));
}

function checkClip(k, kind, c) {
  const say = (m) => `${kind} ${k.name}: ${m}`;
  const name = k.name.split('_')[0], loop = LOOP.includes(name), dissolve = name === 'Death' && kind === 'obsessor';
  // Durações: sincronizados = Rust; Run com 2 passos; Death antes do Rust remover o inimigo (0,9) ou da tela final
  if (DUR[name]) assert.ok(Math.abs(k.duration - DUR[name]) <= 1e-3, say(`duração ${k.duration} ≠ ${DUR[name]}`));
  if (name === 'Run') assert.ok(k.duration >= 0.5 - 1e-3 && k.duration <= 0.65 + 1e-3, say(`Run de ${k.duration} s (2 passos: 0,5–0,65)`));
  if (name === 'Death') assert.ok(k.duration <= (kind === 'obsessor' ? 0.85 : 1.6) + 1e-3, say(`Death longo demais: ${k.duration}`));
  // Trilhas: exatamente os 19 quaternions + Hips.position (+ Hips.scale só no Death que dissolve)
  const want = [...CORE.map((n) => `${n}.quaternion`), 'Hips.position', ...(dissolve ? ['Hips.scale'] : [])];
  for (const t of k.tracks) {
    const node = t.name.split('.')[0];
    assert.ok(!CLOTH.test(node) && node !== 'Blink', say(`trilha em ${node}: pano e Blink são do jogo (molas, piscar)`));
  }
  assert.deepEqual(k.tracks.map((t) => t.name).sort(), want.sort(), say('conjunto de trilhas'));
  const tr = Object.fromEntries(k.tracks.map((t) => [t.name, t]));
  for (const t of k.tracks) {
    const isQ = t.name.endsWith('.quaternion'), n = isQ ? 4 : 3, v = t.values, T = t.times;
    assert.ok(isQ ? t instanceof THREE.QuaternionKeyframeTrack : t instanceof THREE.VectorKeyframeTrack, say(`${t.name}: tipo de trilha`));
    assert.ok(v.length === T.length * n && v.every(Number.isFinite), say(`${t.name}: valores inválidos (NaN?)`));
    assert.ok(Math.abs(T[0]) < 1e-4 && Math.abs(T.at(-1) - k.duration) <= 1e-3 && T.every((x, i) => !i || x >= T[i - 1]), say(`${t.name}: tempos`));
    if (isQ)
      for (let i = 0; i < T.length; i++) {
        const q = new THREE.Quaternion().fromArray(v, i * 4);
        assert.ok(Math.abs(q.length() - 1) < 1e-3, say(`${t.name}: quaternion não unitário no quadro ${i}`));
        if (!i) continue;
        const d = q.dot(new THREE.Quaternion().fromArray(v, i * 4 - 4));
        assert.ok(d >= 0, say(`${t.name}: quaternion descontínuo no quadro ${i}`));
        assert.ok(d >= Math.cos((120 * RAD) / 2), say(`${t.name}: passo de mais de 120° no quadro ${i} (o slerp iria pelo caminho curto)`));
      }
    if (loop) { // último quadro = primeiro
      const a = v.slice(0, n), b = v.slice(-n);
      const same = isQ ? Math.abs(new THREE.Quaternion().fromArray(a).dot(new THREE.Quaternion().fromArray(b))) > 1 - 1e-5 : a.every((x, i) => Math.abs(x - b[i]) < 1e-4);
      assert.ok(same, say(`${t.name}: loop não fecha`));
    }
  }
  // Hips: o Rust move a raiz; o clipe fica no lugar
  const hp = tr['Hips.position'].values, rest = c.J('Hips');
  const lim = loop ? 0.1 : 0.35;
  for (let i = 0; i < hp.length; i += 3) assert.ok(Math.abs(hp[i] - rest.x) <= lim && Math.abs(hp[i + 2] - rest.z) <= lim, say(`Hips sai ${lim} m do lugar em x/z`));
  if (!loop && name !== 'Death' && name !== 'Arrive')
    assert.ok(Math.abs(hp.at(-3) - rest.x) <= 0.02 && Math.abs(hp.at(-1) - rest.z) <= 0.02, say('termina com o Hips fora do repouso em x/z (> 0,02 m)'));
  // Pé não afunda: FK do tornozelo em cada quadro (≥ 0,05 − 0,03)
  const I = Object.fromEntries(k.tracks.map((t) => [t.name, t.createInterpolant()]));
  const times = [...new Set(k.tracks.flatMap((t) => [...t.times]))];
  for (const t of times) {
    const q = Object.fromEntries(CORE.map((n) => [n, new THREE.Quaternion().fromArray(I[`${n}.quaternion`].evaluate(t))]));
    const hips = new THREE.Vector3().fromArray(I['Hips.position'].evaluate(t)).sub(rest), s = I['Hips.scale']?.evaluate(t)[0] ?? 1;
    const y = low(world(c, { q, hips, s }));
    assert.ok(y >= 0.02 - 1e-6, say(`tornozelo em y ${y.toFixed(3)} no tempo ${t.toFixed(3)} (pé afunda)`));
  }
}

// Auto-conferência das convenções (barata, roda a cada import): se o rig ou o Euler mudarem, isto quebra antes dos clipes.
{
  const c = rig(), A = bind(c), v = (p, n) => A.at(p, n);
  assert.ok(v({ LeftArm: [0, 0, -45] }, 'LeftHand').x - c.J('LeftArm').x < 1e-6, 'LeftArm z −45 cola o braço');
  assert.ok(v({ LeftArm: [-90, 0, -45] }, 'LeftHand').z > 0.5, 'Arm x < 0 levanta à frente');
  assert.ok(v({ LeftArm: [0, 0, -45], LeftElbow: 90 }, 'LeftHand').z > 0.2, 'cotovelo dobra para a frente');
  assert.ok(v({ RightArm: [0, 0, 45], RightElbow: 90 }, 'RightHand').z > 0.2, 'cotovelo direito dobra para a frente');
  assert.ok(v({ LeftUpLeg: [-30, 0, 0] }, 'LeftFoot').z > 0.3 && v({ LeftLeg: [60, 0, 0] }, 'LeftFoot').z < -0.3, 'coxa à frente, joelho para trás');
  assert.ok(v({ Hips: [0, 90, 0] }, 'LeftUpLeg').z < -0.05, 'Hips y > 0 gira para a esquerda (o quadril esquerdo vai para trás)');
  const m = mirror({ LeftArm: [-10, 20, -45], hips: [0.1, 0, 0], RightElbow: 30 });
  assert.deepEqual(m, { RightArm: [-10, -20, 45], hips: [-0.1, 0, 0], LeftElbow: 30 }, 'mirror');
  const p = { LeftArm: [-20, 0, -30], LeftElbow: 40 }, r = A.at(p, 'LeftHand'), l = A.at(mirror(p), 'RightHand');
  assert.ok(Math.abs(r.x + l.x) < 1e-6 && Math.abs(r.y - l.y) < 1e-6 && Math.abs(r.z - l.z) < 1e-6, 'mirror espelha a FK');
  const lv = { RightArm: [-30, 10, 40], RightElbow: 60 };
  assert.ok(A.at({ ...lv, RightHand: A.level(lv, 'RightHand') }, 'RightHand', c.J('RightHand').add(new THREE.Vector3(0, 1, 0))).sub(A.at(lv, 'RightHand')).distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6, 'level deixa a mão na orientação do repouso');
  assert.ok(Math.abs(A.at(A.plant({ LeftUpLeg: [-40, 0, 0], LeftLeg: [80, 0, 0], RightUpLeg: [-40, 0, 0], RightLeg: [80, 0, 0] }), 'LeftFoot').y - ANKLE) < 1e-6, 'plant');
  for (const K of [THIGH, KNEE, TOE]) assert.ok(K.every(([u, x]) => Math.abs(cyc(K, u) - x) < 1e-9) && Math.abs(cyc(K, 0.999999) - K[0][1]) < 1e-3, 'cyc passa pelas chaves e fecha o ciclo');
}
