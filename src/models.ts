import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Entity } from './roster';

type Mode = 'loop' | 'sync' | 'once';
interface Spring { bone: THREE.Object3D; tip: THREE.Object3D; rest: THREE.Vector3; len: number; p: THREE.Vector3; v: THREE.Vector3; k: readonly number[] }
/** Controlador dos clipes do GLB (só existe se o GLB tem 'Idle'). */
interface Ctl {
  mixer: THREE.AnimationMixer;
  memo: Record<number, [THREE.AnimationAction, Mode, number]>; // código (+ combo) → ação, modo, código efetivo
  cur?: THREE.AnimationAction;
  prev?: THREE.AnimationAction;
  fade: number; // peso do atual; o anterior tem 1 − fade (soma 1: nada da pose "A" de repouso vaza)
  speed: number; // m/s medidos pela raiz
  last: THREE.Vector3;
  runRef: number; // m/s que o Run cobre nesta escala
  rate: number; // ritmo dos loops
  variant: string; // '_3' → tenta 'Strike_3' antes de 'Strike'
  springs: Spring[];
  body: (readonly [THREE.Object3D, THREE.Object3D, number])[]; // cápsulas do corpo: osso a, osso b, raio
  lid?: THREE.Object3D; // osso Blink: escala 0 = olho aberto, 1 = fechado
  blink: number; // s até a próxima piscada (negativo = fechado)
}

export interface Actor {
  root: THREE.Group; // posição e direção (o jogo mexe)
  body: THREE.Group; // animação feita em código (inclinar, girar, avançar)
  arms: THREE.Object3D[]; // [esquerdo, direito]; vazio nos modelos .glb
  legs: THREE.Object3D[];
  armZ: [number, number]; // giro que baixa os braços da pose em "A" dos modelos de IA
  mats: THREE.MeshLambertMaterial[];
  ctl?: Ctl; // clipes do GLB; sem ele, pose() anima por código
}

// Código do Rust 0..10 e da abertura 11..13 (só TS) → [clipe, modo]
export const CLIP: Record<number, readonly [string, Mode]> = {
  0: ['Idle', 'loop'], 1: ['Run', 'loop'], 2: ['Light', 'sync'], 3: ['Heavy', 'sync'], 4: ['Special', 'sync'],
  5: ['Dodge', 'sync'], 6: ['Hurt', 'sync'], 7: ['Death', 'once'], 8: ['Windup', 'sync'], 9: ['Strike', 'sync'],
  10: ['Cower', 'loop'], 11: ['Stagger', 'loop'], 12: ['Arrive', 'sync'], 13: ['Rise', 'sync'],
};
/** Sem o clipe (e nos bonecos), o código age como este. */
export const ALT: Record<number, number> = { 11: 6, 12: 4, 13: 0 };
// [K rigidez 1/s², C arrasto 1/s, G gravidade ×9,8, colide] por grupo de CLOTH (tools/gen/rig.mjs); ajustar no olho
export const SPRING: Record<string, readonly number[]> = {
  Cape: [60, 2, 1, 1], Skirt: [120, 3, 0.3, 1], Shawl: [80, 3, 0.6, 1], Scarf: [40, 3, 0.8, 0],
  Hair: [50, 3, 1, 1], Chain: [15, 1, 1.5, 0], Rag: [30, 4, -0.3, 0],
};
// Cápsulas que o pano não atravessa: [osso a, osso b, raio em m na altura nativa]
export const BODY = [['Hips', 'Neck', 0.16], ['LeftUpLeg', 'LeftLeg', 0.085], ['RightUpLeg', 'RightLeg', 0.085], ['LeftLeg', 'LeftFoot', 0.065], ['RightLeg', 'RightFoot', 0.065]] as const;

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF | null>>();

export function preload(id: string): Promise<GLTF | null> {
  if (!cache.has(id)) {
    // Arquivo ausente (o Vite devolve HTML) cai no catch e usa o boneco de reserva.
    cache.set(id, loader.loadAsync(`models/${id}.glb`).catch(() => null));
  }
  return cache.get(id)!;
}

function wrapActor(body: THREE.Group, arms: THREE.Object3D[] = [], legs: THREE.Object3D[] = []): Actor {
  const root = new THREE.Group();
  root.add(body);
  const mats: THREE.MeshLambertMaterial[] = [];
  // Material próprio por instância (o piscar de dano não afeta os outros), e Lambert em vez
  // do PBR dos .glb: sem placa de vídeo, o PBR custa o dobro por pixel.
  const own = (x: THREE.Material) => {
    const s = x as THREE.MeshStandardMaterial;
    const m = s.isMeshStandardMaterial
      ? new THREE.MeshLambertMaterial({ color: s.color, map: s.map, vertexColors: s.vertexColors, emissive: s.emissive, emissiveMap: s.emissiveMap, emissiveIntensity: s.emissiveIntensity, transparent: s.transparent, opacity: s.opacity, side: s.side })
      : x.clone();
    if ((m as THREE.MeshLambertMaterial).isMeshLambertMaterial) mats.push(hitable(m as THREE.MeshLambertMaterial));
    return m;
  };
  body.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map(own) : own(m.material);
  });
  return { root, body, arms, legs, armZ: [0, 0], mats };
}

/** Usa o .glb do gerador (tools/) se existir; senão o boneco montado. */
export async function makeActor(id: string, height: number, fallback: () => Actor): Promise<Actor> {
  return instantiate(await preload(id), height, fallback);
}

/** Versão síncrona, para quem já tem o .glb carregado (inimigos que nascem no meio da luta).
 *  `variant` ('_3') faz o controlador tentar 'Strike_3' antes de 'Strike'. */
export function instantiate(gltf: GLTF | null, height: number, fallback: () => Actor, variant = ''): Actor {
  if (!gltf) return fallback();
  const model = cloneSkinned(gltf.scene) as THREE.Group;
  model.animations = gltf.animations; // clipAction(nome) procura os clipes aqui, e o loader não preenche
  const box = new THREE.Box3().setFromObject(model);
  const s = height / Math.max(box.max.y - box.min.y, 0.001);
  // Centro pelo Hips, antes do scale: capa, saia e arma não tiram o corpo do centro da raiz.
  const c = model.getObjectByName('Hips')?.getWorldPosition(new THREE.Vector3()) ?? box.getCenter(new THREE.Vector3());
  model.scale.setScalar(s);
  model.position.set(-c.x * s, -box.min.y * s, -c.z * s);
  const body = new THREE.Group();
  body.add(model);
  // Esqueleto do gerador (Hips, LeftArm, RightUpLeg...): ossos com rotação de repouso zero,
  // então pose() gira braços e pernas como nos bonecos (reserva do GLB sem clipes).
  const bone = (n: string) => model.getObjectByName(n);
  const [la, ra, ll, rl] = ['LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg'].map(bone);
  const a = wrapActor(body, la && ra ? [la, ra] : [], ll && rl ? [ll, rl] : []);
  if (la && ra) {
    const below = (arm: THREE.Object3D, side: number) => {
      const v = arm.children[0]?.position ?? new THREE.Vector3(side, -1, 0);
      return Math.PI / 2 - Math.atan2(-v.y, side * v.x); // quanto falta para o braço apontar para baixo
    };
    a.armZ = [-below(la, 1), below(ra, -1)];
  }
  if (gltf.animations.some((k) => k.name === 'Idle')) a.ctl = makeCtl(model, s, height, variant);
  return a;
}

function makeCtl(model: THREE.Object3D, s: number, height: number, variant: string): Ctl {
  const bone = (n: string) => model.getObjectByName(n)!;
  const group = (o: THREE.Object3D) => SPRING[o.name.split('_')[0]];
  const springs: Spring[] = [];
  // Pré-ordem: o segmento de cima vem antes do de baixo (springs() depende disso). A ponta é o filho do mesmo grupo.
  model.traverse((b) => {
    const k = group(b), tip = k && b.children.find((x) => group(x) === k);
    if (tip) springs.push({ bone: b, tip, rest: tip.position.clone().normalize(), len: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), k });
  });
  const lid = model.getObjectByName('Blink');
  lid?.scale.setScalar(0); // no repouso do GLB as pálpebras estão fechadas
  return {
    mixer: new THREE.AnimationMixer(model), memo: {}, fade: 1, speed: 0, last: new THREE.Vector3(),
    runRef: (bone('Hips').userData.runSpeed ?? 6) * s,
    rate: Math.sqrt(1.9 / height) * (0.92 + Math.random() * 0.16), // grandões mais lentos; cada um no seu ritmo
    variant, springs, body: BODY.map(([x, y, r]) => [bone(x), bone(y), r * s] as const),
    lid, blink: Math.random() * 4,
  };
}

/** Ação do código: o clipe próprio (com a variante), senão o do ALT, senão o Idle. */
function pick(c: Ctl, code: number, combo: number): [THREE.AnimationAction, Mode, number] {
  const clips = (c.mixer.getRoot() as THREE.Object3D).animations;
  const get = (n: string) => clips.find((x) => x.name === n);
  for (const k of [code, ALT[code] ?? 0, 0]) {
    const [base, mode] = CLIP[k] ?? CLIP[0];
    const name = k === 2 ? `Light${combo + 1}` : base;
    const clip = get(name + c.variant) ?? get(name);
    if (clip) return [c.mixer.clipAction(clip), mode, k];
  }
  throw new Error('GLB sem Idle'); // instantiate só cria o controlador se houver Idle
}

/** Anima o ator no código do Rust (0..10) ou da abertura (11..13). `p` = progresso 0..1 do estado (golpes);
 *  loops e Death usam o próprio relógio. Sem clipes, cai no pose(). Chame depois de pôr a raiz no lugar. */
export function animate(a: Actor, code: number, p: number, dt: number, time: number, combo = 0) {
  const c = a.ctl;
  if (!c) return pose(a, ALT[code] ?? code, p, time, combo);
  const pos = a.root.position; // o Rust anda; aqui só se mede, para o ritmo do Run
  if (c.cur) c.speed += (Math.min(Math.hypot(pos.x - c.last.x, pos.z - c.last.z) / Math.max(dt, 1e-3), 15) - c.speed) * Math.min(dt * 10, 1);
  c.last.copy(pos);
  const [act, mode, k] = (c.memo[code * 3 + (code === 2 ? combo : 0)] ??= pick(c, code, combo));
  if (act !== c.cur) {
    if (c.prev && c.prev !== act) c.prev.stop(); // 3º clipe numa troca rápida sai na hora
    c.fade = !c.cur ? 1 : act === c.prev && mode === 'loop' ? 1 - c.fade : 0; // loop que volta segue do peso em que estava
    c.prev = c.cur;
    c.cur = act;
    act.setLoop(mode === 'loop' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
    act.clampWhenFinished = true; // Death segura o último quadro
    if (mode === 'once') act.reset();
    if (mode === 'loop' && !act.isScheduled()) act.time = Math.random() * act.getClip().duration; // horda fora de fase
    act.play();
  }
  // Golpes seguem o tempo do Rust: o hitstop congela, combo e golpe repetido reiniciam, o contato cai no tick do dano.
  if (mode === 'sync') act.time = Math.min(p, 1) * act.getClip().duration;
  act.timeScale = mode === 'sync' ? 0 : k === 1 ? THREE.MathUtils.clamp(c.speed / c.runRef, 0.4, 2.2) : mode === 'loop' ? c.rate : 1;
  c.fade = Math.min(c.fade + dt / (mode === 'loop' ? 0.2 : 0.06), 1);
  act.weight = c.fade;
  if (c.prev) {
    c.prev.weight = 1 - c.fade;
    if (c.fade >= 1) { c.prev.stop(); c.prev = undefined; }
  }
  c.mixer.update(dt);
  springs(c, a.root, dt);
  if (c.lid) { // piscar: fechado por 0,12 s a cada 2–6 s
    c.blink -= dt;
    if (c.blink < -0.12) c.blink = 2 + Math.random() * 4;
    c.lid.scale.setScalar(c.blink < 0 ? 1 : 0);
  }
}

const _h = new THREE.Vector3(), _g = new THREE.Vector3(), _o = new THREE.Vector3(), _m3 = new THREE.Matrix3();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();

/** Tira `p` de dentro da cápsula a→b de raio r: acha o ponto mais próximo no segmento e empurra até a borda. */
function push(p: THREE.Vector3, a: THREE.Object3D, b: THREE.Object3D, r: number) {
  _a.setFromMatrixPosition(a.matrixWorld);
  _b.setFromMatrixPosition(b.matrixWorld).sub(_a);
  _a.addScaledVector(_b, THREE.MathUtils.clamp(_c.subVectors(p, _a).dot(_b) / _b.lengthSq(), 0, 1));
  if (p.distanceToSquared(_a) < r * r) p.sub(_a).setLength(r).add(_a);
}

/** Mola amortecida por segmento de pano, no espaço do mundo. O alvo é o repouso preso ao pai já animado; o arrasto
 *  age na velocidade absoluta (a capa fica para trás na corrida). Depois: cápsulas, comprimento fixo, osso apontado. */
function springs(c: Ctl, root: THREE.Object3D, dt: number) {
  if (!c.springs.length || dt <= 0) return;
  root.updateMatrixWorld(); // pose do mixer → mundo, para os pais das cadeias
  for (const s of c.springs) {
    const [K, C, G, hit] = s.k;
    s.bone.quaternion.identity(); // repouso do pano = rotação identidade
    s.bone.updateWorldMatrix(false, false);
    _h.setFromMatrixPosition(s.bone.matrixWorld);
    _g.copy(s.tip.position).applyMatrix4(s.bone.matrixWorld);
    if (!s.len || s.p.distanceToSquared(_g) > 4) { s.len = _h.distanceTo(_g); s.p.copy(_g); s.v.set(0, 0, 0); } // 1º quadro ou teleporte > 2 m
    _o.copy(s.p);
    s.v.addScaledVector(_g.sub(s.p), K * dt).multiplyScalar(Math.max(1 - C * dt, 0));
    s.v.y -= G * 9.8 * dt;
    s.p.addScaledVector(s.v, dt);
    if (hit) for (const [a, b, r] of c.body) push(s.p, a, b, r);
    s.p.sub(_h).setLength(s.len).add(_h); // o segmento não estica
    s.v.subVectors(s.p, _o).divideScalar(dt);
    // Direção no espaço do pai: a transposta desfaz a rotação (a escala é uniforme e some no normalize).
    _g.subVectors(s.p, _h).applyMatrix3(_m3.setFromMatrix4(s.bone.parent!.matrixWorld).transpose()).normalize();
    s.bone.quaternion.setFromUnitVectors(s.rest, _g);
    s.bone.updateWorldMatrix(false, false);
  }
}

// ---------- Bonecos de reserva ----------

// Aceita metalness/roughness por legibilidade dos acessórios, mas usa Lambert (barato).
const mat = (color: number, { metalness: _m, roughness: _r, ...extra }: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshLambertMaterial({ color, ...(extra as THREE.MeshLambertMaterialParameters) });

function mesh(geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(geo, m);
  o.position.set(x, y, z);
  return o;
}

interface DollOpts {
  skin: number;
  top: number;
  bottom: number;
  skirt?: number;
  scale?: number;
}

function doll(o: DollOpts) {
  const body = new THREE.Group();
  const limb = (color: number, len: number, r: number) => {
    const pivot = new THREE.Group();
    pivot.add(mesh(new THREE.CylinderGeometry(r, r * 0.85, len, 8), mat(color), 0, -len / 2, 0));
    return pivot;
  };
  const legs = [-0.12, 0.12].map((x) => {
    const l = limb(o.bottom, 0.85, 0.09);
    l.position.set(x, 0.9, 0);
    body.add(l);
    return l;
  });
  body.add(mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.72, 10), mat(o.top), 0, 1.24, 0));
  body.add(mesh(new THREE.SphereGeometry(0.17, 14, 12), mat(o.skin), 0, 1.76, 0));
  const arms = [-0.3, 0.3].map((x) => {
    const a = limb(o.top, 0.66, 0.065);
    a.position.set(x, 1.55, 0);
    a.add(mesh(new THREE.SphereGeometry(0.07, 8, 8), mat(o.skin), 0, -0.68, 0));
    body.add(a);
    return a;
  });
  if (o.skirt !== undefined) body.add(mesh(new THREE.CylinderGeometry(0.2, 0.62, 0.95, 16, 1, true), mat(o.skirt, { side: THREE.DoubleSide }), 0, 0.5, 0));
  body.scale.setScalar(o.scale ?? 1);
  return { body, arms, legs };
}

function hat(color: number, band: number, y = 1.9) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.03, 18), mat(color)));
  g.add(mesh(new THREE.CylinderGeometry(0.17, 0.18, 0.2, 14), mat(color), 0, 0.1, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.182, 0.182, 0.05, 14), mat(band), 0, 0.03, 0));
  g.position.y = y;
  return g;
}

function cape(outer: number, inner: number, len = 1.3) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.PlaneGeometry(0.7, len), mat(outer, { side: THREE.FrontSide }), 0, -len / 2, 0));
  const back = mesh(new THREE.PlaneGeometry(0.7, len), mat(inner), 0, -len / 2, 0.005);
  back.rotation.y = Math.PI;
  g.add(back);
  g.position.set(0, 1.6, -0.24);
  g.rotation.y = Math.PI;
  g.rotation.x = 0.12;
  return g;
}

function staff(color: number, len: number) {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.025, 0.025, len, 6), mat(color, { metalness: 0.6, roughness: 0.4 }), 0, 0, 0));
  g.position.set(0, -0.68, 0.05);
  return g;
}

export function heroDoll(e: Entity): Actor {
  const skin = e.look === 'rosa' ? 0xe8e2d0 : e.look === 'ze' || e.look === 'marabo' ? 0x5a3418 : 0x8d5524;
  const female = e.kind === 'Pombagira';
  const d = doll({ skin, top: e.main, bottom: e.look === 'ze' ? 0xf2f2f2 : 0x151515, skirt: female ? e.main : undefined });
  const add = (o: THREE.Object3D) => d.body.add(o);
  const right = d.arms[1];
  switch (e.look) {
    case 'tranca': {
      add(hat(0x111111, e.accent));
      add(cape(0x111111, e.accent));
      const chain = new THREE.Group();
      for (let i = 0; i < 6; i++) chain.add(mesh(new THREE.TorusGeometry(0.05, 0.015, 6, 10), mat(0x999999, { metalness: 0.9 }), 0, -0.7 - i * 0.08, 0.05));
      right.add(chain);
      break;
    }
    case 'marabo': {
      add(cape(0x0b0b0b, e.accent, 1.6));
      const t = staff(e.accent, 2.0);
      for (const x of [-0.1, 0, 0.1]) t.add(mesh(new THREE.ConeGeometry(0.03, 0.25, 6), mat(e.accent, { metalness: 0.8 }), x, 1.1, 0));
      right.add(t);
      break;
    }
    case 'ze': {
      add(hat(0xf2f2f2, e.accent));
      add(mesh(new THREE.BoxGeometry(0.06, 0.3, 0.02), mat(e.accent), 0, 1.35, 0.21));
      break;
    }
    case 'padilha': {
      add(mesh(new THREE.SphereGeometry(0.07, 8, 8), mat(0xd00000, { emissive: 0x400000 }), 0.12, 1.88, 0.05));
      add(mesh(new THREE.TorusGeometry(0.15, 0.02, 6, 16), mat(0xffc107, { metalness: 0.9, roughness: 0.3 }), 0, 1.55, 0.03));
      add(mesh(new THREE.SphereGeometry(0.19, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x111111), 0, 1.78, -0.02));
      break;
    }
    case 'mulambo': {
      add(mesh(new THREE.CylinderGeometry(0.4, 0.66, 0.4, 16, 1, true), mat(e.accent, { side: THREE.DoubleSide }), 0, 0.22, 0));
      add(mesh(new THREE.TorusGeometry(0.24, 0.07, 6, 16), mat(e.accent), 0, 1.52, 0));
      break;
    }
    case 'rosa': {
      for (const x of [-0.06, 0.06]) add(mesh(new THREE.SphereGeometry(0.035, 6, 6), mat(0x000000), x, 1.79, 0.15));
      add(mesh(new THREE.SphereGeometry(0.06, 8, 8), mat(e.accent, { emissive: 0x2a0040 }), -0.12, 1.88, 0.05));
      const s = staff(0x3b2a1a, 2.0);
      const blade = mesh(new THREE.TorusGeometry(0.4, 0.03, 4, 16, Math.PI * 0.9), mat(0xcccccc, { metalness: 0.9, roughness: 0.2 }), 0.35, 1.0, 0);
      s.add(blade);
      right.add(s);
      break;
    }
    case 'cigana': {
      add(mesh(new THREE.SphereGeometry(0.19, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(e.accent), 0, 1.79, 0));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.01, 8), mat(0xffd700, { metalness: 1, roughness: 0.3 }), Math.sin(a) * 0.23, 0.95, Math.cos(a) * 0.23));
      }
      right.add(mesh(new THREE.ConeGeometry(0.03, 0.3, 4), mat(0xdddddd, { metalness: 0.9 }), 0, -0.85, 0.05));
      break;
    }
  }
  return wrapActor(d.body, d.arms, d.legs);
}

export function humanDoll(): Actor {
  const d = doll({ skin: 0xa0673f, top: 0x7a7a7a, bottom: 0x2c4a7a });
  return wrapActor(d.body, d.arms, d.legs);
}

// Tipos: 0 comum, 1 rápido, 2 brutamonte, 3 Obsessor-mor
export const ENEMY_HEIGHT = [1.9, 1.6, 2.4, 3.6];

export function obsessorDoll(kind: number): Actor {
  const shade = mat([0x0a0a0f, 0x1a0a22, 0x120808, 0x050505][kind] ?? 0x0a0a0f, { transparent: true, opacity: 0.88, roughness: 1 });
  const body = new THREE.Group();
  body.add(mesh(new THREE.ConeGeometry(0.42, 1.3, 10, 1, true), shade, 0, 0.65, 0));
  body.add(mesh(new THREE.CapsuleGeometry(0.24, 0.5, 4, 10), shade, 0, 1.35, 0));
  body.add(mesh(new THREE.SphereGeometry(0.2, 12, 10), shade, 0, 1.85, 0.03));
  const eye = mat(0xff1a1a, { emissive: 0xff0000, emissiveIntensity: 3 });
  for (const x of [-0.07, 0.07]) body.add(mesh(new THREE.SphereGeometry(0.035, 8, 8), eye, x, 1.88, 0.19));
  const arms = [-0.32, 0.32].map((x) => {
    const p = new THREE.Group();
    p.add(mesh(new THREE.CylinderGeometry(0.05, 0.02, 0.95, 6), shade, 0, -0.47, 0));
    p.position.set(x, 1.55, 0);
    body.add(p);
    return p;
  });
  if (kind === 3) {
    for (const x of [-0.12, 0.12]) {
      const h = mesh(new THREE.ConeGeometry(0.05, 0.35, 8), mat(0x2a0000), x, 2.05, 0);
      h.rotation.z = -x * 3;
      body.add(h);
    }
  }
  body.scale.setScalar(ENEMY_HEIGHT[kind] / 1.9);
  return wrapActor(body, arms, []);
}

// ---------- Animação feita em código (reserva dos bonecos e dos GLB sem clipes) ----------

/** Põe o corpo na pose do código `anim`. `p` = progresso 0..1 no estado. */
function pose(a: Actor, anim: number, p: number, time: number, combo = 0) {
  const b = a.body;
  b.position.set(0, 0, 0);
  b.rotation.set(0, 0, 0);
  const [la, ra] = a.arms;
  const [ll, rl] = a.legs;
  const setArms = (l: number, r: number, lz = 0, rz = 0) => {
    if (la) la.rotation.set(l, 0, lz + a.armZ[0]);
    if (ra) ra.rotation.set(r, 0, rz + a.armZ[1]);
  };
  const setLegs = (l: number, r: number) => {
    if (ll) ll.rotation.x = l;
    if (rl) rl.rotation.x = r;
  };
  setArms(0, 0, 0.08, -0.08);
  setLegs(0, 0);
  switch (anim) {
    case 0: // parado
      setArms(Math.sin(time * 2) * 0.05, -Math.sin(time * 2) * 0.05, 0.1, -0.1);
      b.position.y = Math.sin(time * 2) * 0.01;
      break;
    case 1: { // correndo
      const s = Math.sin(time * 12);
      setLegs(s * 0.8, -s * 0.8);
      setArms(-s * 0.9, s * 0.9);
      b.position.y = Math.abs(s) * 0.06;
      b.rotation.x = 0.12;
      break;
    }
    case 2: { // golpe leve (combo 0/1 alterna braços, 2 = giro)
      const swing = -2.2 + p * 2.8;
      if (combo === 2) {
        b.rotation.y = p * Math.PI * 2;
        setArms(-1.5, -1.5, 1.2, -1.2);
      } else if (combo === 1) setArms(swing, 0);
      else setArms(0, swing);
      b.rotation.x = 0.15;
      break;
    }
    case 3: { // golpe pesado: levanta e desce
      const up = p < 0.55;
      setArms(up ? -2.9 : -2.9 + (p - 0.55) * 7, up ? -2.9 : -2.9 + (p - 0.55) * 7);
      b.rotation.x = up ? -0.2 : 0.4;
      break;
    }
    case 4: // especial
      b.rotation.y = p * Math.PI * 4;
      b.position.y = Math.sin(p * Math.PI) * 0.5;
      setArms(0, 0, 1.4, -1.4);
      break;
    case 5: // esquiva (cambalhota)
      b.rotation.x = p * Math.PI * 2;
      b.position.y = 0.3 + Math.sin(p * Math.PI) * 0.3;
      break;
    case 6: // dano
      b.rotation.x = -0.35 * (1 - p);
      setArms(-0.6, -0.6);
      break;
    case 7: // morte
      b.rotation.x = -Math.PI / 2 * Math.min(p * 2, 1);
      b.position.y = -p * 0.4;
      break;
    case 8: // preparando ataque
      b.rotation.x = -0.25;
      setArms(-2.6, -2.6, 0.3, -0.3);
      break;
    case 9: // atacando
      b.rotation.x = 0.4;
      b.position.z = 0.3;
      setArms(-1.4, -1.4);
      break;
    case 10: // encolhido de medo
      b.position.y = -0.35 + Math.sin(time * 30) * 0.01;
      b.rotation.x = 0.5;
      setArms(-2.4, -2.4, 0.6, -0.6);
      setLegs(-0.9, -0.9);
      break;
  }
}

/** Uniform `hit` somado ao brilho próprio, por cima do emissiveMap (os olhos do obsessor continuam acesos).
 *  O texto da função é igual em todos os materiais → um programa só (o r170 compara onBeforeCompile.toString()). */
function hitable(m: THREE.MeshLambertMaterial) {
  m.userData.hit = { value: new THREE.Color(0, 0, 0) };
  m.onBeforeCompile = (s) => {
    s.uniforms.hit = m.userData.hit;
    s.fragmentShader = 'uniform vec3 hit;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance += hit;');
  };
  return m;
}

/** Pisca vermelho ao tomar dano (k 0..1). */
export function flash(a: Actor, k: number) {
  for (const m of a.mats) m.userData.hit.value.setRGB(0.8 * k, 0, 0);
}
