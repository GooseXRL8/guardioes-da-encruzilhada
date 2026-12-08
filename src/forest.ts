import * as THREE from 'three';

export interface Forest {
  update(time: number): void;
  roomLight: THREE.PointLight; // luz piscando do quarto do humano (cutscene)
  portal: THREE.Mesh; // gira de fogo onde a entidade chega
  /** Uma luz só, que serve ao quarto na cutscene e às velas da clareira no jogo
   *  (cada luz pontual a mais pesa muito quando o PC renderiza sem placa de vídeo). */
  lightAt(place: 'room' | 'clearing'): void;
}

const HUT = new THREE.Vector3(0, 0, 14); // casa do humano, a porta dá para a trilha (longe da câmera do jogo)

/** Monta a floresta noturna em volta da trilha `path` ([x0,z0,x1,z1,...]). */
export function buildForest(scene: THREE.Scene, path: Float32Array | number[]): Forest {
  scene.background = new THREE.Color(0x0e1526);
  scene.fog = new THREE.FogExp2(0x0e1526, 0.03); // mesma cor do fundo: esconde o corte do `camera.far`

  scene.add(new THREE.HemisphereLight(0x6a7ab0, 0x241c10, 1.8));
  const moon = new THREE.DirectionalLight(0xa8bcff, 2.4);
  moon.position.set(-30, 60, 20);
  scene.add(moon, moon.target);

  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < path.length; i += 2) pts.push(new THREE.Vector2(path[i], path[i + 1]));
  const end = pts[pts.length - 1];

  // Chão
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: 0x1c2a16 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = -60;
  scene.add(ground);

  // Trilha de terra entre os pontos
  const dirt = new THREE.MeshLambertMaterial({ color: 0x4f3d2a });
  const seg = (a: THREE.Vector2, b: THREE.Vector2, w: number) => {
    const len = a.distanceTo(b);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, len + w), dirt);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.atan2(b.x - a.x, b.y - a.y) + Math.PI;
    m.position.set((a.x + b.x) / 2, 0.01, (a.y + b.y) / 2);
    scene.add(m);
  };
  seg(new THREE.Vector2(HUT.x, HUT.z), pts[0], 3);
  for (let i = 0; i < pts.length - 1; i++) seg(pts[i], pts[i + 1], 4);
  // Encruzilhada na clareira final
  seg(new THREE.Vector2(end.x - 14, end.y), new THREE.Vector2(end.x + 14, end.y), 4);

  // Distância de um ponto até a trilha (para não plantar árvore nela)
  const distToPath = (x: number, z: number) => {
    let best = Infinity;
    const p = new THREE.Vector2(x, z);
    const all = [new THREE.Vector2(HUT.x, HUT.z), ...pts];
    for (let i = 0; i < all.length - 1; i++) {
      const a = all[i], b = all[i + 1];
      const ab = b.clone().sub(a);
      const t = THREE.MathUtils.clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
      best = Math.min(best, p.distanceTo(a.clone().addScaledVector(ab, t)));
    }
    return Math.min(best, p.distanceTo(end) - 10);
  };

  // Árvores instanciadas em faixas de 20 m ao longo de z, para a câmera descartar
  // as faixas fora de vista (um InstancedMesh único é desenhado inteiro sempre).
  const N = 700;
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.35, 5, 6);
  const crownGeo = new THREE.ConeGeometry(2.2, 6, 7);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x33241a });
  const crownMat = new THREE.MeshLambertMaterial({ color: 0x18321f });
  const bands = new Map<number, [THREE.Matrix4, THREE.Matrix4][]>();
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let n = 0; n < N; ) {
    const x = (rnd() - 0.5) * 120;
    const z = 25 - rnd() * 185;
    if (distToPath(x, z) < 6 || Math.hypot(x - HUT.x, z - HUT.z) < 7) continue;
    const s = 0.7 + rnd() * 0.9;
    const t = new THREE.Matrix4().compose(new THREE.Vector3(x, 2.5 * s, z), new THREE.Quaternion(), new THREE.Vector3(s, s, s));
    const c = new THREE.Matrix4().compose(new THREE.Vector3(x, 6.5 * s, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6), new THREE.Vector3(s, s * (0.8 + rnd() * 0.6), s));
    const band = Math.floor(z / 20);
    if (!bands.has(band)) bands.set(band, []);
    bands.get(band)!.push([t, c]);
    n++;
  }
  for (const list of bands.values()) {
    const trunk = new THREE.InstancedMesh(trunkGeo, trunkMat, list.length);
    const crown = new THREE.InstancedMesh(crownGeo, crownMat, list.length);
    list.forEach(([t, c], i) => {
      trunk.setMatrixAt(i, t);
      crown.setMatrixAt(i, c);
    });
    scene.add(trunk, crown);
  }

  // Casa do humano: quarto visto por dentro (a parede da frente, com a porta, fica em z = HUT.z - 3)
  const hut = new THREE.Group();
  hut.position.copy(HUT);
  const wall = new THREE.MeshLambertMaterial({ color: 0x3a2a1e, side: THREE.DoubleSide });
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
    m.position.set(x, y, z);
    hut.add(m);
  };
  box(6, 3, 0.2, 0, 1.5, 3); // fundo
  box(0.2, 3, 6, -3, 1.5, 0);
  box(0.2, 3, 6, 3, 1.5, 0);
  box(2.4, 3, 0.2, -1.8, 1.5, -3); // frente, com vão de porta no meio
  box(2.4, 3, 0.2, 1.8, 1.5, -3);
  box(1.2, 0.8, 0.2, 0, 2.6, -3);
  box(6.4, 0.2, 6.4, 0, 3.1, 0); // teto
  const bed = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 2.2), new THREE.MeshLambertMaterial({ color: 0x4a4a55 }));
  bed.position.set(-1.8, 0.25, 1.5);
  hut.add(bed);
  scene.add(hut);
  const roomLight = new THREE.PointLight(0xffb070, 3, 9, 1.5);
  scene.add(roomLight);

  // Velas e luz na clareira da encruzilhada
  const candleMat = new THREE.MeshLambertMaterial({ color: 0xf5f0e0 });
  const flameMat = new THREE.MeshLambertMaterial({ color: 0xffaa33, emissive: 0xff8800, emissiveIntensity: 3 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 8), candleMat);
    c.position.set(end.x + Math.sin(a) * 3, 0.17, end.y + Math.cos(a) * 3);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), flameMat);
    f.position.set(0, 0.24, 0);
    c.add(f);
    scene.add(c);
  }
  let atClearing = false;
  const lightAt = (place: 'room' | 'clearing') => {
    atClearing = place === 'clearing';
    if (atClearing) roomLight.position.set(end.x, 2, end.y);
    else roomLight.position.set(HUT.x + 1, 2.4, HUT.z);
    roomLight.color.setHex(atClearing ? 0xffaa55 : 0xffb070);
    roomLight.distance = atClearing ? 18 : 9;
  };
  lightAt('room');

  // Gira de fogo (portal) — aparece na cutscene e nos especiais
  const portal = new THREE.Mesh(
    new THREE.TorusGeometry(1.2, 0.12, 8, 40),
    new THREE.MeshLambertMaterial({ color: 0xff3300, emissive: 0xff2200, emissiveIntensity: 4, transparent: true }),
  );
  portal.rotation.x = -Math.PI / 2;
  portal.visible = false;
  scene.add(portal);

  // Vagalumes
  const flies = new THREE.BufferGeometry();
  const fp = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) fp.set([(rnd() - 0.5) * 50, 0.5 + rnd() * 3, 20 - rnd() * 170], i * 3);
  flies.setAttribute('position', new THREE.BufferAttribute(fp, 3));
  const fly = new THREE.Points(flies, new THREE.PointsMaterial({ color: 0xc8ff6a, size: 0.12, transparent: true, opacity: 0.8 }));
  scene.add(fly);

  return {
    roomLight,
    portal,
    lightAt,
    update(time) {
      fly.position.y = Math.sin(time * 0.7) * 0.3;
      fly.position.x = Math.sin(time * 0.3) * 0.5;
      (fly.material as THREE.PointsMaterial).opacity = 0.5 + Math.sin(time * 3) * 0.3;
      if (atClearing) roomLight.intensity = 5 + Math.sin(time * 9) * 0.6 + Math.sin(time * 23) * 0.3;
      portal.rotation.z = time * 2;
    },
  };
}

export { HUT };
