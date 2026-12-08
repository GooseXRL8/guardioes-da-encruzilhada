// Render por software do GLB gerado (ferramenta da F2): confere modelagem,
// pintura e poses sem navegador. Amostra o atlas pelo vizinho mais próximo e sombreia por face (o jogo filtra e suaviza).
// node tools/render.mjs <id> <saida.png> [noite|chapado] [clipe] [t] [painéis]
// painéis: lista "yaw:pitch:cx:cy:span:W:H" separada por "," (graus; m; px). Padrão: frente, 3/4, lado, costas + rosto.
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { THREE, GLTFLoader, encodePNG } from './gen/three.mjs';

const [id, out, mode = 'noite', clipName = '', tArg = '0', panelsArg = ''] = process.argv.slice(2);
const buf = readFileSync(id.startsWith('_') ? `tools/out/${id}.glb` : `public/models/${id}.glb`);
const gltf = await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '');

function readPNG(path) { // só o que encodePNG grava: RGBA 8 bits, filtro 0
  const b = readFileSync(path), w = b.readUInt32BE(16), h = b.readUInt32BE(20), idat = [];
  for (let o = 8; o < b.length;) { const len = b.readUInt32BE(o), type = b.toString('latin1', o + 4, o + 8); if (type === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + len)); o += 12 + len; }
  const raw = inflateSync(Buffer.concat(idat)), px = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) { if (raw[y * (w * 4 + 1)] !== 0) throw Error('filtro'); px.set(raw.subarray(y * (w * 4 + 1) + 1, (y + 1) * (w * 4 + 1)), y * w * 4); }
  return { w, h, px };
}
const tex = readPNG(`tools/out/atlas-${id}.png`);
let mesh;
gltf.scene.traverse((o) => o.isSkinnedMesh && (mesh = o));
if (clipName) {
  const mixer = new THREE.AnimationMixer(gltf.scene);
  mixer.clipAction(gltf.animations.find((a) => a.name === clipName) ?? (() => { throw Error('clipe ' + clipName); })()).play();
  mixer.setTime(+tArg);
}
const lid = gltf.scene.getObjectByName('Blink');
lid?.scale.setScalar(process.env.BLINK ? 1 : 0); // como o jogo: olho aberto (BLINK=1: fechado, para ver as pálpebras)
gltf.scene.updateMatrixWorld(true);
const glow = mesh.material.emissiveMap ? mesh.material.emissiveIntensity : 0;
const P = mesh.geometry.attributes.position, UV = mesh.geometry.attributes.uv, I = mesh.geometry.index.array, v = new THREE.Vector3();
const pos = Array.from({ length: P.count }, (_, i) => mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).clone());

const lin = (c) => (c / 255) ** 2.2, srgb = (x) => Math.round(255 * Math.min(1, Math.max(0, x)) ** (1 / 2.2));
const aces = (c) => { // ACESFilmic do three r170 (exposição 1,6)
  const e = c.map((x) => (x * 1.6) / 0.6);
  const a = [0.59719 * e[0] + 0.35458 * e[1] + 0.04823 * e[2], 0.076 * e[0] + 0.90834 * e[1] + 0.01566 * e[2], 0.0284 * e[0] + 0.13383 * e[1] + 0.83777 * e[2]];
  const f = a.map((x) => (x * (x + 0.0245786) - 0.000090537) / (x * (0.983729 * x + 0.432951) + 0.238081));
  return [1.60475 * f[0] - 0.53108 * f[1] - 0.07367 * f[2], -0.10208 * f[0] + 1.10813 * f[1] - 0.00605 * f[2], -0.00327 * f[0] - 0.07276 * f[1] + 1.07602 * f[2]];
};
const SKY = [0x6a, 0x7a, 0xb0].map(lin), GROUND = [0x24, 0x1c, 0x10].map(lin), MOON = [0xa8, 0xbc, 0xff].map(lin), L = new THREE.Vector3(-0.4, 0.75, 0.55).normalize();

function render([yaw, pitch, cx, cy, span, W, H]) {
  const a = (yaw * Math.PI) / 180, b = (pitch * Math.PI) / 180, k = H / span, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
  const S = pos.map((p) => { const x = p.x * ca - p.z * sa, z = p.x * sa + p.z * ca; return [(x - cx) * k + W / 2, (cy - (p.y * cb - z * sb)) * k + H / 2, z * cb + p.y * sb]; });
  const img = new Uint8Array(W * H * 4), zb = new Float32Array(W * H).fill(-1e9), bg = mode === 'noite' ? [14, 21, 38] : [96, 96, 100];
  for (let i = 0; i < W * H; i++) img.set([...bg, 255], i * 4);
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let t = 0; t < I.length; t += 3) {
    const [i0, i1, i2] = [I[t], I[t + 1], I[t + 2]], [A, B, C] = [S[i0], S[i1], S[i2]];
    const area = (B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]);
    if (area >= 0) continue; // tela com y para baixo: CCW do three vira área negativa
    nn.crossVectors(e1.subVectors(pos[i1], pos[i0]), e2.subVectors(pos[i2], pos[i0])).normalize();
    const lam = Math.max(0, nn.dot(L)), hw = 0.5 * nn.y + 0.5;
    const x0 = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(A[0], B[0], C[0])));
    const y0 = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(A[1], B[1], C[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((B[0] - px) * (C[1] - py) - (C[0] - px) * (B[1] - py)) / area, w1 = ((C[0] - px) * (A[1] - py) - (A[0] - px) * (C[1] - py)) / area, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * A[2] + w1 * B[2] + w2 * C[2];
      if (z <= zb[y * W + x]) continue;
      zb[y * W + x] = z;
      const u = w0 * UV.getX(i0) + w1 * UV.getX(i1) + w2 * UV.getX(i2), vv = w0 * UV.getY(i0) + w1 * UV.getY(i1) + w2 * UV.getY(i2);
      const o = (Math.min(tex.h - 1, Math.floor(vv * tex.h)) * tex.w + Math.min(tex.w - 1, Math.floor(u * tex.w))) * 4;
      const al = [tex.px[o], tex.px[o + 1], tex.px[o + 2]];
      let c;
      if (mode === 'noite') c = aces(al.map((q, j) => lin(q) * ((SKY[j] * hw + GROUND[j] * (1 - hw)) * 1.8 + MOON[j] * 2.4 * lam) / Math.PI + lin(q) * glow)).map(srgb);
      else c = al.map((q) => Math.round(q * (0.72 + 0.28 * lam + 0.1 * nn.z)));
      img.set([...c, 255], (y * W + x) * 4);
    }
  }
  return { img, W, H };
}

const def = '0:0:0:0.9:2:220:440,35:0:0:0.9:2:220:440,90:0:0:0.9:2:220:440,180:0:0:0.9:2:220:440,0:0:0:1.6:0.3:440:440';
const panels = (panelsArg || def).split(',').map((s) => s.split(':').map(Number)).map(render);
const W = panels.reduce((s, p) => s + p.W, 0), H = Math.max(...panels.map((p) => p.H)), img = new Uint8Array(W * H * 4);
let X = 0;
for (const p of panels) { for (let y = 0; y < p.H; y++) img.set(p.img.subarray(y * p.W * 4, (y + 1) * p.W * 4), (y * W + X) * 4); X += p.W; }
writeFileSync(out, encodePNG(W, H, img));
console.log(`${out}: ${W}×${H}, ${I.length / 3} tri`);
