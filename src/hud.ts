// Lê o buffer de `World.state()` (layout em core/src/lib.rs) e atualiza o HUD em HTML.
export const H = { phase: 0, wave: 1, waves: 2, aff: 3, hp: 4, maxHp: 5, special: 6, nEnemies: 7, nShots: 8, nEvents: 9, hx: 10, hz: 11, hyaw: 12, hanim: 13 };
export const P = 14; // x, z, yaw, anim, progresso, combo
export const ENEMY = 20; // início dos inimigos
export const ENEMY_STRIDE = 8; // id, tipo, x, z, yaw, anim, vida, progresso

const $ = (id: string) => document.getElementById(id)!;

export function showHud(on: boolean, name = '') {
  $('hud').style.display = on ? 'block' : 'none';
  if (name) $('hud-name').textContent = name;
}

export function updateHud(s: Float32Array) {
  $('hp-fill').style.width = `${(s[H.hp] / s[H.maxHp]) * 100}%`;
  $('sp-fill').style.width = `${s[H.special]}%`;
  $('sp').classList.toggle('ready', s[H.special] >= 100);
  $('aff-fill').style.width = `${Math.min(s[H.aff], 100)}%`;
  $('wave').textContent = s[H.phase] === 1 ? `Onda ${s[H.wave]}/${s[H.waves]}` : s[H.wave] === 0 ? 'Proteja o humano' : 'Siga a trilha';
}

let subTimer = 0;
export function subtitle(text: string, ms = 0) {
  const el = $('subtitle');
  el.textContent = text;
  el.style.opacity = text ? '1' : '0';
  clearTimeout(subTimer);
  if (ms) subTimer = window.setTimeout(() => (el.style.opacity = '0'), ms);
}

export function banner(text: string) {
  const el = $('banner');
  el.textContent = text;
  el.classList.remove('show');
  void el.offsetWidth; // reinicia a animação CSS
  el.classList.add('show');
}
