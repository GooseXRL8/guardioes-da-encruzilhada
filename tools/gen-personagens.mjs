// Gera os personagens: tools/characters/<id>.mjs → public/models/<id>.glb (1 malha, 1 material, 1 atlas, clipes).
// Uso: npm run models [-- id ...]   (sem ids = todos, menos os que começam com "_"; esses saem em tools/out/)
// Para cada id: rig → model → clipes → atlas → exporta → relê → confere (checkGlb, checkClips) → relatório.
import assert from 'node:assert';
import { readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { GLTFExporter, GLTFLoader } from './gen/three.mjs';
import { rig } from './gen/rig.mjs';
import { checkGlb } from './gen/check.mjs';
import { api, checkClips } from './gen/anim.mjs';

const dir = (p) => fileURLToPath(new URL(p, import.meta.url));
const MODELS = dir('../public/models/'), OUT = dir('out/');
const all = readdirSync(dir('characters/')).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4));
const ids = process.argv.length > 2 ? process.argv.slice(2) : all.filter((id) => !id.startsWith('_'));
mkdirSync(MODELS, { recursive: true });
mkdirSync(OUT, { recursive: true });

const rows = [];
for (const id of ids) {
  assert.ok(all.includes(id), `personagem desconhecido: ${id} (tools/characters/${id}.mjs)`);
  const ch = (await import(`./characters/${id}.mjs`)).default;
  const c = rig(ch.rig);
  ch.model(c);
  const A = api(c);
  const clips = ch.clips?.(A) ?? [];
  checkClips(clips, ch.kind, A);
  const built = c.build(id, ch);
  const glb = await new GLTFExporter().parseAsync(built.root, { binary: true, animations: clips });
  writeFileSync((id.startsWith('_') ? OUT : MODELS) + id + '.glb', Buffer.from(glb));
  writeFileSync(`${OUT}atlas-${id}.png`, built.png);

  const gltf = await new GLTFLoader().parseAsync(glb, '');
  const row = { id, kb: Math.round(glb.byteLength / 1024), ...checkGlb(id, gltf, ch, built) };
  checkClips(gltf.animations, ch.kind, A, clips);
  writeFileSync(`${OUT}report-${id}.json`, JSON.stringify(row, null, 2) + '\n');
  rows.push(row);
}
console.table(rows.map(({ warnings, clips, ...r }) => ({ ...r, clips: clips.length, avisos: warnings.length })));
for (const r of rows) for (const w of r.warnings) console.warn(`aviso ${r.id}: ${w}`);
