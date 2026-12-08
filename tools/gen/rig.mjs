// Esqueleto, peças com pesos e montagem do GLB: 1 SkinnedMesh, 1 material branco com o atlas.
import assert from 'node:assert';
import { THREE, V, mergeGeometries } from './three.mjs';
import { atlas, bakedLight } from './atlas.mjs';

export const armDir = (s) => V(s * Math.SQRT1_2, -Math.SQRT1_2, 0); // braços em A a 45°

/** Os 19 ossos do corpo. Nomes, ordem, repouso (rotação identidade) e posições são contrato com o jogo
 *  (armZ lê LeftArm.children[0], os clipes chaveiam por nome). Não mudar. */
export function joints({ shoulder = 0.22 } = {}) {
  const j = { Hips: [null, V(0, 0.95)], Spine: ['Hips', V(0, 1.08)], Chest: ['Spine', V(0, 1.25)], Neck: ['Chest', V(0, 1.47)], Head: ['Neck', V(0, 1.56)] };
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    const arm = V(s * shoulder, 1.41), fore = arm.clone().addScaledVector(armDir(s), 0.28), hand = fore.clone().addScaledVector(armDir(s), 0.25);
    Object.assign(j, {
      [`${side}Shoulder`]: ['Chest', V(s * 0.1, 1.42)], [`${side}Arm`]: [`${side}Shoulder`, arm],
      [`${side}ForeArm`]: [`${side}Arm`, fore], [`${side}Hand`]: [`${side}ForeArm`, hand],
      [`${side}UpLeg`]: ['Hips', V(s * 0.1, 0.92)], [`${side}Leg`]: [`${side}UpLeg`, V(s * 0.1, 0.5)],
      [`${side}Foot`]: [`${side}Leg`, V(s * 0.1, 0.08)],
    });
  }
  return j;
}
export const CORE = Object.keys(joints());
/** Ossos de pano: `${grupo}_${cadeia}_${segmento}`, simulados por mola no jogo; nenhum clipe mexe neles. */
export const CLOTH = /^(Cape|Skirt|Shawl|Scarf|Hair|Chain|Rag)_\d+_\d+$/;
export const CLOTH_PARENT = { Cape: 'Chest', Shawl: 'Chest', Skirt: 'Hips', Rag: 'Hips', Hair: 'Head', Scarf: 'Head', Chain: 'RightHand' };

export function rig(opts = {}) {
  const table = joints(opts);
  const names = Object.keys(table), abs = new Map(names.map((n) => [n, table[n][1].clone()]));
  const bones = names.map((n) => Object.assign(new THREE.Bone(), { name: n }));
  names.forEach((n, i) => {
    const [parent, pos] = table[n];
    bones[i].position.copy(parent ? pos.clone().sub(table[parent][1]) : pos);
    if (parent) bones[names.indexOf(parent)].add(bones[i]);
  });
  const parts = [], caps = [];
  const index = (n) => { const i = names.indexOf(n); assert.ok(i >= 0, `osso inexistente: ${n}`); return i; };

  return {
    names, caps,
    get bones() { return names.length; },
    /** Posição de repouso (absoluta) de um osso. */
    J: (n) => (abs.get(n) ?? assert.fail(`osso inexistente: ${n}`)).clone(),
    /** Centro da palma (lado s: +1 esquerda, −1 direita). */
    hand: (s) => abs.get(`${s < 0 ? 'Right' : 'Left'}Hand`).clone().addScaledVector(armDir(s), 0.045),

    /** Peça. `w` = nome de osso (rígida) | (p) => [[osso, peso], …] | null (usa geo.userData.wts: um [[osso, peso], …] por vértice).
     *  Os pesos somam por osso, ficam os 4 maiores e são normalizados. `region` vem de R() em atlas.mjs. */
    part(geo, w, region) {
      assert.ok(region?.paint, 'part(): região do atlas faltando');
      assert.ok(geo.attributes.normal && geo.attributes.uv, `${region.name}: peça sem normal ou uv`);
      const pos = geo.attributes.position, n = pos.count;
      if (!geo.index) geo.setIndex([...Array(n).keys()]);
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      if (typeof w === 'string') {
        const b = index(w);
        for (let i = 0; i < n; i++) { si[i * 4] = b; sw[i * 4] = 1; }
      } else {
        const wts = w === null ? geo.userData.wts : null, p = V(0, 0);
        assert.ok(typeof w === 'function' || wts?.length === n, `${region.name}: pesos por vértice faltando`);
        for (let i = 0; i < n; i++) {
          const acc = new Map();
          for (const [bn, x] of wts ? wts[i] : w(p.fromBufferAttribute(pos, i))) if (x > 0) acc.set(index(bn), (acc.get(index(bn)) ?? 0) + x);
          const top = [...acc].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((s, [, x]) => s + x, 0);
          assert.ok(sum > 0, `${region.name}: vértice ${i} sem peso`);
          top.forEach(([b, x], k) => { si[i * 4 + k] = b; sw[i * 4 + k] = x / sum; });
        }
      }
      geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
      geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      parts.push({ geo, region });
    },

    /** Osso extra (pano ou Blink), depois dos 19. `pos` é absoluta, no repouso. */
    bone(name, parent, pos) {
      assert.ok(!abs.has(name), `osso repetido: ${name}`);
      assert.ok(!['LeftArm', 'RightArm'].includes(parent), 'nada pendurado sob os braços: o jogo lê o 1º filho deles (armZ)');
      const b = Object.assign(new THREE.Bone(), { name });
      b.position.copy(pos).sub(abs.get(parent) ?? assert.fail(`pai inexistente: ${parent}`));
      bones[index(parent)].add(b);
      names.push(name); bones.push(b); abs.set(name, pos.clone());
      return b;
    },

    /** Cápsula do corpo (de a até b, raio r), usada na oclusão pintada. */
    cap(a, b, r) { caps.push([a.clone(), b.clone(), r]); },

    /** Junta tudo: atlas, uma geometria, material branco com o atlas (e emissiveMap se `glow`), runSpeed no Hips.
     *  Luz pintada: ch.light, ou bakedLight das cápsulas (+ sombra da aba ch.brim); os legados seguem chapados (luz 1). */
    build(id, { atlas: N = 512, glow = 0, runSpeed, light, legacy = false, brim = null } = {}) {
      assert.ok(runSpeed > 0, `${id}: runSpeed faltando`);
      const { texture, png, texelsPerM } = atlas(parts, N, light ?? (legacy ? () => 1 : bakedLight(caps, brim)));
      const KEEP = ['position', 'normal', 'uv', 'skinIndex', 'skinWeight'];
      for (const { geo } of parts) {
        for (const k of Object.keys(geo.attributes)) if (!KEEP.includes(k)) geo.deleteAttribute(k);
        geo.clearGroups();
        geo.userData = {}; // mergeGeometries juntaria o userData (uv0, pesos) e o exporter gravaria tudo como extras
      }
      const geometry = mergeGeometries(parts.map((p) => p.geo));
      assert.ok(geometry, `${id}: mergeGeometries falhou`);
      geometry.userData = {};
      const material = new THREE.MeshStandardMaterial({ name: 'Atlas', map: texture, roughness: 1, metalness: 0 });
      if (glow) Object.assign(material, { emissiveMap: texture, emissiveIntensity: glow }).emissive.setRGB(1, 1, 1);
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.name = 'Malha'; // o root já se chama `id`; nome repetido vira `_1` no loader
      const root = new THREE.Group();
      root.name = id;
      bones[0].userData.runSpeed = runSpeed;
      root.add(bones[0], mesh);
      root.updateMatrixWorld(true);
      mesh.bind(new THREE.Skeleton(bones));
      return { root, png, texelsPerM, triangles: geometry.index.count / 3 };
    },
  };
}
