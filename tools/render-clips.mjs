// Ferramenta da F2: desenha quadros de um clipe com a malha skinada (sombreamento chapado + cor do atlas) num PNG.
// uso: node tools/render-clips.mjs <id> <Clip> [tempos "0,0.06,0.12" | n] [vistas fst]  → tools/out/_pose-<id>-<Clip>.png (vistas: f frente, s lado, t topo)
import { writeFileSync } from 'node:fs';
import { THREE, encodePNG } from './gen/three.mjs';
import { rig } from './gen/rig.mjs';
import { api } from './gen/anim.mjs';

// ou: node tools/render-clips.mjs <id> Clip@t Clip@t … [vistas]  → tools/out/_pose-<id>-mix.png
const args = process.argv.slice(2), id = args[0], mixed = args.some((a) => a.includes('@'));
const [name, when = '8', views = 'fs'] = mixed ? ['mix', '', /^[fst]+$/.test(args.at(-1)) ? args.at(-1) : 'fs'] : args.slice(1);
const specs = mixed ? args.filter((a) => a.includes('@')).map((a) => a.split('@')) : null;
const ch = (await import(`./characters/${id}.mjs`)).default;
const c = rig(ch.rig);
ch.model(c);
const A = api(c);
const clips = ch.clips(A);
const built = c.build(id, ch);
let mesh;
built.root.traverse((o) => { if (o.isSkinnedMesh) mesh = o; });
const find = (n) => clips.find((k) => k.name === n) ?? (() => { throw new Error(`sem clipe ${n}: ${clips.map((k) => k.name)}`); })();
const clip = mixed ? null : find(name);
const frames = mixed ? specs.map(([n, t]) => [find(n), +t]) : (when.includes(',') || when.includes('.') ? when.split(',').map(Number) : Array.from({ length: +when }, (_, i) => (clip.duration * i) / (+when - 1))).map((t) => [clip, t]);
const times = frames.map((f) => f[1]);
const tex = mesh.material.map.image, N = tex.width;
const geo = mesh.geometry, P = geo.attributes.position, UV = geo.attributes.uv, I = geo.index.array;
const interp = new Map(frames.map(([k]) => [k, k.tracks.map((t) => [built.root.getObjectByName(t.name.split('.')[0]), t.name.split('.')[1], t.createInterpolant()])]));

const W = 170, H = 250, S = 95, Y0 = 0.2; // px, px/m, metros abaixo do chão no pé do painel
const img = new Uint8Array(W * times.length * H * views.length * 4);
const IW = W * times.length;
for (let i = 0; i < img.length; i += 4) img.set([48, 50, 58, 255], i);
const zbuf = new Float32Array(IW * H * views.length).fill(-1e9);
const L = new THREE.Vector3(0.4, 0.8, 0.6).normalize();
const proj = { f: (p) => [p.x, p.y, p.z], s: (p) => [p.z, p.y, -p.x], t: (p) => [-p.x, p.z + 1.0, p.y] };

frames.forEach(([k, t], col) => {
  built.root.getObjectByName('Hips').scale.set(1, 1, 1);
  for (const [bone, prop, it] of interp.get(k)) {
    const v = it.evaluate(t);
    if (prop === 'quaternion') bone.quaternion.fromArray(v); else bone[prop].fromArray(v);
  }
  built.root.updateMatrixWorld(true);
  const w = [];
  for (let i = 0; i < P.count; i++) w.push(mesh.applyBoneTransform(i, new THREE.Vector3().fromBufferAttribute(P, i)));
  [...views].forEach((vw, row) => {
    const ox = col * W + W / 2, oy = row * H + H - Y0 * S; // origem do painel (x = 0, y = 0)
    for (let x = col * W; x < col * W + W; x++) put(x, row * H + H - Y0 * S, [90, 95, 110], 1e8); // chão
    for (let tri = 0; tri < I.length; tri += 3) {
      const a = w[I[tri]], b = w[I[tri + 1]], cc = w[I[tri + 2]];
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(cc, a)).normalize();
      const u = (UV.getX(I[tri]) + UV.getX(I[tri + 1]) + UV.getX(I[tri + 2])) / 3, v = (UV.getY(I[tri]) + UV.getY(I[tri + 1]) + UV.getY(I[tri + 2])) / 3;
      const o = (Math.min(N - 1, Math.floor(v * N)) * N + Math.min(N - 1, Math.floor(u * N))) * 4;
      const k = 0.35 + 0.65 * Math.abs(n.dot(L));
      const col3 = [tex.data[o] * k + 25, tex.data[o + 1] * k + 25, tex.data[o + 2] * k + 25];
      const q = [a, b, cc].map((p) => { const [x, y, d] = proj[vw](p); return [ox + x * S, oy - y * S, d]; });
      raster(q, col3, row);
    }
  });
});
function put(x, y, rgb, d) {
  x = Math.round(x); y = Math.round(y);
  if (x < 0 || y < 0 || x >= IW || y >= H * views.length) return;
  const i = y * IW + x;
  if (d < zbuf[i]) return;
  zbuf[i] = d;
  img.set([Math.min(255, rgb[0]), Math.min(255, rgb[1]), Math.min(255, rgb[2]), 255], i * 4);
}
function raster(q, rgb, row) {
  const xs = q.map((p) => p[0]), ys = q.map((p) => p[1]);
  const x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(IW - 1, Math.ceil(Math.max(...xs)));
  const y0 = Math.max(row * H, Math.floor(Math.min(...ys))), y1 = Math.min(row * H + H - 1, Math.ceil(Math.max(...ys)));
  const [[ax, ay, ad], [bx, by, bd], [cx, cy, cd]] = q;
  const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
  if (Math.abs(den) < 1e-9) return;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const l0 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / den, l1 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / den, l2 = 1 - l0 - l1;
    if (l0 < 0 || l1 < 0 || l2 < 0) continue;
    put(x, y, rgb, l0 * ad + l1 * bd + l2 * cd);
  }
}
const file = new URL(`./out/_pose-${id}-${name}.png`, import.meta.url);
writeFileSync(file, encodePNG(IW, H * views.length, img));
console.log(`${file.pathname} tempos ${times.map((t) => t.toFixed(3)).join(' ')}`);
