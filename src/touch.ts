// Controles de toque: joystick à esquerda, botões de golpe à direita, arrastar no resto gira a câmera.
// Fica dentro do #hud, então só aparece durante a luta.
export const isTouch = matchMedia('(pointer: coarse)').matches;

export function initTouch(press: (flag: number) => void, look: (dx: number, dy: number) => void) {
  const stick = { x: 0, z: 0 };
  if (!isTouch) return stick;
  document.body.classList.add('touch');

  const hud = document.getElementById('hud')!;
  const pad = el('div', 'tpad'), knob = el('div', 'tknob');
  pad.append(knob);
  hud.append(pad);

  const R = 50;
  let padId = -1, cx = 0, cy = 0;
  pad.addEventListener('pointerdown', (e) => {
    padId = e.pointerId; try { pad.setPointerCapture(e.pointerId); } catch { /* ponteiro já solto */ }
    const r = pad.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2;
    move(e);
  });
  pad.addEventListener('pointermove', (e) => { if (e.pointerId === padId) move(e); });
  const end = (e: PointerEvent) => { if (e.pointerId !== padId) return; padId = -1; stick.x = stick.z = 0; knob.style.transform = ''; };
  pad.addEventListener('pointerup', end);
  pad.addEventListener('pointercancel', end);
  function move(e: PointerEvent) {
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    stick.x = dx / R; stick.z = -dy / R; // para cima = frente
  }

  // [rótulo, flag, classe]: LIGHT 1, HEAVY 2, SPECIAL 4, DODGE 8
  const btns = el('div', 'tbtns');
  for (const [label, flag, cls] of [['Leve', 1, 'b-light'], ['Pesado', 2, 'b-heavy'], ['Especial', 4, 'b-special'], ['Esquiva', 8, 'b-dodge']] as const) {
    const b = el('button', `tbtn ${cls}`); b.textContent = label;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); press(flag); b.classList.add('on'); });
    b.addEventListener('pointerup', () => b.classList.remove('on'));
    b.addEventListener('pointercancel', () => b.classList.remove('on'));
    btns.append(b);
  }
  hud.append(btns);

  // arrastar em área livre da tela gira a câmera
  let lookId = -1, lx = 0, ly = 0;
  addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' || lookId !== -1 || (e.target as HTMLElement).closest('.tpad, .tbtn, button, .card')) return;
    lookId = e.pointerId; lx = e.clientX; ly = e.clientY;
  });
  addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookId) return;
    look(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY;
  });
  const lend = (e: PointerEvent) => { if (e.pointerId === lookId) lookId = -1; };
  addEventListener('pointerup', lend);
  addEventListener('pointercancel', lend);

  return stick;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string) {
  const e = document.createElement(tag); e.className = cls; return e;
}
