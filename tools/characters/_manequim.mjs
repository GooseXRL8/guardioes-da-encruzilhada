// _manequim: boneco de teste da biblioteca (shapes.mjs + body.mjs): corpo feminino, saia, cabelo, capa, corrente e pálpebras.
// npm run models -- _manequim → tools/out/_manequim.glb e tools/out/atlas-_manequim.png (galeria: ?glb=/tools/out/_manequim.glb).
import { THREE, V, PI } from '../gen/three.mjs';
import { R, hex, flat } from '../gen/atlas.mjs';
import { body } from '../gen/body.mjs';
import { scalp, drape, skirt, cape, clothBones } from '../gen/shapes.mjs';

// shortcut: o plano pede saia 8×2 e corrente 1×5, mas com cabelo 3×2, capa 3×3 e Blink isso dá 71 ossos e o checkGlb trava
// em 64; aqui saia 6×2 e corrente 1×4 (64 ossos, 31 molas). Voltar a 8 e 5 se o limite de ossos do kind 'test' subir.
const SKIRT = 6, CHAIN = 4, LINK = 0.042;

// Ferro falso (sem luz pintada): faixa de brilho através do elo, pintada só por uv (swatch).
const iron = (p, n, uv) => { const t = THREE.MathUtils.smoothstep(Math.abs(Math.sin(uv[1] * 1.5 * PI + 0.6)), 0.2, 1), a = hex(0x2a2a2e), b = hex(0xa8acb4); return a.map((x, i) => x + (b[i] - x) * t); };

export default {
  kind: 'test', rig: { shoulder: 0.185 }, atlas: 512, runSpeed: 6, height: 1.722,
  model(c) {
    const leg = R('Perna', flat(0x8d5f3f), { density: 0.6 }); // pernas quase todas sob a saia: menos texels
    const { head, handle } = body(c, { female: true, skin: 0x8d5f3f, top: 0x5b2a86, leg, shoe: 0x2a0508, heel: 0.05, grip: 0.012, face: { lips: 0x9e1a2a, iris: 0x3a2414 } });
    const hair = R('Cabelo', flat(0x1c1418)), hairIn = R('CabeloForro', flat(0x120c12), { density: 0.5 });
    c.part(scalp(head), 'Head', hair);
    drape(c, hair, hairIn, { bottom: 1.5, r1: 0.15, pow: 1 }); // chanel: as pontas acabam acima da gola da capa (nenhum herói tem cabelo longo e capa)
    skirt(c, R('Saia', flat(0x9e0f1a)), R('SaiaForro', flat(0x3a0a14), { density: 0.5 }), { chains: SKIRT, ruffle: 0.04 });
    cape(c, R('Capa', flat(0x1c1a2a)), R('CapaForro', flat(0x8b0f14), { density: 0.5 }), { top: 1.45, bottom: 0.7, r0: 0.24, r1: 0.42 });
    // Corrente na mão direita: 2 elos rígidos por osso, pendurada do cabo do punho fechado
    const ferro = R('Ferro', iron, { swatch: 32, lit: false });
    const [chain] = clothBones(c, 'Chain', 'RightHand', { us: [0], segs: CHAIN, place: (u, v) => handle.clone().add(V(0, -v * 2 * LINK * CHAIN)) });
    for (let i = 0; i < 2 * CHAIN; i++) {
      const link = new THREE.TorusGeometry(0.02, 0.006, 3, 6).scale(1, 1.5, 1);
      if (i % 2) link.rotateY(PI / 2);
      c.part(link.translate(handle.x, handle.y - (i + 0.5) * LINK, handle.z), chain[i >> 1], ferro);
    }
  },
};
