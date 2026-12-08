// Obsessor (plano §7): sombra magra e alongada que flutua curvada. Criatura abstrata, sem nenhum símbolo religioso.
// body() em meia resolução, sem pálpebras, mãos nem orelhas; crânio comprido de órbitas fundas; olhos de brasa com halo
// pintado; veias violeta fracas; mãos longas de três garras; 8 trapos forrados e pontudos presos ao quadril (Rag 8×1: 8 molas
// sem colisão, que no jogo flutuam, gravidade negativa); fiapos rígidos na cabeça e nos ombros. O atlas também é o
// emissiveMap (glow 2,5): o corpo é quase preto (0x0a0810..0x1a1426) e as pontas esmaecem para a cor da neblina 0x0e1526.
// Sem alpha: as pontas são geometria serrilhada + degradê pintado. Clipes: trilha B (anim.mjs).
import assert from 'node:assert';
import { THREE, V } from '../gen/three.mjs';
import { R, hex } from '../gen/atlas.mjs';
import { armDir } from '../gen/rig.mjs';
import { body } from '../gen/body.mjs';
import { weightedTube, ellipsoid, strip, g1, HEAD } from '../gen/shapes.mjs';
import { mix, sm, noise, fbm, hash, veins, VEIN, emberEye, FACE } from '../gen/paint.mjs';

const DARK = hex(0x0a0810), SHADOW = hex(0x1a1426), FOG = hex(0x0e1526), ORBIT = hex(0x050308), CLAW = hex(0x3a3046);
const W = 0.72; // braços, pernas e pescoço finos (body() multiplica os raios por width)
// Tronco magro: costelas largas e cintura fina ([y, meia-largura, meia-profundidade] em m, como MALE de shapes.mjs).
const GAUNT = [[0.85, 0, 0], [0.88, 0.075, 0.06], [0.94, 0.112, 0.078], [1.06, 0.082, 0.062], [1.2, 0.118, 0.078], [1.33, 0.148, 0.084], [1.41, 0.148, 0.074], [1.46, 0.088, 0.054], [1.5, 0.038, 0.038], [1.51, 0, 0]];
const gq = (q, c, s) => Math.exp((-0.5 * q.distanceToSquared(c)) / (s * s));
// Crânio comprido para cima e para trás, testa ossuda e faces chupadas (q relativo a HEAD; sculptHead soma no raio).
const skull = (q) => 0.055 * gq(q, V(0, 0.07, -0.08), 0.06) + 0.006 * gq(q, V(0, 0.045, 0.085), 0.03)
  - 0.012 * (gq(q, V(0.045, -0.035, 0.065), 0.018) + gq(q, V(-0.045, -0.035, 0.065), 0.018));

// ---------- Pintura ----------

/** Pele de sombra: quase preta, com manchas lentas e veias violeta fracas (no jogo brilham ×2,5). */
const shade = (p) => mix(mix(DARK, SHADOW, fbm(p, 9)), VEIN, 0.4 * veins(p));

/** Rosto: órbitas escuras e olhos de brasa com halo. body() pinta a cabeça toda com isto: filtra a frente. */
function facePaint(col, x, y, p, n) {
  if (!(n.z > 0.2 && p.z > 0.03)) return col;
  const dx = Math.abs(x) - FACE.eye.x, dy = y - FACE.eye.y;
  return emberEye(mix(col, ORBIT, 0.85 * g1(Math.hypot(dx / 1.3, dy), 0.012)), dx, dy);
}

/** Fumaça (swatch, só por uv: u atravessa, v desce da raiz à ponta): fiapos na vertical e a ponta virando neblina. */
const smoke = (base) => (p, n, uv) => {
  const c = mix(base, SHADOW, 0.6 * noise(uv[0] * 5, uv[1] * 1.5, 3)), k = 0.7 + 0.6 * noise(uv[0] * 13, uv[1] * 2, 9);
  return mix([c[0] * k, c[1] * k, c[2] * k], FOG, sm(uv[1], 0.3, 1));
};

// ---------- Peças ----------

/** Mão longa de três garras (tudo no osso da mão): palma estreita no sentido do braço e garras curvas para a palma.
 *  Mesmo referencial de hand() em shapes.mjs: montada apontando −Y (palma para −s·X) e girada para armDir(s). */
function claws(c, side, s, skin, claw) {
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, -1, 0), armDir(s)), at = c.J(`${side}Hand`);
  const put = (g) => g.applyQuaternion(q).translate(at.x, at.y, at.z);
  c.part(put(ellipsoid(V(0, -0.045, 0), [0.011, 0.05, 0.024], 5, 4)), `${side}Hand`, skin);
  for (const [z, len, bend] of [[0.014, 0.12, 0.7], [0, 0.135, 0.6], [-0.014, 0.11, 0.75]]) {
    const Rc = len / bend, pts = [0, 0.4, 0.75, 1].map((t) => V(-s * Rc * (1 - Math.cos(t * bend)), -0.082 - Rc * Math.sin(t * bend), z));
    const tube = weightedTube(pts.map((p, i) => [i < 3 ? 'Garra' : null, p, [0.0075, 0.006, 0.004, 0.0015][i]]), { sides: 3, rings: 4, blend: 0, close: [0, 0.008] });
    c.part(put(tube), `${side}Hand`, claw);
  }
}

/** Fiapo rígido: tubo fino e achatado que sai de `p0` em `d0`, curva para `d1` e afina até a ponta. */
function wisp(c, bone, region, p0, d0, d1, len, r) {
  const chain = [[bone, p0, r]];
  for (let k = 1, p = p0; k <= 3; k++) {
    p = p.clone().addScaledVector(d0.clone().lerp(d1, k / 3).normalize(), len / 3);
    chain.push([k < 3 ? bone : null, p, r * (1 - 0.27 * k)]);
  }
  c.part(weightedTube(chain, { sides: 4, rings: 4, blend: 0, flat: 0.45, close: [0, 2 * r] }), bone, region);
}

export default {
  kind: 'obsessor', rig: { shoulder: 0.18 }, atlas: 256, glow: 2.5, runSpeed: 3.4,
  clips: (A) => A.obsessorClips(),
  model(c) {
    const skin = R('Sombra', shade);
    const { head } = body(c, {
      res: 0.5, width: W, prof: GAUNT.map(([y, w, d]) => [y, w / W, d / W]), bump: () => 0, skin, shoe: skin,
      blink: false, hands: false, ears: false, face: { paint: facePaint },
      head: { cols: 20, rows: 14, r: 0.1, s: [0.78, 1.2, 1.0], jaw: 1.6, nose: 0.25, lips: 0, socket: 2.4, extra: skull, density: 2 }, // cabeça com mais vértices que o resto: silhueta e órbitas
    });
    const claw = R('Garra', (p, n, uv) => mix(SHADOW, CLAW, sm(uv[1], 0.2, 1)), { swatch: 8 });
    for (const [side, s] of [['Left', 1], ['Right', -1]]) claws(c, side, s, skin, claw);

    // 8 trapos em volta da cintura, em duas camadas (os pares por fora, sem brigar no mesmo raio), abrindo mais dos lados
    // para passar por fora da raiz das coxas; comprimentos desiguais e ponta puxada (esfarrapados).
    const rag = R('Trapo', smoke(DARK), { swatch: 32 }), ragIn = R('TrapoForro', smoke(hex(0x07060b)), { swatch: 16 });
    const torso = new THREE.CatmullRomCurve3(GAUNT.map(([y, w, d]) => V(w, y, d))).getPoints(200).find((q) => q.y >= 1.02);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 2 * Math.PI + 0.25 * (hash(i, 1) - 0.5), layer = i % 2, sa = Math.sin(a), ca = Math.cos(a);
      const out = V(sa, 0, ca), flare = 0.16 + 0.24 * Math.abs(sa), rx = 0.112 + 0.012 * layer, rz = 0.082 + 0.012 * layer;
      // Auto-conferência: a raiz fica ≥ 4 mm por fora do tronco (anel superelíptico de latheTorso, n = 2,6) nessa direção
      const k = (Math.abs(ca) ** 2.6 + Math.abs(sa) ** 2.6) ** (-1 / 2.6);
      assert.ok(rx - k * torso.x > 0.004 && rz - k * torso.z > 0.004, `obsessor: trapo ${i} nasce dentro do tronco`);
      strip(c, 'Rag', 'Hips', rag, ragIn, {
        top: V(sa * rx, 1.03 - 0.01 * layer, ca * rz), down: out.clone().multiplyScalar(flare).add(V(0, -1, 0)),
        side: V(ca, 0, -sa), out, length: 0.42 + 0.2 * hash(i, 2), width: 0.16, taper: 0.3 + 0.3 * hash(i, 4), point: 0.05 + 0.07 * hash(i, 3), segs: 1, cols: 2, rows: 5,
      });
    }

    // Fiapos rígidos: cinco no alto de trás do crânio, puxados para trás; dois em cada ombro, subindo para trás e para fora
    const fio = R('Fiapo', smoke(SHADOW), { swatch: 16 });
    [[-0.05, 0.13], [-0.025, 0.17], [0, 0.2], [0.025, 0.16], [0.05, 0.12]].forEach(([x, len], k) => {
      const p = head((1 + x * 0.8) % 1, 0.24 + 1.2 * Math.abs(x)), p0 = p.addScaledVector(p.clone().sub(HEAD).normalize(), -0.006); // u = 0: nuca
      wisp(c, 'Head', fio, p0, V(x * 8, 0.6, -1), V(x * 10, -0.15, -1), len, 0.011 - 0.002 * (k % 2)); // fumaça escorrendo para trás, não chifre
    });
    for (const s of [1, -1]) for (const [x, len] of [[0.075, 0.15], [0.115, 0.12]])
      wisp(c, 'Chest', fio, V(s * x, 1.455, -0.035), V(s * 0.35, 1, -0.45), V(s * 0.55, 0.35, -1), len, 0.012);
  },
};
