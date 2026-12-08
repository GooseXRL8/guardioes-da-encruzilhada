// Conferências do GLB depois da releitura (falham com assert). Orçamentos e contrato: plano, §9 e §10.1.
import assert from 'node:assert';
import { THREE } from './three.mjs';
import { CORE, CLOTH, CLOTH_PARENT, joints } from './rig.mjs';

export const BUDGET = {
  hero: { tris: 12000, texelsPerM: 150, springs: 24 },
  human: { tris: 8000, texelsPerM: 150, springs: 0 },
  obsessor: { tris: 3000, texelsPerM: 75, springs: 8 },
  test: { tris: 16000, texelsPerM: 150, springs: 40 }, // _manequim: testa a biblioteca inteira de uma vez
};

/** `ch` = o arquivo do personagem; `built` = { texelsPerM } do build. Devolve o resumo para o relatório. */
export function checkGlb(id, gltf, ch, built) {
  const say = (m) => `${id}: ${m}`;
  const warnings = [];
  const budget = (ok, msg) => { if (ok) return; if (ch.legacy) warnings.push(msg); else assert.fail(say(msg)); };

  const meshes = [];
  gltf.scene.traverse((o) => o.isSkinnedMesh && meshes.push(o));
  assert.equal(meshes.length, 1, say('precisa de 1 SkinnedMesh'));
  const mesh = meshes[0], m = mesh.material, geo = mesh.geometry;

  // Material e textura
  assert.ok(m.isMeshStandardMaterial && m.map, say('1 MeshStandardMaterial com map'));
  assert.equal(m.color.getHex(), 0xffffff, say('cor do material tem de ser branca (senão multiplica o atlas)'));
  assert.ok(m.side === THREE.FrontSide && !m.transparent && m.alphaTest === 0, say('material opaco e FrontSide'));
  if (ch.glow) {
    assert.ok(m.emissiveMap === m.map && m.emissive.getHex() === 0xffffff, say('emissiveMap = atlas, emissive branco'));
    assert.ok(Math.abs(m.emissiveIntensity - ch.glow) < 1e-6, say(`emissiveIntensity ${m.emissiveIntensity} ≠ ${ch.glow}`));
  } else assert.ok(!m.emissiveMap, say('emissiveMap só no obsessor'));
  const t = m.map, N = ch.atlas ?? 512;
  assert.ok(t.image.width === N && t.image.height === N, say(`atlas ${t.image.width}×${t.image.height} ≠ ${N}²`));
  assert.ok(t.minFilter === THREE.LinearMipmapNearestFilter && t.magFilter === THREE.LinearFilter && t.generateMipmaps, say('filtros do atlas'));
  assert.ok(t.colorSpace === THREE.SRGBColorSpace && t.flipY === false, say('atlas em sRGB e flipY false'));

  // Orçamentos
  const B = BUDGET[ch.kind] ?? assert.fail(say(`kind desconhecido: ${ch.kind}`));
  const tris = geo.index.count / 3;
  budget(tris <= B.tris, `${tris} triângulos > ${B.tris}`);
  budget(built.texelsPerM >= B.texelsPerM, `${built.texelsPerM} texels/m < ${B.texelsPerM}`);

  // Ossos: os 19 do corpo, na ordem e no repouso de sempre; depois só pano e Blink
  const bs = mesh.skeleton.bones, table = joints(ch.rig);
  assert.ok(bs.length <= 64, say(`${bs.length} ossos > 64`));
  assert.deepEqual(bs.slice(0, CORE.length).map((b) => b.name), CORE, say('os 19 primeiros ossos têm de ser CORE, na ordem'));
  CORE.forEach((n, i) => {
    const [parent, pos] = table[n], want = parent ? pos.clone().sub(table[parent][1]) : pos;
    assert.ok(bs[i].position.distanceTo(want) < 1e-4 && bs[i].quaternion.angleTo(new THREE.Quaternion()) < 1e-6, say(`repouso de ${n} mudou`));
  });
  assert.equal(bs[6].children[0]?.name, 'LeftForeArm', say('LeftArm.children[0] tem de ser LeftForeArm (armZ)'));
  assert.equal(bs[13].children[0]?.name, 'RightForeArm', say('RightArm.children[0] tem de ser RightForeArm (armZ)'));
  for (const b of bs) assert.equal(b.name, b.userData.name ?? b.name, say(`osso renomeado na releitura: ${b.userData.name} → ${b.name}`));
  const isCloth = (b) => b && CLOTH.test(b.name);
  let springs = 0;
  const tips = [];
  for (const b of bs.slice(CORE.length)) {
    if (b.name === 'Blink') { assert.equal(b.parent?.name, 'Head', say('Blink é filho de Head')); continue; }
    assert.ok(isCloth(b), say(`osso extra fora do padrão: ${b.name}`));
    const [g, chain, seg] = b.name.split('_');
    const parentOk = seg === '0' ? b.parent?.name === CLOTH_PARENT[g] : b.parent?.name === `${g}_${chain}_${+seg - 1}`;
    assert.ok(parentOk, say(`${b.name}: pai ${b.parent?.name} não permitido`));
    const kids = b.children.filter(isCloth);
    assert.ok(kids.length <= 1, say(`${b.name}: cadeia com ramificação`));
    if (kids.length) springs++; else tips.push(bs.indexOf(b));
  }
  budget(springs <= B.springs, `${springs} molas > ${B.springs}`);

  // Pesos e uv
  const si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, uv = geo.attributes.uv;
  const used = new Float64Array(bs.length), blink = bs.findIndex((b) => b.name === 'Blink');
  for (let i = 0; i < si.count; i++) {
    let sum = 0, onBlink = 0;
    for (let k = 0; k < 4; k++) {
      const b = si.getComponent(i, k), w = sw.getComponent(i, k);
      assert.ok(b < bs.length, say(`skinIndex ${b} inválido`));
      sum += w; used[b] += w;
      if (b === blink) onBlink += w;
    }
    assert.ok(Math.abs(sum - 1) < 1e-3, say(`pesos do vértice ${i} somam ${sum}`));
    assert.ok(onBlink === 0 || Math.abs(onBlink - 1) < 1e-3, say(`vértice ${i}: pálpebra tem de ser 100% Blink`));
    const u = uv.getX(i), v = uv.getY(i);
    assert.ok(u >= -1e-6 && u <= 1 + 1e-6 && v >= -1e-6 && v <= 1 + 1e-6, say(`uv fora de [0,1] no vértice ${i}`));
  }
  for (const i of tips) assert.equal(used[i], 0, say(`ponta de cadeia ${bs[i].name} não pode ter peso`));

  // Caixa e velocidade
  const bb = new THREE.Box3().setFromObject(gltf.scene), height = bb.max.y - bb.min.y;
  assert.ok(Math.abs(bb.min.y) <= 0.02, say(`pé fora do chão: min.y ${bb.min.y.toFixed(3)}`));
  if (ch.height) assert.ok(Math.abs(height - ch.height) <= 0.03, say(`altura ${height.toFixed(3)} ≠ ${ch.height} ± 0,03 (o jogo escala pela caixa)`));
  assert.equal(bs[0].userData.runSpeed, ch.runSpeed, say('Hips.userData.runSpeed'));

  return { triangles: tris, bones: bs.length, springs, texelsPerM: built.texelsPerM, height: +height.toFixed(3), clips: gltf.animations.map((a) => a.name), warnings };
}
