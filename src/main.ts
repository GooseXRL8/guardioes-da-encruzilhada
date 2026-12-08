import * as THREE from 'three';
import init, { World } from './pkg/core.js';
import { ROSTER, type Entity } from './roster';
import { buildForest } from './forest';
import { animate, ENEMY_HEIGHT, flash, heroDoll, humanDoll, instantiate, makeActor, obsessorDoll, preload, type Actor } from './models';
import { makeCutscene } from './cutscene';
import { banner, ENEMY, ENEMY_STRIDE, H, P, showHud, subtitle, updateHud } from './hud';
import { initTouch, isTouch } from './touch';

await init();

// ---------- Cena ----------
// Sem antialias e sem sombras: em PCs sem placa de vídeo (renderização por software)
// são os itens que mais custam por pixel.
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
const maxScale = Math.min(devicePixelRatio, 1);
let scale = maxScale;
renderer.setPixelRatio(scale);
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6; // noite clara de lua: dá para ver a luta
document.getElementById('app')!.appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 70); // além disso a neblina já esconde tudo
camera.position.set(0, 6, 16);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const forest = buildForest(scene, World.path());
const level = new THREE.Group(); // tudo que é recriado a cada partida
scene.add(level);

// ---------- Telas ----------
const $ = (id: string) => document.getElementById(id)!;
const screens = ['menu', 'select', 'loading', 'end'];
const show = (id: string | null) => screens.forEach((s) => ($(s).style.display = s === id ? 'flex' : 'none'));

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const dots = (n: number) => '●'.repeat(n) + '○'.repeat(5 - n);
$('cards').innerHTML = ROSTER.map(
  (e, i) => `<button class="card" data-i="${i}" style="--main:${hex(e.main)};--acc:${hex(e.accent)}">
    <div class="swatch"></div><h3>${e.name}</h3><small>${e.kind} · ${e.style}</small>
    <p>Vida ${dots(e.stats.vida)}<br>Força ${dots(e.stats.forca)}<br>Velocidade ${dots(e.stats.velocidade)}</p>
    <em>Especial: ${e.special}</em></button>`,
).join('');
$('cards').addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('.card');
  if (b) start(Number(b.dataset.i));
});
$('play').onclick = () => show('select');
$('again').onclick = () => start(heroIdx);
$('choose').onclick = () => show('select');

// ---------- Estado da partida ----------
let mode: 'menu' | 'cutscene' | 'game' | 'end' = 'menu';
let world: World | null = null;
let hero: Actor, human: Actor, entity: Entity, heroIdx = 0;
let cut: ReturnType<typeof makeCutscene> | null = null;
let obsGltf: Awaited<ReturnType<typeof preload>> = null;
const enemies = new Map<number, Actor>();
let lastPhase = 0, lastWave = 0, endAt = 0;

async function start(i: number) {
  heroIdx = i;
  entity = ROSTER[i];
  show('loading');
  level.clear();
  enemies.clear();
  fx.length = 0;
  obsGltf = await preload('obsessor');
  const [h, hu, ...ghosts] = await Promise.all([
    makeActor(entity.id, 1.85, () => heroDoll(entity)),
    makeActor('humano', 1.75, humanDoll),
    ...[0, 1, 2, 3, 4].map(() => makeActor('obsessor', ENEMY_HEIGHT[0], () => obsessorDoll(0))),
  ]);
  hero = h;
  human = hu;
  level.add(hero.root, human.root, slash);
  // Aura do guardião: ilumina a luta em volta dele.
  const aura = new THREE.PointLight(glow(), 4, 10, 1.5);
  aura.position.y = 2.2;
  hero.root.add(aura);
  world?.free();
  world = new World(i);
  lastPhase = lastWave = 0;
  cut = makeCutscene({ scene: level, camera, forest, human, hero, ghosts, heroName: entity.name });
  slashMat.color.setHex(glow());
  show(null);
  showHud(false);
  mode = 'cutscene';
}

const glow = () => (entity.accent === 0x111111 ? 0xff3300 : entity.accent);

// ---------- Entrada ----------
const keys = new Set<string>();
let pressed = 0;
const LIGHT = 1, HEAVY = 2, SPECIAL = 4, DODGE = 8;
let camYaw = 0, camHeight = 4.5;
let paused = false;
const pauseEl = document.getElementById('pause')!;
const setPause = (on: boolean) => { paused = on && mode === 'game'; pauseEl.style.display = paused ? 'flex' : 'none'; };
// Esc com o mouse travado só solta a trava (o navegador engole a tecla): pausa também nesse caso
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) setPause(true); });
addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Escape' || e.code === 'KeyP') setPause(!paused);
  if (mode === 'cutscene' && ['Enter', 'Escape', 'Space'].includes(e.code)) cut?.skip();
  if (mode !== 'game' || e.repeat) return;
  if (e.code === 'KeyJ') pressed |= LIGHT;
  if (e.code === 'KeyK') pressed |= HEAVY;
  if (e.code === 'KeyL' || e.code === 'KeyQ') pressed |= SPECIAL;
  if (e.code === 'Space' || e.code === 'ShiftLeft') pressed |= DODGE;
});
addEventListener('keyup', (e) => keys.delete(e.code));
const canvas = renderer.domElement;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
let noLock = false; // páginas embutidas (o painel do app) recusam o pointer lock: aí o clique golpeia sem travar o mouse
canvas.addEventListener('mousedown', (e) => {
  if (mode !== 'game') return;
  if (!noLock && document.pointerLockElement !== canvas) {
    return void Promise.resolve(canvas.requestPointerLock()).catch(() => { noLock = true; });
  }
  pressed |= e.button === 2 ? HEAVY : LIGHT;
});
const stick = initTouch((f) => { if (mode === 'game') pressed |= f; }, (dx, dy) => {
  camYaw -= dx * 0.006;
  camHeight = THREE.MathUtils.clamp(camHeight + dy * 0.02, 1.5, 9);
});
canvas.addEventListener('pointerdown', () => { if (mode === 'cutscene') cut?.skip(); });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== canvas) return;
  camYaw -= e.movementX * 0.0035;
  camHeight = THREE.MathUtils.clamp(camHeight + e.movementY * 0.01, 1.5, 9);
});

// ---------- Efeitos ----------
interface Fx { obj: THREE.Object3D; life: number; max: number; tick(k: number, dt: number): void }
const fx: Fx[] = [];
const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
const smokeMat = new THREE.MeshBasicMaterial({ color: 0x220011, transparent: true, opacity: 0.8 });

function burst(x: number, z: number, n: number, mat: THREE.Material, speed: number, life: number) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(sparkGeo, mat);
    m.position.set(x, 1 + Math.random() * 0.6, z);
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.5 + Math.random()));
    level.add(m);
    fx.push({ obj: m, life, max: life, tick: (k, dt) => { m.position.addScaledVector(v, dt); v.y -= 9 * dt; m.scale.setScalar(k); } });
  }
}

function specialFx(x: number, z: number, yaw: number) {
  const f = entity.fx;
  const mat = new THREE.MeshBasicMaterial({ color: glow(), transparent: true, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  let geo: THREE.BufferGeometry;
  if (f[0] === 'circle') geo = new THREE.RingGeometry(f[1] - 0.6, f[1], 48);
  else if (f[0] === 'cone') geo = new THREE.RingGeometry(0.3, f[1], 32, 1, Math.PI / 2 - f[2], f[2] * 2);
  else if (f[0] === 'line') geo = new THREE.PlaneGeometry(f[2] * 2, f[1]).translate(0, f[1] / 2, 0);
  else return burst(x, z, 20, sparkMat, 6, 0.5);
  const m = new THREE.Mesh(geo, mat);
  // O +y local da forma vira a direção (sin yaw, cos yaw) no chão.
  m.rotation.set(-Math.PI / 2, 0, yaw + Math.PI);
  m.position.set(x, 0.15, z);
  level.add(m);
  fx.push({ obj: m, life: 0.7, max: 0.7, tick: (k) => { mat.opacity = k; m.scale.setScalar(f[0] === 'line' ? 1 : 1.2 - k * 0.4); } });
  burst(x, z, 30, new THREE.MeshBasicMaterial({ color: glow() }), 8, 0.7);
}

// Rastro do golpe: arco na frente do herói
const slashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
const slash = new THREE.Mesh(new THREE.RingGeometry(1.2, 2.2, 24, 1, Math.PI / 2 - 1, 2), slashMat);
slash.rotation.x = -Math.PI / 2;

// Tiros (punhais da Cigana)
const shotGeo = new THREE.ConeGeometry(0.08, 0.5, 4).rotateX(Math.PI / 2);
const shotMat = new THREE.MeshBasicMaterial({ color: 0xffd700 });
const shots: THREE.Mesh[] = [];

// ---------- Aplica o estado do Rust na cena ----------
let shake = 0;

// Giro só visual: o Rust vira na hora e isso chicotearia a capa; os golpes seguem o yaw do Rust.
const turn = (o: THREE.Object3D, yaw: number, dt: number) =>
  (o.rotation.y += Math.atan2(Math.sin(yaw - o.rotation.y), Math.cos(yaw - o.rotation.y)) * Math.min(dt * 20, 1));

function apply(s: Float32Array, dt: number, time: number) {
  updateHud(s);
  const over = s[H.phase] >= 2; // o Rust congela tudo no fim: quem não morreu fica parado (Idle)
  human.root.position.set(s[H.hx], 0, s[H.hz]);
  turn(human.root, s[H.hyaw], dt);
  animate(human, s[H.hanim], 0, dt, time);

  const [px, pz, pyaw, panim, pprog, combo] = s.subarray(P, P + 6);
  const code = over && panim !== 7 ? 0 : panim; // morto toca o Death (relógio próprio, o p do Rust para no fim)
  hero.root.position.set(px, 0, pz);
  turn(hero.root, pyaw, dt);
  animate(hero, code, pprog, dt, time, combo);
  flash(hero, code === 6 ? 1 - pprog : 0);
  // Arco aceso em volta do contato: leve em 0,12 s (p 0,32), pesado em 0,40 s (p 0,57).
  const swinging = code === 2 ? pprog > 0.25 && pprog < 0.6 : code === 3 && pprog > 0.5 && pprog < 0.8;
  slashMat.opacity = swinging ? 0.6 : Math.max(slashMat.opacity - dt * 5, 0);
  slash.position.set(px, 1.1, pz);
  slash.rotation.z = pyaw + Math.PI;

  // Inimigos
  const seen = new Set<number>();
  const n = s[H.nEnemies];
  for (let i = 0; i < n; i++) {
    const o = ENEMY + i * ENEMY_STRIDE;
    const [id, kind, x, z, yaw, anim, , prog] = s.subarray(o, o + ENEMY_STRIDE);
    seen.add(id);
    let a = enemies.get(id);
    if (!a) {
      a = instantiate(obsGltf, ENEMY_HEIGHT[kind], () => obsessorDoll(kind), `_${kind}`); // Obsessor-mor: Windup_3/Strike_3
      a.root.rotation.y = yaw; // nasce já virado (o turn giraria no lugar)
      enemies.set(id, a);
      level.add(a.root);
    }
    const code = over && anim !== 7 ? 0 : anim;
    a.root.position.set(x, 0, z);
    turn(a.root, yaw, dt);
    animate(a, code, prog, dt, time + id); // prog do Rust: o hitstop congela e o Hurt recomeça a cada golpe
    flash(a, code === 6 ? 1 - prog : 0);
  }
  for (const [id, a] of enemies) if (!seen.has(id)) { level.remove(a.root); enemies.delete(id); }

  // Tiros
  let o = ENEMY + n * ENEMY_STRIDE;
  const ns = s[H.nShots];
  while (shots.length < ns) { const m = new THREE.Mesh(shotGeo, shotMat); shots.push(m); level.add(m); }
  shots.forEach((m, i) => {
    m.visible = i < ns;
    if (!m.visible) return;
    const nx = s[o + i * 2], nz = s[o + i * 2 + 1];
    m.lookAt(nx + (nx - m.position.x), 1.2, nz + (nz - m.position.z));
    m.position.set(nx, 1.2, nz);
  });
  o += ns * 2;

  // Eventos
  for (let i = 0; i < s[H.nEvents]; i++) {
    const [kind, x, z] = s.subarray(o + i * 3, o + i * 3 + 3);
    if (kind === 0) { burst(x, z, 6, sparkMat, 5, 0.3); shake = Math.max(shake, 0.08); }
    if (kind === 1) { burst(x, z, 18, smokeMat, 3, 0.8); shake = Math.max(shake, 0.15); }
    if (kind === 2) { $('vignette').style.opacity = '0.7'; shake = 0.2; }
    if (kind === 3) { specialFx(x, z, pyaw); shake = 0.3; }
    if (kind === 4) $('vignette').style.opacity = '0.5';
  }

  // Avisos de onda e fim
  const phase = s[H.phase], wave = s[H.wave];
  if (phase === 1 && wave !== lastWave) banner(wave === s[H.waves] ? 'Obsessor-mor!' : `Onda ${wave}`);
  if (phase === 0 && lastPhase === 1) banner('Onda vencida');
  if (phase >= 2 && lastPhase < 2) endAt = time + 1.8;
  lastPhase = phase;
  lastWave = wave;
  if (phase >= 2 && time > endAt) finish(phase === 2, s[H.hp] <= 0);
}

function finish(won: boolean, heroDown: boolean) {
  mode = 'end';
  document.exitPointerLock();
  showHud(false);
  $('end-title').textContent = won ? 'Laroyê!' : 'A sombra venceu esta noite';
  $('end-text').textContent = won
    ? `O humano chegou à luz das velas. ${entity.name} afastou os obsessores.`
    : heroDown
      ? `${entity.name} recuou. Os obsessores cercaram o humano.`
      : 'A aflição tomou conta do humano antes de ele chegar à clareira.';
  show('end');
}

// ---------- Laço principal ----------
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();
let avgFrame = 1 / 30, nextAdjust = 0;
const loop = () => {
  const raw = clock.getDelta();
  const dt = paused ? 0 : Math.min(raw, 0.05);
  // Resolução dinâmica: baixa os pixels até ~30 fps, sobe de volta se sobrar folga.
  avgFrame = avgFrame * 0.9 + raw * 0.1;
  if (clock.elapsedTime > nextAdjust) {
    nextAdjust = clock.elapsedTime + 1;
    const next = avgFrame > 1 / 26 ? Math.max(scale - 0.1, 0.4) : avgFrame < 1 / 45 ? Math.min(scale + 0.1, maxScale) : scale;
    if (next !== scale) renderer.setPixelRatio((scale = next));
  }
  const time = clock.elapsedTime;
  forest.update(time);

  if (mode === 'menu') {
    camera.position.set(Math.sin(time * 0.1) * 12, 5, 8 + Math.cos(time * 0.1) * 6);
    camera.lookAt(0, 2, -10);
  }
  if (mode === 'cutscene' && cut) {
    if (cut.update(dt, time)) {
      mode = 'game';
      camYaw = 0;
      showHud(true, entity.name);
      subtitle(isTouch ? 'Joystick move · botões golpeiam · arraste a tela para girar a câmera' : 'WASD move · clique/J golpe · botão direito/K pesado · L especial · Espaço esquiva', 6000);
    }
  }
  if ((mode === 'game' || mode === 'end') && world) {
    const ix = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0) + stick.x;
    const iz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0) + stick.z;
    if (keys.has('ArrowLeft')) camYaw += dt * 2;
    if (keys.has('ArrowRight')) camYaw -= dt * 2;
    // frente = da câmera para o jogador; direita = frente × cima
    const fx_ = -Math.sin(camYaw), fz = -Math.cos(camYaw);
    const mx = fx_ * iz - fz * ix, mz = fz * iz + fx_ * ix;
    world.tick(dt, mx, mz, mode === 'game' ? pressed : 0);
    pressed = 0;
    const s = world.state();
    apply(s, dt, time);

    const [px, pz] = s.subarray(P, P + 2);
    camTarget.set(px + Math.sin(camYaw) * 7, camHeight, pz + Math.cos(camYaw) * 7);
    camera.position.lerp(camTarget, 1 - Math.exp(-8 * dt));
    camera.lookAt(px, 1.3, pz);
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
      shake = Math.max(shake - dt, 0);
    }
  }
  const v = $('vignette');
  v.style.opacity = String(Math.max(Number(v.style.opacity || 0) - dt * 1.5, 0));

  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.life -= dt;
    if (f.life <= 0) { level.remove(f.obj); fx.splice(i, 1); continue; }
    f.tick(f.life / f.max, dt);
  }
  renderer.render(scene, camera);
};
renderer.setAnimationLoop(loop);

show('menu');// Já começa a baixar os modelos enquanto o jogador está no menu.
['humano', 'obsessor', ...ROSTER.map((e) => e.id)].forEach(preload);

if (import.meta.env.DEV) Object.assign(window, {
  /** Luta da onda 1 com piloto automático, cena congelada, pixelRatio 1, espera o desenho por quadro.
   *  `extra` = obsessores a mais só animados (estresse de CPU). */
  async bench(i = 0, n = 60, extra = 0) {
    renderer.setAnimationLoop(null);
    await start(i);
    cut!.skip(); cut!.update(0, 0); mode = 'game';
    const dt = 1 / 30, w = world!;
    let s = w.state(), k = 0, t0 = -1;
    for (; k < 1800 && (t0 < 0 || k - t0 < 120); k++) { // vai até o humano; mede 4 s depois que a onda 1 começa
      const dx = s[H.hx] - s[P], dz = s[H.hz] - s[P + 1], d = Math.hypot(dx, dz) || 1;
      w.tick(dt, d > 3 ? dx / d : 0, d > 3 ? dz / d : 0, 0);
      apply((s = w.state()), dt, k * dt);
      if (t0 < 0 && s[H.phase] === 1) t0 = k;
    }
    s[H.nEvents] = 0; for (const f of fx) level.remove(f.obj); fx.length = 0; // sem faíscas repetidas
    const more = Array.from({ length: extra }, (_, j) => {
      const a = instantiate(obsGltf, ENEMY_HEIGHT[0], () => obsessorDoll(0));
      a.root.position.set(s[H.hx] + 5 * Math.sin(j), 0, s[H.hz] + 5 * Math.cos(j));
      level.add(a.root);
      return a;
    });
    camera.position.set(s[P], 4.5, s[P + 1] + 7); camera.lookAt(s[P], 1.3, s[P + 1]);
    renderer.setPixelRatio(1);
    const gl = renderer.getContext(), px = new Uint8Array(4);
    let anim = 0, total = 0;
    for (let j = -10; j < n; j++) { // 10 quadros de aquecimento
      const a0 = performance.now(), t = (k + j) * dt;
      apply(s, dt, t); for (const a of more) animate(a, 1, 0, dt, t);
      const a1 = performance.now();
      renderer.render(scene, camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      if (j >= 0) { anim += a1 - a0; total += performance.now() - a0; }
    }
    const r = { hero: entity.id, frameMs: +(total / n).toFixed(2), animMs: +(anim / n).toFixed(3), calls: renderer.info.render.calls, tris: renderer.info.render.triangles, size: renderer.getDrawingBufferSize(new THREE.Vector2()).toArray() };
    for (const a of more) level.remove(a.root);
    renderer.setPixelRatio(scale); renderer.setAnimationLoop(loop);
    return r;
  },
});
