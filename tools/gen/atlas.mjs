// Atlas pintado: uma ilha por peça × grupo, prateleiras com margem, uv remapeado, pintura em 3D e dilatação.
// Linha da imagem = v·N (flipY sempre false: nem o exporter nem o loader invertem nada).
import assert from 'node:assert';
import { THREE, V, encodePNG } from './three.mjs';

export const D = 400; // texels por metro antes de encolher para caber
const G = 4; // margem entre ilhas, em px (os mipmaps não misturam ilhas vizinhas de perto)

/** Cor sRGB 0..1 a partir de 0xRRGGBB. Nunca usar THREE.Color.r·255: são valores lineares e saem escuros demais. */
export const hex = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
export const flat = (h) => { const c = hex(h); return () => c; };

/** Região do atlas.
 *  `paint(p, n, uv0, isl)` → [r, g, b] sRGB 0..1. p e n são de repouso (metros, frente +Z, esquerda +X); uv0 é o uv original
 *  da peça; isl = { u0, u1, v0, v1, Lu, Lv } (Lu/Lv = metros por 1 de uv0, para tramas em metros).
 *  `density` multiplica os texels/m da região. `lit: false` = sem a luz pintada (metal falso, brilho).
 *  `swatch` > 0: todas as peças da região dividem um quadrado fixo de `swatch` px, pintado só por uv (p = n = null, sem luz). */
export const R = (name, paint, { density = 1, swatch = 0, lit = true } = {}) => ({ name, paint, density, swatch, lit });

/** Monta o atlas N×N das peças `{geo, region}` (geo indexada, com uv). Remapeia o uv de cada geo no lugar.
 *  `light(p, n)` multiplica a cor das regiões `lit`. Devolve a DataTexture, o PNG e os texels/m alcançados. */
export function atlas(parts, N, light = () => 1) {
  const isls = islands(parts);
  const { k, squares } = pack(isls, N);
  remap(isls, N);
  const img = new Uint8Array(N * N * 4), got = new Uint8Array(N * N);
  const put = (x, y, c) => {
    const o = (y * N + x) * 4;
    for (let j = 0; j < 3; j++) img[o + j] = Math.round(THREE.MathUtils.clamp(c[j], 0, 1) * 255);
    img[o + 3] = 255;
    got[y * N + x] = 1;
  };
  for (const [region, b] of squares)
    for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) put(b.x + x, b.y + y, region.paint(null, null, [(x + 0.5) / b.w, (y + 0.5) / b.h], null));
  for (const isl of isls) if (!isl.region.swatch) bake(isl, N, light, got, put);
  dilate(img, got, N, 4);
  for (let i = 0; i < N * N; i++) img[i * 4 + 3] = 255;
  const texture = new THREE.DataTexture(img, N, N);
  Object.assign(texture, {
    colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapNearestFilter,
    generateMipmaps: true, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, flipY: false, needsUpdate: true,
  });
  return { texture, png: encodePNG(N, N, img), texelsPerM: Math.round(D * k) };
}

function islands(parts) {
  const out = [], e1 = V(0, 0), e2 = V(0, 0), du = V(0, 0), dv = V(0, 0), P = [V(0, 0), V(0, 0), V(0, 0)];
  for (const { geo, region } of parts) {
    const pos = geo.attributes.position, uv = geo.attributes.uv, idx = geo.index.array;
    assert.ok(uv, `${region.name}: peça sem uv`);
    geo.userData.uv0 = uv.array.slice();
    const groups = geo.groups.length ? geo.groups : [{ start: 0, count: idx.length }];
    for (const g of groups) {
      const tri = idx.subarray(g.start, Math.min(g.start + g.count, idx.length));
      if (!tri.length) continue;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, area = 0, su = 0, sv = 0;
      for (let t = 0; t < tri.length; t += 3) {
        const [a, b, c] = [tri[t], tri[t + 1], tri[t + 2]];
        for (const i of [a, b, c]) {
          const u = uv.getX(i), v = uv.getY(i);
          u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
        }
        [a, b, c].forEach((i, j) => P[j].fromBufferAttribute(pos, i));
        e1.subVectors(P[1], P[0]); e2.subVectors(P[2], P[0]);
        const du1 = uv.getX(b) - uv.getX(a), dv1 = uv.getY(b) - uv.getY(a), du2 = uv.getX(c) - uv.getX(a), dv2 = uv.getY(c) - uv.getY(a);
        const det = du1 * dv2 - du2 * dv1, ar = e1.clone().cross(e2).length() / 2;
        if (Math.abs(det) < 1e-12 || ar === 0) continue;
        du.copy(e1).multiplyScalar(dv2).addScaledVector(e2, -dv1).divideScalar(det); // ∂P/∂u
        dv.copy(e2).multiplyScalar(du1).addScaledVector(e1, -du2).divideScalar(det); // ∂P/∂v
        su += du.length() * ar; sv += dv.length() * ar; area += ar;
      }
      out.push({ geo, region, tri, u0, u1, v0, v1, Lu: area ? su / area : 0, Lv: area ? sv / area : 0 });
    }
  }
  return out;
}

/** Prateleiras das ilhas mais altas para as mais baixas (ordem estável); se não couber, encolhe 10% e repete. */
function pack(isls, N) {
  for (let k = 1, tries = 0; tries < 80; k *= 0.9, tries++) {
    const boxes = [], squares = new Map();
    for (const isl of isls) {
      const r = isl.region;
      if (r.swatch) {
        if (!squares.has(r)) { squares.set(r, { w: r.swatch, h: r.swatch }); boxes.push(squares.get(r)); }
        isl.box = squares.get(r);
        continue;
      }
      const f = D * r.density * k;
      isl.box = { w: Math.max(1, Math.ceil((isl.u1 - isl.u0) * isl.Lu * f)), h: Math.max(1, Math.ceil((isl.v1 - isl.v0) * isl.Lv * f)) };
      boxes.push(isl.box);
    }
    const order = boxes.map((b, i) => [b, i]).sort((a, b) => b[0].h - a[0].h || a[1] - b[1]).map(([b]) => b);
    let x = G / 2, y = G / 2, shelf = 0, ok = true;
    for (const b of order) {
      if (x + b.w + G / 2 > N) { x = G / 2; y += shelf + G; shelf = 0; }
      if (b.w + G > N || y + b.h + G / 2 > N) { ok = false; break; }
      b.x = x; b.y = y;
      x += b.w + G; shelf = Math.max(shelf, b.h);
    }
    if (ok) return { k, squares };
  }
  assert.fail('atlas: as ilhas não couberam');
}

function remap(isls, N) {
  const owner = new Map(); // geo → dono de cada vértice (um vértice em duas ilhas teria dois uv)
  for (const isl of isls) {
    const { geo, box: b, u0, u1, v0, v1 } = isl, uv = geo.attributes.uv, uv0 = geo.userData.uv0;
    if (!owner.has(geo)) owner.set(geo, new Map());
    const own = owner.get(geo), du = u1 - u0 || 1, dv = v1 - v0 || 1;
    for (const i of isl.tri) {
      const prev = own.get(i);
      if (prev === isl) continue;
      assert.ok(prev === undefined, `${isl.region.name}: vértice ${i} em duas ilhas (separe os vértices entre grupos)`);
      own.set(i, isl);
      uv.setXY(i, (b.x + ((uv0[i * 2] - u0) / du) * b.w) / N, (b.y + ((uv0[i * 2 + 1] - v0) / dv) * b.h) / N);
    }
    uv.needsUpdate = true;
  }
  // Vértices que nenhum triângulo usa (polos da SphereGeometry) guardariam o uv antigo, que pode passar de 1.
  for (const [geo, own] of owner) for (let i = 0; i < geo.attributes.uv.count; i++) if (!own.has(i)) geo.attributes.uv.setXY(i, 0, 0);
}

/** Rasteriza os triângulos da ilha no atlas e pinta cada texel com p, n e uv0 interpolados. */
function bake(isl, N, light, got, put) {
  const { geo, region, tri } = isl, pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, uv0 = geo.userData.uv0;
  const p = V(0, 0), n = V(0, 0), X = [0, 0, 0], Y = [0, 0, 0];
  for (let t = 0; t < tri.length; t += 3) {
    const vs = [tri[t], tri[t + 1], tri[t + 2]];
    vs.forEach((i, j) => { X[j] = uv.getX(i) * N; Y[j] = uv.getY(i) * N; });
    const den = (Y[1] - Y[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Y[0] - Y[2]);
    if (Math.abs(den) < 1e-12) continue;
    const xa = Math.max(0, Math.floor(Math.min(...X))), xb = Math.min(N - 1, Math.ceil(Math.max(...X)));
    const ya = Math.max(0, Math.floor(Math.min(...Y))), yb = Math.min(N - 1, Math.ceil(Math.max(...Y)));
    for (let py = ya; py <= yb; py++) for (let px = xa; px <= xb; px++) {
      if (got[py * N + px]) continue;
      const cx = px + 0.5, cy = py + 0.5;
      let w0 = ((Y[1] - Y[2]) * (cx - X[2]) + (X[2] - X[1]) * (cy - Y[2])) / den;
      let w1 = ((Y[2] - Y[0]) * (cx - X[2]) + (X[0] - X[2]) * (cy - Y[2])) / den;
      let w2 = 1 - w0 - w1;
      if (w0 < -0.01 || w1 < -0.01 || w2 < -0.01) continue;
      w0 = Math.max(w0, 0); w1 = Math.max(w1, 0); w2 = Math.max(w2, 0);
      const s = w0 + w1 + w2, w = [w0 / s, w1 / s, w2 / s];
      p.set(0, 0, 0); n.set(0, 0, 0);
      const u = [0, 0];
      vs.forEach((i, j) => {
        p.x += pos.getX(i) * w[j]; p.y += pos.getY(i) * w[j]; p.z += pos.getZ(i) * w[j];
        n.x += nor.getX(i) * w[j]; n.y += nor.getY(i) * w[j]; n.z += nor.getZ(i) * w[j];
        u[0] += uv0[i * 2] * w[j]; u[1] += uv0[i * 2 + 1] * w[j];
      });
      n.normalize();
      let c = region.paint(p, n, u, isl);
      if (region.lit) { const l = light(p, n); c = [c[0] * l, c[1] * l, c[2] * l]; }
      put(px, py, c);
    }
  }
}

/** Luz pintada (suave: o jogo ainda aplica Lambert por cima): topo mais claro e oclusão de esfera de cada cápsula do corpo
 *  `caps` = [[a, b, r]] (c.cap; axilas, entre as pernas, sob o queixo, forros), mais a sombra da aba do chapéu `brim` = { y, r }.
 *  Um ponto dentro ou na pele da cápsula (distância ≤ 1,05·r) é dela mesma e não conta. Plano §5. */
export function bakedLight(caps, brim = null) {
  const q = V(0, 0), d = V(0, 0), seg = new THREE.Line3();
  return (p, n) => {
    let ao = 1;
    for (const [a, b, r] of caps) {
      seg.set(a, b).closestPointToPoint(p, true, q);
      const L = d.subVectors(q, p).length();
      if (L > r * 1.05) ao *= 1 - Math.max(0, n.dot(d) / L) * (r / L) ** 2;
    }
    if (brim && p.y < brim.y && Math.hypot(p.x, p.z) < brim.r) ao *= 0.7 + 0.3 * THREE.MathUtils.smoothstep(brim.y - p.y, 0.02, 0.2);
    return (0.8 + 0.14 * n.y + 0.06 * Math.min(p.y / 1.8, 1)) * (0.45 + 0.55 * ao);
  };
}

/** Espalha a cor das bordas para as margens (cada passada cresce 1 px), para o filtro e os mipmaps não puxarem preto. */
function dilate(img, got, N, passes) {
  for (let pass = 0; pass < passes; pass++) {
    const add = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (got[y * N + x]) continue;
      let r = 0, g = 0, b = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= N || yy >= N || !got[yy * N + xx]) continue;
        const o = (yy * N + xx) * 4;
        r += img[o]; g += img[o + 1]; b += img[o + 2]; c++;
      }
      if (c) add.push(x, y, r / c, g / c, b / c);
    }
    for (let i = 0; i < add.length; i += 5) {
      const o = (add[i + 1] * N + add[i]) * 4;
      img[o] = add[i + 2]; img[o + 1] = add[i + 3]; img[o + 2] = add[i + 4];
      got[add[i + 1] * N + add[i]] = 1;
    }
  }
}
