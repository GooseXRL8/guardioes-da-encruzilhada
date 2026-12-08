// Galeria de conferência dos personagens (só no vite dev; o build usa só index.html). Mesmo caminho do jogo: instantiate + animate.
// galeria.html?id=<id>&glb=<url>&kind=0..3&code=0..13&combo=0..2&p=0..1&run=1&slow&cam=front|back|side|face|game&pr=0.4
//   sem id: os 9 em fila · sem p: o progresso percorre o clipe em loop · run=1: corre em círculo na velocidade do Run
//   kind: altura de ENEMY_HEIGHT e variante _kind · slow: dt × 0,25 · pr: pixelRatio
// Teclas: ←/→ código · C combo · Espaço pausa · L luz de estúdio.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { animate, CLIP, ENEMY_HEIGHT, heroDoll, humanDoll, instantiate, obsessorDoll, preload } from './models';
import { ROSTER } from './roster';

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => (q.has(k) ? Number(q.get(k)) : d);
const kind = num('kind', 0), run = q.get('run') === '1', slow = q.has('slow'), cam = q.get('cam') ?? 'front';
const fixedP = q.has('p') ? num('p', 0) : null;
let code = num('code', run ? 1 : 0), combo = num('combo', 0) % 3, paused = false;

// Mesma saída e luz do jogo (main.ts e forest.ts); L troca pela luz de estúdio.
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(num('pr', Math.min(devicePixelRatio, 1)));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.6;
document.body.appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 70);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
const scene = new THREE.Scene();
const sky = new THREE.Color(0x0e1526), fog = new THREE.FogExp2(0x0e1526, 0.03);
const moon = new THREE.DirectionalLight(0xa8bcff, 2.4), key = new THREE.DirectionalLight(0xffffff, 2);
moon.position.set(-30, 60, 20);
key.position.set(2, 4, 5);
const night = new THREE.Group().add(new THREE.HemisphereLight(0x6a7ab0, 0x241c10, 1.8), moon);
const studio = new THREE.Group().add(new THREE.HemisphereLight(0xffffff, 0x555555, 1.5), key);
scene.add(night, studio, new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x1c2a16 })));
const light = (on: boolean) => {
  studio.visible = on;
  night.visible = aura.visible = !on;
  scene.background = on ? new THREE.Color(0x50545c) : sky;
  scene.fog = on || actors.length > 1 ? null : fog; // a fila é vista de 20–45 m: a neblina do jogo apagaria todos
};

// Personagens: os mesmos GLB, alturas e variantes do jogo (sem GLB, o boneco de reserva)
const ids = q.has('glb') ? ['glb'] : q.has('id') ? [q.get('id')!] : ['humano', 'obsessor', ...ROSTER.map((e) => e.id)];
const enemy = (id: string) => id === 'obsessor' || q.has('kind');
const heights = ids.map((id) => (enemy(id) ? ENEMY_HEIGHT[kind] : id === 'humano' ? 1.75 : 1.85));
const actors = await Promise.all(ids.map(async (id, i) => {
  const e = ROSTER.find((r) => r.id === id);
  const gltf = await (id === 'glb' ? new GLTFLoader().loadAsync(q.get('glb')!).catch(() => null) : preload(id));
  return instantiate(gltf, heights[i], () => (e ? heroDoll(e) : enemy(id) ? obsessorDoll(kind) : humanDoll()), enemy(id) ? `_${kind}` : '');
}));
actors.forEach((a) => scene.add(a.root));
const hero = ROSTER.find((r) => r.id === ids[0]);
const aura = new THREE.PointLight(hero && hero.accent !== 0x111111 ? hero.accent : 0xff3300, 4, 10, 1.5); // como glow() no main.ts
aura.position.y = 2.2;
actors[Math.floor(actors.length / 2)].root.add(aura);
light(false);

// Câmeras relativas ao ator (giram com ele); 'game' é a do jogo, fixa no mundo. A fila é vista de longe, sem girar.
const CAM: Record<string, [number, number, number]> = { front: [0, 0.1, 3.6], back: [0, 0.1, -3.6], side: [3.6, 0.1, 0], face: [0, 0, 0.6], game: [0, 3.2, 7] };
const tgt = new THREE.Vector3(), off = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
function aim() {
  const a = actors[0], one = actors.length === 1, k = heights[0] / 1.85, head = a.root.getObjectByName('Head');
  scene.updateMatrixWorld();
  if (!one) tgt.set(0, 1, 0);
  else if (cam === 'face' && head) head.localToWorld(tgt.set(0, 0.06, 0)); // olhos ~6 cm acima do osso
  else tgt.copy(a.root.position).y += (cam === 'game' ? 1.3 : 1) * k;
  off.fromArray(CAM[cam] ?? CAM.front).multiplyScalar(one ? k : actors.length * 0.7);
  if (one && cam !== 'game') off.applyAxisAngle(UP, a.root.rotation.y);
  camera.position.copy(tgt).add(off);
  camera.lookAt(tgt);
}

const clock = new THREE.Clock(), info = document.getElementById('info')!;
let t = 0;
renderer.setAnimationLoop(() => {
  const raw = Math.min(clock.getDelta(), 0.05); // lido sempre, senão a volta da pausa traria um dt enorme
  const dt = paused ? 0 : raw * (slow ? 0.25 : 1);
  t += dt;
  actors.forEach((a, i) => {
    const x = (i - (actors.length - 1) / 2) * (run ? 5 : 1.6);
    if (run) { // círculo de 2 m na velocidade para a qual o Run foi feito: ritmo 1 e pano solto
      const th = (t * (a.ctl?.runRef ?? 6)) / 2;
      a.root.position.set(x + 2 * Math.sin(th), 0, 2 * Math.cos(th));
      a.root.rotation.y = th + Math.PI / 2;
    } else a.root.position.set(x, 0, 0);
    const dur = a.ctl?.cur?.getClip().duration ?? 1;
    animate(a, code, fixedP ?? (t % dur) / dur, dt, t, combo);
  });
  aim();
  renderer.render(scene, camera);
  const k = actors[0].ctl?.cur;
  info.textContent = [
    `código ${code} (${CLIP[code]?.[0] ?? '?'}) combo ${combo}${paused ? ' · pausa' : ''} → ${k ? k.getClip().name : 'pose(), sem clipes'}`,
    `p ${k ? (k.time / k.getClip().duration).toFixed(3) : '-'} · ${renderer.info.render.calls} draw calls · ${renderer.info.render.triangles} triângulos (com o chão: +1 e +2)`,
    '←/→ código · C combo · Espaço pausa · L luz de estúdio',
  ].join('\n');
});
addEventListener('keydown', (e) => {
  if (e.code === 'ArrowRight' || e.code === 'ArrowLeft') code = (code + (e.code === 'ArrowRight' ? 1 : 13)) % 14;
  if (e.code === 'KeyC') combo = (combo + 1) % 3;
  if (e.code === 'Space') paused = !paused;
  if (e.code === 'KeyL') light(!studio.visible);
});
