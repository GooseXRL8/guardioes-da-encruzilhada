// Helpers do gerador antigo (F0) portados para o atlas: cada M() vira uma região de cor chapada.
// shortcut: só serve até a F3; os modelos finais usam shapes.mjs/body.mjs e este arquivo é apagado.
import { THREE, V, UP, FWD, PI } from './three.mjs';
import { R, flat } from './atlas.mjs';
import { armDir } from './rig.mjs';
import { lined } from './shapes.mjs';

export { THREE, V, PI, armDir };
export const DS = { side: THREE.DoubleSide };
export const M = (name, color, o = {}) => Object.assign(R(name, flat(color)), { ds: o.side === THREE.DoubleSide });
/** Onde o gerador antigo usava DoubleSide numa superfície aberta, acrescenta o forro (o atlas é FrontSide). */
export const withLining = (c) => ({ ...c, part(geo, w, r) { c.part(geo, w, r); if (r.ds && geo.parameters?.openEnded) c.part(lined(geo), w, r); } });

// ---- Geometria ----
export const at = (geo, p, sx = 1, sy = 1, sz = 1) => geo.scale(sx, sy, sz).translate(p.x, p.y, p.z);
export function between(geo, a, b) { // alinha o eixo Y da geometria de a até b
  geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()));
  return geo.translate(...a.clone().add(b).multiplyScalar(0.5).toArray());
}
export const capsule = (a, b, r) => between(evenV(new THREE.CapsuleGeometry(r, a.distanceTo(b), 4, 10)), a, b);
// O uv.y da LatheGeometry anda um passo por ponto do perfil: o trecho reto ganharia 1/17 da ilha e as pontas o resto.
// Aqui v vira comprimento de arco ao longo do perfil (vértice = j + i·P), para a ilha do atlas ter o tamanho certo.
function evenV(g) {
  const pos = g.attributes.position, uv = g.attributes.uv;
  let P = 1;
  while (P < uv.count && uv.getX(P) === 0) P++;
  const s = [0];
  for (let j = 1; j < P; j++) s.push(s[j - 1] + Math.hypot(pos.getX(j) - pos.getX(j - 1), pos.getY(j) - pos.getY(j - 1), pos.getZ(j) - pos.getZ(j - 1)));
  for (let k = 0; k < uv.count; k++) uv.setY(k, s[k % P] / s[P - 1]);
  return g;
}
export const rod = (a, b, r, seg = 8) => between(new THREE.CylinderGeometry(r, r, a.distanceTo(b), seg), a, b);
export const vcyl = (y0, y1, rTop, rBot, z = 0.7, seg = 16) => at(new THREE.CylinderGeometry(rTop, rBot, y1 - y0, seg), V(0, (y0 + y1) / 2), 1, 1, z);
export const ball = (r, p, sx = 1, sy = 1, sz = 1, seg = 10) => at(new THREE.SphereGeometry(r, seg, Math.max(6, seg - 2)), p, sx, sy, sz);
export const box = (w, h, d, p) => at(new THREE.BoxGeometry(w, h, d), p);
export function ring(p, axis, r, tube, seg = 20) { // anel com eixo em `axis`
  return new THREE.TorusGeometry(r, tube, 6, seg).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(FWD, axis.clone().normalize())).translate(p.x, p.y, p.z);
}
export const coin = (p, yaw, r = 0.012) => new THREE.CylinderGeometry(r, r, 0.003, 10).rotateX(PI / 2).rotateY(yaw).translate(p.x, p.y, p.z);

// ---- Peças comuns ----
export const HEAD = V(0, 1.6);
export function head(c, { skin, dark, white, nose = skin, eyes = true }) {
  c.part(ball(0.105, HEAD, 0.9, 1.1, 0.95, 18), 'Head', skin);
  c.part(box(0.022, 0.035, 0.03, V(0, 1.6, 0.1)), 'Head', nose);
  for (const s of [1, -1]) {
    if (eyes) {
      c.part(ball(0.014, V(s * 0.035, 1.618, 0.088), 1, 1, 1, 8), 'Head', white);
      c.part(ball(0.007, V(s * 0.035, 1.618, 0.101), 1, 1, 1, 6), 'Head', dark);
    }
    c.part(box(0.04, 0.01, 0.01, V(s * 0.037, 1.643, 0.094)), 'Head', dark);
  }
}
export function torso(c, { pelvis, abdomen, chest, neck, wide = 0.21, waist = 0.15, female = false }) {
  if (pelvis) c.part(vcyl(0.86, 1.0, waist, waist + 0.01, 0.72), 'Hips', pelvis);
  c.part(vcyl(1.0, 1.21, waist, waist - 0.005, 0.7), 'Spine', abdomen);
  c.part(vcyl(1.2, 1.45, wide, waist, 0.65), 'Chest', chest);
  c.part(vcyl(1.43, 1.53, female ? 0.042 : 0.05, female ? 0.046 : 0.055, 1, 10), 'Neck', neck);
}
export function arms(c, { upper, lower, hand, r = 0.055, r2 = 0.045, shoulderBall = upper, ballR = 0.075, handR = 0.045 }) {
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    const arm = c.J(`${side}Arm`), fore = c.J(`${side}ForeArm`), h = c.J(`${side}Hand`);
    if (shoulderBall) c.part(ball(ballR, arm, 1, 1, 1, 12), `${side}Arm`, shoulderBall);
    c.part(capsule(arm, fore, r), `${side}Arm`, upper);
    c.part(capsule(fore, h, r2), `${side}ForeArm`, lower);
    c.part(ball(handR, c.hand(s), 1, 1.15, 0.8), `${side}Hand`, hand);
  }
}
export function legs(c, { pants, shoe, r = 0.07, r2 = 0.055, boot = null, toe = null, foot = [0.1, 0.07, 0.22] }) {
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    const up = c.J(`${side}UpLeg`), knee = c.J(`${side}Leg`), ft = c.J(`${side}Foot`);
    c.part(capsule(up, knee, r), `${side}UpLeg`, pants);
    c.part(capsule(knee, ft.add(V(0, 0.15)), r2), `${side}Leg`, pants);
    if (boot) c.part(at(new THREE.CylinderGeometry(0.062, 0.058, 0.24, 12), V(s * 0.1, 0.18)), `${side}Leg`, boot);
    c.part(box(foot[0], foot[1], foot[2], V(s * 0.1, foot[1] / 2, 0.05)), `${side}Foot`, shoe);
    if (toe) c.part(box(foot[0] + 0.004, foot[1] + 0.004, 0.06, V(s * 0.1, foot[1] / 2, 0.05 + foot[2] / 2 - 0.028)), `${side}Foot`, toe);
  }
}
// saia rodada: grid[linha][coluna] = material (linhas de cima para baixo, colunas ao redor)
export function skirt(c, grid, { y0 = 1.03, y1 = 0.04, r0 = 0.16, r1 = 0.42, z = 0.85 } = {}) {
  const rows = grid.length;
  grid.forEach((row, i) => {
    const ya = y0 + (y1 - y0) * i / rows, yb = y0 + (y1 - y0) * (i + 1) / rows;
    const ra = r0 + (r1 - r0) * i / rows, rb = r0 + (r1 - r0) * (i + 1) / rows;
    row.forEach((mat, j) => {
      const g = new THREE.CylinderGeometry(ra, rb, ya - yb, Math.max(3, Math.ceil(28 / row.length)), 1, true, j * 2 * PI / row.length, 2 * PI / row.length);
      c.part(at(g, V(0, (ya + yb) / 2), 1, 1, z), 'Hips', mat);
    });
  });
}
export function cape(c, outer, inner, { top = 1.45, bottom = 0.3, r0 = 0.245, r1 = 0.45, trim = null } = {}) {
  const shell = (a, b, h = top - bottom, y = (top + bottom) / 2) =>
    at(new THREE.CylinderGeometry(a, b, h, 22, 1, true, PI / 2 - 0.3, PI + 0.6), V(0, y, -0.01), 1, 1, 0.78);
  c.part(shell(r0, r1), 'Chest', outer);
  c.part(shell(r0 - 0.01, r1 - 0.01), 'Chest', inner);
  if (trim) c.part(shell(r1 + 0.003, r1 + 0.006, 0.05, bottom + 0.025), 'Chest', trim);
}
export function collar(c, mat, h = 0.16) {
  c.part(at(new THREE.CylinderGeometry(0.16, 0.22, h, 18, 1, true, PI / 2 - 0.6, PI + 1.2), V(0, 1.42 + h / 2, -0.01), 1, 1, 0.8), 'Chest', mat);
}
export function brimHat(c, { mat, band, brim = 0.21, crownR = 0.1, crownH = 0.11, y = 1.675 }) {
  c.part(at(new THREE.CylinderGeometry(brim, brim, 0.012, 28), V(0, y)), 'Head', mat);
  c.part(at(new THREE.CylinderGeometry(crownR * 0.95, crownR * 1.05, crownH, 20), V(0, y + crownH / 2)), 'Head', mat);
  c.part(at(new THREE.CylinderGeometry(crownR * 1.07, crownR * 1.07, 0.022, 20), V(0, y + 0.018)), 'Head', band);
}
export function hair(c, mat, { long = 0, bun = false } = {}) {
  c.part(at(new THREE.SphereGeometry(0.112, 16, 8, 0, 2 * PI, 0, PI * 0.42), V(0, 1.603), 0.92, 1.12, 0.98), 'Head', mat); // topo
  c.part(at(new THREE.SphereGeometry(0.111, 16, 10, PI, PI), V(0, 1.6, -0.004), 0.92, 1.1, 0.98), 'Head', mat); // nuca
  if (long) c.part(at(new THREE.CylinderGeometry(0.095, 0.125, 1.6 - long, 14, 1, true, PI / 2, PI), V(0, (1.6 + long) / 2, -0.005), 1, 1, 0.7), 'Head', mat);
  if (bun) c.part(ball(0.05, V(0, 1.66, -0.1)), 'Head', mat);
}
export function rose(c, p, bone, red, leaf) {
  c.part(ball(0.026, p, 1, 1, 0.8), bone, red);
  for (let i = 0; i < 5; i++) c.part(ball(0.017, p.clone().add(V(Math.cos(i * 1.26) * 0.024, Math.sin(i * 1.26) * 0.024, -0.005)), 1, 1, 0.6, 8), bone, red);
  c.part(box(0.05, 0.012, 0.025, p.clone().add(V(0.03, -0.03, -0.01))), bone, leaf);
}
export const staff = (c, mat, y0, y1, r = 0.015) => { const h = c.hand(-1); c.part(rod(V(h.x, y0, h.z), V(h.x, y1, h.z), r), 'RightHand', mat); return h; };
export const earrings = (c, mat, r = 0.016) => [1, -1].forEach(s => c.part(ring(V(s * 0.092, 1.555), V(1, 0, 0), r, 0.004, 14), 'Head', mat));
export const bracelets = (c, mat, r = 0.05) => [['Left', 1], ['Right', -1]].forEach(([side, s]) =>
  c.part(ring(c.J(`${side}Hand`).addScaledVector(armDir(s), -0.04), armDir(s), r, 0.009), `${side}ForeArm`, mat));

export const SKIN = { escura: 0x5a3825, morena: 0x7a4e32, media: 0x8d5f3f };
