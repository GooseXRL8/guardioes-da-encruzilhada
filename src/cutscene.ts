import * as THREE from 'three';
import { HUT, type Forest } from './forest';
import { animate, type Actor } from './models';
import { subtitle } from './hud';

interface Opts {
  scene: THREE.Object3D;
  camera: THREE.PerspectiveCamera;
  forest: Forest;
  human: Actor;
  hero: Actor;
  ghosts: Actor[];
  heroName: string;
}

export const CUTSCENE_END = 31;

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const k01 = (t: number, a: number, b: number) => THREE.MathUtils.clamp((t - a) / (b - a), 0, 1);
const ease = (k: number) => k * k * (3 - 2 * k);

/** Cena de abertura. `update` devolve true quando terminou. */
export function makeCutscene(o: Opts) {
  const { camera, forest, human, hero, ghosts } = o;
  const H = HUT;
  const lines: [number, string][] = [
    [0.5, 'Madrugada. Algo pesa sobre ele… o corpo não obedece.'],
    [6, 'Obsessores. Atraídos pela fraqueza, vêm sugar sua luz.'],
    [11, 'Ele foge para a mata, sem saber que corre para o escuro.'],
    [16, 'E eles vão atrás.'],
    [21, 'Mas a encruzilhada responde.'],
    [24.5, `${o.heroName} chegou.`],
    [27.5, 'Proteja-o até a clareira das velas.'],
  ];
  let line = -1;
  let t = 0;
  const look = new THREE.Vector3();
  const roomSpots = [V(-2.3, 0, 2.3), V(2.3, 0, 2.3), V(2.4, 0, -1), V(-2.4, 0, -1.2), V(0, 0, 2.6)].map((v) => v.add(H));
  const door = V(H.x, 0, H.z - 3.2);
  const stop = V(0, 0, 0.5);
  ghosts.forEach((g) => o.scene.add(g.root));
  hero.root.visible = false;
  forest.lightAt('room');

  function finish() {
    for (const g of ghosts) o.scene.remove(g.root);
    forest.portal.visible = false;
    forest.lightAt('clearing');
    hero.root.visible = true;
    subtitle('');
  }

  function update(dt: number, time: number): boolean {
    t += dt;
    const next = lines.findLastIndex(([at]) => t >= at);
    if (next !== line) {
      line = next;
      subtitle(lines[line]?.[1] ?? '');
    }
    const hp = human.root.position;

    // Humano
    if (t < 11) {
      hp.set(H.x - 0.5, 0, H.z + 0.6);
      human.root.rotation.y = Math.PI + Math.sin(time * 1.3) * 0.3;
      animate(human, t < 3 ? 10 : 11, (Math.sin(time * 3) + 1) / 2, dt, time); // encolhido, depois Stagger
      if (t > 3 && !human.ctl) human.body.rotation.z = Math.sin(time * 2.2) * 0.2; // cambaleando (só no boneco)
    } else if (t < 16) {
      const k = k01(t, 11, 16);
      const a = V(H.x - 0.5, 0, H.z + 0.6);
      if (k < 0.4) hp.lerpVectors(a, door, k / 0.4);
      else hp.lerpVectors(door, stop, (k - 0.4) / 0.6);
      human.root.rotation.y = Math.PI;
      animate(human, 1, 0, dt, time); // o ritmo do Run segue a velocidade do lerp
    } else {
      hp.copy(stop);
      human.root.rotation.y = 0;
      animate(human, 10, 0, dt, time);
    }

    // Luz do quarto piscando
    forest.roomLight.intensity = t < 11 ? (Math.random() > 0.92 ? 0.2 : 2 + Math.random() * 1.5) : 1.2;

    // Obsessores
    ghosts.forEach((g, i) => {
      const gp = g.root.position;
      g.root.visible = t >= 6;
      if (t < 11) {
        const k = ease(k01(t, 6 + i * 0.6, 8 + i * 0.6));
        gp.copy(roomSpots[i % roomSpots.length]).setY(-2.2 + k * 2.2);
        g.root.lookAt(hp.x, 0, hp.z);
        animate(g, k < 1 ? 13 : 0, k, dt, time + i); // Rise no ritmo da subida
      } else if (t < 21) {
        const a = (i / ghosts.length - 0.5) * 2.2;
        const ring = V(stop.x + Math.sin(a) * 2.6, 0, stop.z + Math.cos(a) * 2.6);
        const k = k01(t, 12 + i * 0.5, 19 + i * 0.3);
        gp.lerpVectors(door, ring, k);
        g.root.lookAt(hp.x, 0, hp.z);
        animate(g, k < 1 ? 1 : 8, 1, dt, time + i); // no cerco, segura o fim do Windup (armado para o bote)
      } else {
        // Recuam e se desfazem diante da entidade
        const a = (i / ghosts.length - 0.5) * 2.2;
        const r = 2.6 + ease(k01(t, 24, 26)) * 5;
        gp.set(stop.x + Math.sin(a) * r, 0, stop.z + Math.cos(a) * r);
        g.root.scale.setScalar(Math.max(1 - k01(t, 24.5, 26.5), 0.001));
        animate(g, t < 24.5 ? 6 : 7, 0.3, dt, time); // recuam e se desfazem
      }
    });

    // Gira de fogo e chegada da entidade
    const heroAt = V(0, 0, 2.5);
    forest.portal.visible = t > 21 && t < 28;
    forest.portal.position.set(heroAt.x, 0.05, heroAt.z);
    forest.portal.scale.setScalar(ease(k01(t, 21, 23)) * (1 + Math.sin(time * 10) * 0.05) + 0.001);
    if (t > 22.5) {
      hero.root.visible = true;
      hero.root.position.copy(heroAt).setY(-2 + ease(k01(t, 22.5, 24.5)) * 2);
      hero.root.rotation.y = 0;
      animate(hero, t < 25 ? 12 : 0, k01(t, 22.5, 25), dt, time); // Arrive sincronizado com a subida
    }

    // Câmera
    if (t < 6) {
      camera.position.lerpVectors(V(H.x + 2, 1.8, H.z + 2.4), V(H.x + 1.5, 1.6, H.z + 1.7), t / 6);
      look.set(hp.x, 1.0, hp.z);
    } else if (t < 11) {
      const k = k01(t, 6, 11);
      camera.position.set(H.x - 0.3, 1.4, H.z + 0.4);
      const a = 0.4 + k * Math.PI * 1.3;
      look.set(H.x + Math.sin(a) * 3, 1.3, H.z + Math.cos(a) * 3);
    } else if (t < 16) {
      camera.position.set(3.5, 2.2, 0);
      look.set(hp.x, 1.1, hp.z);
    } else if (t < 21) {
      camera.position.lerpVectors(V(-4, 0.8, -3), V(-3, 1.2, -4), k01(t, 16, 21));
      look.set(0, 0.9, 2.5);
    } else if (t < 28) {
      const a = -0.8 + k01(t, 21, 28) * 1.6;
      camera.position.set(Math.sin(a) * 6, 2, 2.5 - Math.cos(a) * 6);
      look.set(0, 1.1, 2.5);
    } else {
      const k = ease(k01(t, 28, CUTSCENE_END));
      camera.position.lerpVectors(V(Math.sin(0.8) * 6, 2, 2.5 - Math.cos(0.8) * 6), V(0, 4.5, 9.5), k);
      look.set(0, 1.2, 2.5 - k * 4);
    }
    camera.lookAt(look);

    if (t >= CUTSCENE_END) {
      finish();
      return true;
    }
    return false;
  }

  return { update, skip: () => { t = CUTSCENE_END; } };
}
