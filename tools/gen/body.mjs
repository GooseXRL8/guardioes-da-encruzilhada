// Corpo inteiro contínuo (plano §5, trilha A): cabeça esculpida, orelhas, pescoço, tronco, braços, mãos, pernas e sapatos,
// com pesos misturados nas juntas (ombro, cotovelo, punho, quadril, joelho, tornozelo, pescoço), cápsulas da luz pintada,
// rosto pintado e pálpebras no osso Blink. ≈5k triângulos com res 1; res 0.5 ≈ metade da resolução (obsessor).
//
// Regiões: skin/top/arm/leg/shoe aceitam R(...) pronta (a pintura dela decide tudo, inclusive mangas e decote) ou 0xRRGGBB
// (cor chapada com as divisões padrão: decote e cós no tronco, cano da bota na perna). Mangas, botas e sapatos bicolores são
// divisões na pintura (por p.y, p.z ou uv0·isl.Lv, que no braço é a distância desde o peito), sem geometria extra.
//
// Pele em hex: skin(base, p) de paint.mjs (variação suave, maçãs, nariz e orelhas corados).
//
// Rosto (paint.mjs, trilha D): face = opções de face() { eye, brow, lip, beard, beardTone, caveira, olheiras } (female vem do
//   corpo; atalhos iris = eye.iris e lips = lip.color), ou face.paint(col, x, y, p, n) → cor, que substitui o rosto inteiro.
//   A pintura recebe TODOS os texels da cabeça (col = pele já pintada; x, y em m relativos a HEAD; p, n de repouso) e escolhe
//   a frente sozinha (face() já faz: n.z > 0,25 e p.z > 0,04): assim a barba cheia e a por fazer chegam às costeletas e ao
//   queixo por baixo. Um face.paint próprio também tem de filtrar por n, ou pinta a nuca.
//
// Pálpebras: dois remendos da cabeça sobre os olhos, 1,5 mm para fora, 100% no osso Blink (filho de Head, ~2 cm dentro da
// cabeça entre os olhos). No repouso aparecem FECHADAS (escala 1); o jogo deixa Blink em escala 0 (olho aberto) e põe 1 por
// 0,12 s para piscar. blink: false = sem Blink e sem pálpebras (Rosa, obsessor). hands: false = sem mãos (garras próprias).
// ears: false = sem orelhas (o crânio do obsessor).
import { THREE, V } from './three.mjs';
import { R, flat } from './atlas.mjs';
import { armDir } from './rig.mjs';
import { surface, weightedTube, latheTorso, sculptHead, headUV, hand, shoe, ellipsoid, lined, g1, MALE, FEMALE, PECS, BUST, HEAD, F } from './shapes.mjs';
import { face as paintFace, skin as skinTone, INK, mix } from './paint.mjs';

const { smoothstep: sm, lerp } = THREE.MathUtils;

/** Monta o corpo no rig `c`. Devolve { head: f da cabeça (scalp, chapéus), skin, face (regiões), handle (cabo da mão direita) }. */
export function body(c, o = {}) {
  const { female = false, width = 1, grip = 0, heel = 0, blink = true, hands = true, ears = true, res = 1, face = {}, head = {} } = o;
  const n = (x, min = 3) => Math.max(min, Math.round(x * res));
  const paintOf = (x, fallback) => x?.paint ?? (x == null ? fallback : flat(x));
  const skin = o.skin ?? 0x8d5f3f, skinP = skin?.paint ?? ((p) => skinTone(skin, p)), topP = paintOf(o.top, skinP), legP = paintOf(o.leg, skinP);
  const sh = o.shoe?.kind ? o.shoe : { r: o.shoe }, kind = sh.kind ?? (heel > 0 ? 'heel' : 'shoe'), shoeP = paintOf(sh.r, flat(0x2b1d16));
  const reg = (x, name, paint) => (x?.paint ? x : R(name, paint));
  const skinR = reg(skin, 'Pele', skinP);
  const neckline = (p) => (female ? 1.42 - 0.05 * sm(p.z, 0, 0.09) : 1.45 - 0.025 * sm(p.z, 0, 0.09));
  const torsoR = reg(o.top, 'Tronco', (p, nn, uv, isl) => (p.y > neckline(p) ? skinP : o.leg != null && p.y < 0.98 ? legP : topP)(p, nn, uv, isl));
  const armR = reg(o.arm, 'Braco', paintOf(o.arm, skinP));
  const legR = reg(o.leg, 'Perna', (p, nn, uv, isl) => (kind === 'boot' && p.y < 0.36 ? shoeP : legP)(p, nn, uv, isl));
  const shoeR = reg(sh.r, 'Sapato', shoeP);

  // Cabeça (densidade 2: ~650 texels/m no rosto) e orelhas
  const H = sculptHead({ cols: n(32, 8), rows: n(22, 6), ...(female ? { jaw: 0.6, nose: 0.75, lips: 1.3 } : {}), ...head });
  const { paint, iris, lips, ...fo } = face;
  const facePaint = paint ?? paintFace({ female, ...fo, eye: { ...(iris != null && { iris }), ...fo.eye }, lip: { ...(lips != null && { color: lips }), ...fo.lip } });
  const faceR = R('Rosto', (p, nn, uv, isl) => facePaint(skinP(p, nn, uv, isl), p.x - HEAD.x, p.y - HEAD.y, p, nn), { density: head.density ?? 2 });
  c.part(H.geo, 'Head', faceR);
  if (ears) for (const s of [1, -1]) c.part(ellipsoid(V(s * 0.092, 1.595, -0.005), [0.012, 0.03, 0.02], n(8, 4), n(6, 4)), 'Head', skinR);
  c.cap(HEAD, HEAD, 0.095);

  // Pescoço Chest → Neck → Head e tronco da virilha ao pescoço
  const rn = (female ? 0.044 : 0.054) * width;
  c.part(weightedTube([['Chest', V(0, 1.4, -0.01), rn * 1.15], ['Neck', c.J('Neck'), rn, 0.04], ['Head', c.J('Head'), rn * 0.88, 0.04], [null, V(0, 1.6), rn * 0.8]],
    { sides: n(10), rings: n(6), close: [0.02, 0.03] }), null, skinR);
  c.part(latheTorso(o.prof ?? (female ? FEMALE : MALE), { sides: n(24, 8), rows: n(16, 6), bump: o.bump ?? (female ? BUST : PECS), width }), null, torsoR);
  c.cap(V(0, 0.95), V(0, 1.36), 0.135 * width);

  let handle = null;
  for (const [side, s] of [['Left', 1], ['Right', -1]]) {
    // Braço: começa dentro do peito (clavícula); mistura em ombro, cotovelo e punho; bíceps na frente, antebraço cheio
    const k = width * (female ? 0.85 : 1), ra = 0.052 * k, rf = 0.043 * k, rw = 0.03 * k, bulge = female ? 0.5 : 1;
    const A0 = V(s * 0.1, 1.39), A = c.J(`${side}Arm`), E = c.J(`${side}ForeArm`), W = c.J(`${side}Hand`);
    const dA = A0.distanceTo(A), dE = dA + A.distanceTo(E), La = dE + E.distanceTo(W) + 0.02;
    const arm = [[`${side}Shoulder`, A0, ra * 0.85], [`${side}Arm`, A, ra, 0.08], [`${side}ForeArm`, E, rf, 0.05], [`${side}Hand`, W, rw, 0.03], [null, W.clone().addScaledVector(armDir(s), 0.02), rw * 0.95]];
    const armShape = (v, a) => { const x = v * La; return 1 + bulge * (0.1 * g1(x - dA, 0.035) + 0.12 * g1(x - dA - 0.12, 0.05) * Math.max(0, Math.cos(a)) + 0.1 * g1(x - dE - 0.07, 0.05)); };
    c.part(weightedTube(arm, { sides: n(12), rings: n(18), shape: armShape, close: [0.04, 0] }), null, armR);
    if (hands) {
      const hs = hand(s, { at: W, grip: s < 0 ? grip : 0, size: female ? 0.9 : 1, res });
      for (const g of hs) c.part(g, `${side}Hand`, skinR);
      if (s < 0) handle = hs.handle;
    }
    c.cap(A, E, ra); c.cap(E, W, rf);

    // Perna: começa dentro da bacia; mistura em quadril, joelho e tornozelo; coxa cheia, patela na frente, panturrilha atrás
    const kl = width * (female ? 0.96 : 1), rt = 0.085 * kl, rk = 0.052 * kl, rA = 0.037 * kl;
    const L0 = V(s * 0.075, 1.0), U = c.J(`${side}UpLeg`), K = c.J(`${side}Leg`), Ft = c.J(`${side}Foot`);
    const dU = L0.distanceTo(U), dK = dU + U.distanceTo(K), dF = dK + K.distanceTo(Ft), Ll = dF + 0.03;
    const leg = [['Hips', L0, rt * 0.85], [`${side}UpLeg`, U, rt, 0.07], [`${side}Leg`, K, rk, 0.06], [`${side}Foot`, Ft, rA, 0.04], [null, Ft.clone().add(V(0, -0.03)), rA * 0.9]];
    const legShape = (v, a) => {
      const x = v * Ll, ca = Math.cos(a);
      return (1 + 0.12 * g1(x - dU - 0.13, 0.1) + 0.12 * g1(x - dK, 0.03) * Math.max(0, ca) ** 2 + 0.2 * g1(x - dK - 0.13, 0.06) * Math.max(0, -ca))
        * (kind === 'boot' ? 1 + 0.1 * sm(x, dF - 0.3, dF - 0.26) : 1); // cano da bota
    };
    c.part(weightedTube(leg, { sides: n(12), rings: n(20), shape: legShape, close: [0.05, 0.02] }), null, legR);
    for (const g of shoe(s, { at: Ft, kind, heel, size: female ? 0.92 : 1, res })) c.part(g, `${side}Foot`, shoeR);
    if (kind === 'boot') { // dobra do cano: tubo curto forrado em volta da perna
      const cuff = weightedTube([[`${side}Leg`, V(s * 0.1, 0.41), rk * 1.35], [null, V(s * 0.1, 0.35), rk * 1.3]], { sides: n(12), rings: 2, blend: 0 });
      c.part(cuff, `${side}Leg`, shoeR); c.part(lined(cuff), `${side}Leg`, shoeR);
    }
    c.cap(U, K, rt * 0.9); c.cap(K, Ft, rk);
  }

  if (blink) {
    c.bone('Blink', 'Head', HEAD.clone().add(V(0, F.eye.y, F.eye.z - 0.02)));
    const lidR = R('Palpebras', (p, nn, uv, isl) => mix(mix(skinP(p, nn, uv, isl), INK, 0.08), INK, 0.9 * sm(uv[1], 0.72, 0.95)), { density: 2 });
    for (const s of [1, -1]) c.part(lid(H.f, s), 'Blink', lidR);
  }
  return { head: H.f, skin: skinR, face: faceR, handle };
}

// Pálpebra: remendo da cabeça `f` sobre o olho do lado s (cobre a amêndoa pintada), 1,5 mm para fora; v desce até o cílio.
function lid(f, s) {
  const [u, v] = headUV(f, HEAD.clone().add(V(s * F.eye.x, F.eye.y, F.eye.z))), e = 1e-3;
  const du = (0.0165 * 2 * e) / f(u + e, v).distanceTo(f(u - e, v)), dv = (2 * e) / f(u, v + e).distanceTo(f(u, v - e));
  return surface(6, 3, (a, b) => {
    const p = f(u + (a - 0.5) * 2 * du, v + lerp(-0.0105, 0.0085, b) * dv);
    return p.addScaledVector(p.clone().sub(HEAD).normalize(), 0.0015);
  }, null, { out: V(s * 0.3, 0, 1) });
}
