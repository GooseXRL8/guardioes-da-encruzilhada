//! Núcleo do jogo: combate, IA dos obsessores, humano e ondas.
//! O TS chama `tick` a cada quadro e lê `state()` (layout descrito em `state`).
use std::f32::consts::PI;
use wasm_bindgen::prelude::*;

// Trilha da floresta (x, z). O humano anda do ponto 0 até a clareira (último).
const PATH: [(f32, f32); 8] = [
    (0.0, 0.0),
    (3.0, -20.0),
    (-4.0, -40.0),
    (2.0, -60.0),
    (6.0, -80.0),
    (-2.0, -100.0),
    (0.0, -120.0),
    (0.0, -135.0),
];
// Em que ponto da trilha começa cada onda.
const WAVE_AT: [usize; 5] = [1, 2, 3, 4, 6];
// (tipo, quantidade). Tipos: 0 comum, 1 rápido, 2 brutamonte, 3 Obsessor-mor.
const WAVES: [&[(u8, u8)]; 5] = [
    &[(0, 5)],
    &[(0, 4), (1, 4)],
    &[(0, 6), (1, 3), (2, 1)],
    &[(0, 5), (1, 5), (2, 3)],
    &[(3, 1), (0, 4), (1, 2)],
];

// Botões (bits).
pub const LIGHT: u32 = 1;
pub const HEAVY: u32 = 2;
pub const SPECIAL: u32 = 4;
pub const DODGE: u32 = 8;

// Códigos de animação lidos pelo TS.
const IDLE: u8 = 0;
const RUN: u8 = 1;
const A_LIGHT: u8 = 2;
const A_HEAVY: u8 = 3;
const A_SPECIAL: u8 = 4;
const A_DODGE: u8 = 5;
const HURT: u8 = 6;
const DEAD: u8 = 7;
const WINDUP: u8 = 8;
const STRIKE: u8 = 9;
const COWER: u8 = 10;

// Fases.
const WALKING: u8 = 0;
const FIGHTING: u8 = 1;
const WON: u8 = 2;
const LOST: u8 = 3;

// Tipos de evento para efeitos visuais.
const EV_HIT: f32 = 0.0;
const EV_DEATH: f32 = 1.0;
const EV_PLAYER_HURT: f32 = 2.0;
const EV_SPECIAL: f32 = 3.0;
const EV_HUMAN_HURT: f32 = 4.0;

#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Shape {
    Circle(f32),
    Cone(f32, f32), // alcance, meia-abertura (rad)
    Line(f32, f32), // comprimento, meia-largura
    Shots(u8),
}

struct Fighter {
    hp: f32,
    speed: f32,
    light: f32,
    heavy: f32,
    reach: f32,
    special: Shape,
    sdmg: f32,
    sknock: f32,
    shits: u8,
}

// 0 Tranca-Ruas, 1 Marabô, 2 Zé Pilintra, 3 Maria Padilha, 4 Maria Mulambo, 5 Rosa Caveira, 6 Cigana
fn fighter(id: u8) -> Fighter {
    let f = |hp, speed, light, heavy, reach, special, sdmg, sknock, shits| Fighter {
        hp, speed, light, heavy, reach, special, sdmg, sknock, shits,
    };
    match id {
        0 => f(140.0, 6.0, 12.0, 28.0, 2.4, Shape::Circle(5.0), 40.0, 9.0, 1),
        1 => f(170.0, 5.0, 14.0, 34.0, 2.7, Shape::Line(9.0, 1.2), 60.0, 6.0, 1),
        2 => f(110.0, 7.2, 10.0, 22.0, 2.2, Shape::Cone(3.0, 0.9), 14.0, 2.0, 5),
        3 => f(120.0, 6.3, 11.0, 26.0, 2.6, Shape::Cone(7.0, 0.8), 35.0, 6.0, 1),
        4 => f(125.0, 6.2, 11.0, 24.0, 2.5, Shape::Circle(6.0), 25.0, 16.0, 1),
        5 => f(130.0, 5.4, 15.0, 38.0, 2.6, Shape::Cone(4.5, 1.6), 70.0, 8.0, 1),
        _ => f(105.0, 6.8, 9.0, 22.0, 2.3, Shape::Shots(5), 25.0, 4.0, 1),
    }
}

struct Kind {
    hp: f32,
    speed: f32,
    dmg: f32,
    range: f32,
    mass: f32,
    radius: f32,
    windup: f32,
    cooldown: f32,
    armor: bool,
}

fn kind(k: u8) -> Kind {
    match k {
        0 => Kind { hp: 40.0, speed: 3.4, dmg: 8.0, range: 1.4, mass: 1.0, radius: 0.5, windup: 0.45, cooldown: 1.2, armor: false },
        1 => Kind { hp: 25.0, speed: 5.6, dmg: 5.0, range: 1.3, mass: 0.8, radius: 0.45, windup: 0.3, cooldown: 0.8, armor: false },
        2 => Kind { hp: 120.0, speed: 2.3, dmg: 18.0, range: 1.9, mass: 2.5, radius: 0.8, windup: 0.7, cooldown: 1.8, armor: false },
        _ => Kind { hp: 600.0, speed: 3.0, dmg: 22.0, range: 2.6, mass: 5.0, radius: 1.2, windup: 0.8, cooldown: 2.0, armor: true },
    }
}

struct Enemy {
    id: u32,
    kind: u8,
    x: f32,
    z: f32,
    vx: f32,
    vz: f32,
    yaw: f32,
    hp: f32,
    state: u8,
    t: f32,
    cd: f32,
    aggro: f32, // segundos em que persegue o guardião depois de apanhar
}

struct Shot {
    x: f32,
    z: f32,
    dx: f32,
    dz: f32,
    ttl: f32,
    dmg: f32,
}

struct Player {
    x: f32,
    z: f32,
    yaw: f32,
    hp: f32,
    state: u8,
    t: f32,
    combo: u8,
    hits_done: u8,
    dodge_cd: f32,
    dx: f32,
    dz: f32,
}

#[wasm_bindgen]
pub struct World {
    f: Fighter,
    p: Player,
    e: Vec<Enemy>,
    shots: Vec<Shot>,
    hx: f32,
    hz: f32,
    hyaw: f32,
    hidx: usize,
    aff: f32,
    phase: u8,
    wave: usize,
    spawn_q: Vec<u8>,
    spawn_t: f32,
    next_id: u32,
    special: f32,
    hitstop: f32,
    buffer: u32,
    buffer_t: f32,
    events: Vec<f32>,
    rng: u32,
}

fn wrap(a: f32) -> f32 {
    let mut a = a % (2.0 * PI);
    if a > PI { a -= 2.0 * PI }
    if a < -PI { a += 2.0 * PI }
    a
}

#[wasm_bindgen]
impl World {
    #[wasm_bindgen(constructor)]
    pub fn new(char_id: u8) -> World {
        let f = fighter(char_id);
        World {
            p: Player { x: 0.0, z: 2.5, yaw: PI, hp: f.hp, state: IDLE, t: 0.0, combo: 0, hits_done: 0, dodge_cd: 0.0, dx: 0.0, dz: -1.0 },
            f,
            e: Vec::new(),
            shots: Vec::new(),
            hx: PATH[0].0,
            hz: PATH[0].1,
            hyaw: PI,
            hidx: 0,
            aff: 0.0,
            phase: WALKING,
            wave: 0,
            spawn_q: Vec::new(),
            spawn_t: 0.0,
            next_id: 1,
            special: 0.0,
            hitstop: 0.0,
            buffer: 0,
            buffer_t: 0.0,
            events: Vec::new(),
            rng: 0x9e3779b9 ^ char_id as u32,
        }
    }

    /// `mx, mz`: direção de movimento já em coordenadas do mundo (comprimento <= 1).
    /// `buttons`: bits dos botões apertados neste quadro.
    pub fn tick(&mut self, dt: f32, mx: f32, mz: f32, buttons: u32) {
        let dt = dt.min(0.05);
        self.events.clear();
        if self.phase >= WON {
            return;
        }
        if buttons != 0 {
            self.buffer = buttons;
            self.buffer_t = 0.2;
        }
        if self.hitstop > 0.0 {
            self.hitstop -= dt;
            return;
        }
        self.update_player(dt, mx, mz);
        self.update_human(dt);
        self.update_spawns(dt);
        self.update_enemies(dt);
        self.update_shots(dt);
        self.buffer_t -= dt;
        if self.buffer_t <= 0.0 {
            self.buffer = 0;
        }
        if self.p.hp <= 0.0 || self.aff >= 100.0 {
            self.phase = LOST;
            self.p.state = if self.p.hp <= 0.0 { DEAD } else { self.p.state };
        }
    }

    /// Layout:
    /// [0..14) cabeçalho: fase, onda, total de ondas, aflição, vida, vida máx, especial,
    ///         nº inimigos, nº tiros, nº eventos, humano x, z, yaw, anim
    /// [14..20) jogador: x, z, yaw, anim, progresso 0..1, combo
    /// depois: inimigos (id, tipo, x, z, yaw, anim, vida 0..1, progresso 0..1) × n,
    ///         tiros (x, z) × n, eventos (tipo, x, z) × n
    pub fn state(&self) -> Vec<f32> {
        let p = &self.p;
        let hanim = if self.phase == FIGHTING { COWER } else if self.phase == WALKING { RUN } else { IDLE };
        let mut v = vec![
            self.phase as f32, self.wave as f32, WAVES.len() as f32, self.aff, p.hp.max(0.0), self.f.hp, self.special,
            self.e.len() as f32, self.shots.len() as f32, (self.events.len() / 3) as f32,
            self.hx, self.hz, self.hyaw, hanim as f32,
            p.x, p.z, p.yaw, p.state as f32, (p.t / self.dur(p.state)).min(1.0), p.combo as f32,
        ];
        for e in &self.e {
            // Progresso no estado atual: o TS toca o clipe no mesmo tempo (o hitstop congela e.t).
            let d = match e.state { WINDUP => kind(e.kind).windup, STRIKE => 0.35, HURT => 0.3, DEAD => 0.9, _ => 1.0 };
            v.extend_from_slice(&[e.id as f32, e.kind as f32, e.x, e.z, e.yaw, e.state as f32, (e.hp / kind(e.kind).hp).max(0.0), (e.t / d).min(1.0)]);
        }
        for s in &self.shots {
            v.extend_from_slice(&[s.x, s.z]);
        }
        v.extend_from_slice(&self.events);
        v
    }

    /// Trilha como [x0, z0, x1, z1, ...] para o TS desenhar.
    pub fn path() -> Vec<f32> {
        PATH.iter().flat_map(|&(x, z)| [x, z]).collect()
    }
}

impl World {
    fn dur(&self, state: u8) -> f32 {
        match state {
            A_LIGHT => 0.38,
            A_HEAVY => 0.7,
            A_SPECIAL => 0.9,
            A_DODGE => 0.35,
            HURT => 0.3,
            _ => 1.0,
        }
    }

    fn rand(&mut self) -> f32 {
        self.rng ^= self.rng << 13;
        self.rng ^= self.rng >> 17;
        self.rng ^= self.rng << 5;
        (self.rng % 10_000) as f32 / 10_000.0
    }

    fn take(&mut self, bit: u32) -> bool {
        if self.buffer & bit != 0 {
            self.buffer = 0;
            true
        } else {
            false
        }
    }

    fn start(&mut self, state: u8) {
        self.p.state = state;
        self.p.t = 0.0;
        self.p.hits_done = 0;
        // Mira automática no obsessor mais próximo.
        if matches!(state, A_LIGHT | A_HEAVY | A_SPECIAL) {
            let (px, pz) = (self.p.x, self.p.z);
            let near = self
                .e
                .iter()
                .filter(|e| e.state != DEAD)
                .map(|e| (e.x - px, e.z - pz))
                .filter(|(dx, dz)| dx.hypot(*dz) < 5.0)
                .min_by(|a, b| a.0.hypot(a.1).total_cmp(&b.0.hypot(b.1)));
            if let Some((dx, dz)) = near {
                self.p.yaw = dx.atan2(dz);
            }
        }
    }

    fn step_forward(&mut self, speed: f32, dt: f32) {
        self.p.x += self.p.yaw.sin() * speed * dt;
        self.p.z += self.p.yaw.cos() * speed * dt;
    }

    fn update_player(&mut self, dt: f32, mx: f32, mz: f32) {
        if self.p.hp <= 0.0 {
            return;
        }
        self.p.t += dt;
        self.p.dodge_cd -= dt;
        let t = self.p.t;
        let len = mx.hypot(mz);
        match self.p.state {
            IDLE | RUN => {
                if self.take(DODGE) && self.p.dodge_cd <= 0.0 {
                    let (dx, dz) = if len > 0.1 { (mx / len, mz / len) } else { (self.p.yaw.sin(), self.p.yaw.cos()) };
                    self.p.dx = dx;
                    self.p.dz = dz;
                    self.p.dodge_cd = 0.6;
                    self.start(A_DODGE);
                } else if self.take(LIGHT) {
                    self.p.combo = 0;
                    self.start(A_LIGHT);
                } else if self.take(HEAVY) {
                    self.start(A_HEAVY);
                } else if self.special >= 100.0 && self.take(SPECIAL) {
                    self.special = 0.0;
                    self.start(A_SPECIAL);
                    self.events.extend_from_slice(&[EV_SPECIAL, self.p.x, self.p.z]);
                } else if len > 0.1 {
                    let k = len.min(1.0) / len;
                    self.p.x += mx * k * self.f.speed * dt;
                    self.p.z += mz * k * self.f.speed * dt;
                    self.p.yaw = mx.atan2(mz);
                    self.p.state = RUN;
                } else {
                    self.p.state = IDLE;
                }
            }
            A_LIGHT => {
                if t < 0.12 {
                    self.step_forward(2.5, dt);
                }
                if t >= 0.12 && self.p.hits_done == 0 {
                    self.p.hits_done = 1;
                    let c = self.p.combo as f32;
                    let knock = if self.p.combo == 2 { 7.0 } else { 3.0 };
                    self.player_strike(Shape::Cone(self.f.reach, 1.0), self.f.light * (1.0 + 0.25 * c), knock, 0.05);
                }
                if t >= 0.22 && self.p.combo < 2 && self.take(LIGHT) {
                    self.p.combo += 1;
                    self.start(A_LIGHT);
                } else if t >= self.dur(A_LIGHT) {
                    self.p.state = IDLE;
                }
            }
            A_HEAVY => {
                if (0.3..0.4).contains(&t) {
                    self.step_forward(6.0, dt);
                }
                if t >= 0.4 && self.p.hits_done == 0 {
                    self.p.hits_done = 1;
                    self.player_strike(Shape::Cone(self.f.reach * 1.3, 1.2), self.f.heavy, 9.0, 0.09);
                }
                if t >= self.dur(A_HEAVY) {
                    self.p.state = IDLE;
                }
            }
            A_SPECIAL => {
                let next = 0.3 + self.p.hits_done as f32 * 0.12;
                if self.p.hits_done < self.f.shits && t >= next {
                    self.p.hits_done += 1;
                    let (shape, dmg, knock) = (self.f.special, self.f.sdmg, self.f.sknock);
                    if let Shape::Shots(n) = shape {
                        let (x, z, yaw) = (self.p.x, self.p.z, self.p.yaw);
                        for i in 0..n {
                            let a = yaw + (i as f32 - (n as f32 - 1.0) / 2.0) * 0.2;
                            self.shots.push(Shot { x, z, dx: a.sin(), dz: a.cos(), ttl: 0.9, dmg });
                        }
                    } else {
                        self.player_strike(shape, dmg, knock, 0.08);
                    }
                }
                if t >= self.dur(A_SPECIAL) {
                    self.p.state = IDLE;
                }
            }
            A_DODGE => {
                self.p.x += self.p.dx * 11.0 * dt;
                self.p.z += self.p.dz * 11.0 * dt;
                if t >= self.dur(A_DODGE) {
                    self.p.state = IDLE;
                }
            }
            HURT => {
                if t >= self.dur(HURT) {
                    self.p.state = IDLE;
                }
            }
            _ => {}
        }
        // Coleira: não deixa o jogador se afastar demais do humano.
        let (dx, dz) = (self.p.x - self.hx, self.p.z - self.hz);
        let d = dx.hypot(dz);
        if d > 20.0 {
            self.p.x = self.hx + dx / d * 20.0;
            self.p.z = self.hz + dz / d * 20.0;
        }
    }

    fn player_strike(&mut self, shape: Shape, dmg: f32, knock: f32, stop: f32) {
        let hits = self.strike(self.p.x, self.p.z, self.p.yaw, shape, dmg, knock);
        if hits > 0 {
            self.special = (self.special + 8.0 * hits as f32).min(100.0);
            self.hitstop = stop;
        }
    }

    /// Aplica um golpe do jogador numa forma; devolve quantos obsessores acertou.
    pub(crate) fn strike(&mut self, ox: f32, oz: f32, yaw: f32, shape: Shape, dmg: f32, knock: f32) -> u32 {
        let (fx, fz) = (yaw.sin(), yaw.cos());
        let mut hits = 0;
        for e in self.e.iter_mut().filter(|e| e.state != DEAD) {
            let k = kind(e.kind);
            let (dx, dz) = (e.x - ox, e.z - oz);
            let d = dx.hypot(dz);
            let inside = match shape {
                Shape::Circle(r) => d <= r + k.radius,
                Shape::Cone(reach, half) => d <= reach + k.radius && (d < 0.8 || wrap(dx.atan2(dz) - yaw).abs() <= half),
                Shape::Line(len, w) => {
                    let along = dx * fx + dz * fz;
                    (-0.5..=len).contains(&along) && (dx * fz - dz * fx).abs() <= w + k.radius
                }
                Shape::Shots(_) => false,
            };
            if !inside {
                continue;
            }
            hits += 1;
            let (nx, nz) = if d > 0.01 { (dx / d, dz / d) } else { (fx, fz) };
            Self::hit(e, &mut self.events, dmg, nx, nz, knock);
        }
        hits
    }

    fn hit(e: &mut Enemy, events: &mut Vec<f32>, dmg: f32, nx: f32, nz: f32, knock: f32) {
        let k = kind(e.kind);
        e.hp -= dmg;
        e.aggro = 4.0;
        e.vx += nx * knock / k.mass;
        e.vz += nz * knock / k.mass;
        if e.hp <= 0.0 {
            e.state = DEAD;
            e.t = 0.0;
            events.extend_from_slice(&[EV_DEATH, e.x, e.z]);
        } else {
            if !k.armor {
                e.state = HURT;
                e.t = 0.0;
            }
            events.extend_from_slice(&[EV_HIT, e.x, e.z]);
        }
    }

    fn update_human(&mut self, dt: f32) {
        let near = self
            .e
            .iter()
            .filter(|e| e.state != DEAD && (e.x - self.hx).hypot(e.z - self.hz) < 3.5)
            .count();
        if near > 0 {
            self.aff += 1.0 * near as f32 * dt;
        } else {
            self.aff = (self.aff - 4.0 * dt).max(0.0);
        }

        if self.phase == FIGHTING {
            let alive = self.e.iter().any(|e| e.state != DEAD);
            if self.spawn_q.is_empty() && !alive {
                self.phase = WALKING;
                self.p.hp = (self.p.hp + self.f.hp * 0.25).min(self.f.hp);
            }
            return;
        }
        let Some(&(tx, tz)) = PATH.get(self.hidx + 1) else {
            self.phase = WON;
            return;
        };
        let (dx, dz) = (tx - self.hx, tz - self.hz);
        let d = dx.hypot(dz);
        let step = 3.2 * dt;
        if d <= step {
            self.hx = tx;
            self.hz = tz;
            self.hidx += 1;
            if self.wave < WAVES.len() && WAVE_AT[self.wave] == self.hidx {
                for &(k, n) in WAVES[self.wave] {
                    self.spawn_q.extend(std::iter::repeat(k).take(n as usize));
                }
                self.wave += 1;
                self.phase = FIGHTING;
                self.spawn_t = 0.3;
            } else if self.hidx == PATH.len() - 1 {
                self.phase = WON;
            }
        } else {
            self.hx += dx / d * step;
            self.hz += dz / d * step;
            self.hyaw = dx.atan2(dz);
        }
    }

    fn update_spawns(&mut self, dt: f32) {
        if self.spawn_q.is_empty() {
            return;
        }
        self.spawn_t -= dt;
        if self.spawn_t > 0.0 {
            return;
        }
        self.spawn_t = 0.5;
        let k = self.spawn_q.remove(0);
        let a = self.rand() * 2.0 * PI;
        let r = 13.0 + self.rand() * 4.0;
        let (x, z) = (self.hx + a.sin() * r, self.hz + a.cos() * r);
        self.spawn(k, x, z);
    }

    pub(crate) fn spawn(&mut self, k: u8, x: f32, z: f32) {
        self.e.push(Enemy { id: self.next_id, kind: k, x, z, vx: 0.0, vz: 0.0, yaw: 0.0, hp: kind(k).hp, state: IDLE, t: 0.0, cd: 0.5, aggro: 0.0 });
        self.next_id += 1;
    }

    fn update_enemies(&mut self, dt: f32) {
        let (px, pz, hx, hz) = (self.p.x, self.p.z, self.hx, self.hz);
        let mut pdmg = 0.0;
        for e in self.e.iter_mut() {
            let k = kind(e.kind);
            e.t += dt;
            e.cd -= dt;
            e.aggro -= dt;
            e.x += e.vx * dt;
            e.z += e.vz * dt;
            let damp = (1.0 - 8.0 * dt).max(0.0);
            e.vx *= damp;
            e.vz *= damp;
            let (dpx, dpz) = (px - e.x, pz - e.z);
            let dp = dpx.hypot(dpz);
            let (dhx, dhz) = (hx - e.x, hz - e.z);
            let dh = dhx.hypot(dhz);
            // Vai atrás do humano, a não ser que o guardião esteja perto ou tenha batido nele.
            let (tx, tz, dt_) = if dp < 8.0 || e.aggro > 0.0 { (dpx, dpz, dp) } else { (dhx, dhz, dh) };
            match e.state {
                DEAD => {}
                HURT => {
                    if e.t > 0.3 {
                        e.state = RUN;
                    }
                }
                WINDUP => {
                    if e.t >= k.windup {
                        e.state = STRIKE;
                        e.t = 0.0;
                        e.cd = k.cooldown;
                        let reach = if e.kind == 3 { 3.0 } else { k.range * 1.3 };
                        let facing = |dx: f32, dz: f32| e.kind == 3 || wrap(dx.atan2(dz) - e.yaw).abs() < 1.2;
                        if dp <= reach && facing(dpx, dpz) {
                            pdmg += k.dmg;
                        }
                        if dh <= reach && (facing(dhx, dhz) || dp > reach) {
                            self.aff += k.dmg * 0.4;
                            self.events.extend_from_slice(&[EV_HUMAN_HURT, hx, hz]);
                        }
                    }
                }
                STRIKE => {
                    if e.t > 0.35 {
                        e.state = RUN;
                    }
                }
                _ => {
                    e.yaw = tx.atan2(tz);
                    if dt_ <= k.range {
                        e.state = if e.cd <= 0.0 { e.t = 0.0; WINDUP } else { IDLE };
                    } else {
                        e.state = RUN;
                        e.x += tx / dt_ * k.speed * dt;
                        e.z += tz / dt_ * k.speed * dt;
                    }
                }
            }
        }
        // Separação simples para não empilharem.
        let n = self.e.len();
        for i in 0..n {
            for j in (i + 1)..n {
                let min = kind(self.e[i].kind).radius + kind(self.e[j].kind).radius;
                let (dx, dz) = (self.e[j].x - self.e[i].x, self.e[j].z - self.e[i].z);
                let d = dx.hypot(dz);
                if d < min && d > 0.001 {
                    let push = (min - d) / 2.0;
                    self.e[i].x -= dx / d * push;
                    self.e[i].z -= dz / d * push;
                    self.e[j].x += dx / d * push;
                    self.e[j].z += dz / d * push;
                }
            }
        }
        self.e.retain(|e| !(e.state == DEAD && e.t > 0.9));

        if pdmg > 0.0 && self.p.state != A_DODGE && self.p.hp > 0.0 {
            self.p.hp -= pdmg;
            self.special = (self.special + 3.0).min(100.0);
            if !matches!(self.p.state, A_HEAVY | A_SPECIAL) {
                self.p.state = HURT;
                self.p.t = 0.0;
            }
            self.events.extend_from_slice(&[EV_PLAYER_HURT, self.p.x, self.p.z]);
        }
    }

    fn update_shots(&mut self, dt: f32) {
        let mut shots = std::mem::take(&mut self.shots);
        shots.retain_mut(|s| {
            s.x += s.dx * 18.0 * dt;
            s.z += s.dz * 18.0 * dt;
            s.ttl -= dt;
            let target = self
                .e
                .iter_mut()
                .find(|e| e.state != DEAD && (e.x - s.x).hypot(e.z - s.z) < 0.6 + kind(e.kind).radius);
            if let Some(e) = target {
                Self::hit(e, &mut self.events, s.dmg, s.dx, s.dz, 4.0);
                self.special = (self.special + 4.0).min(100.0);
                return false;
            }
            s.ttl > 0.0
        });
        self.shots = shots;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(w: &mut World, secs: f32, buttons: u32) {
        let mut t = 0.0;
        let mut b = buttons;
        while t < secs {
            w.tick(0.02, 0.0, 0.0, b);
            b = 0;
            t += 0.02;
        }
    }

    #[test]
    fn cone_hits_front_not_back() {
        let mut w = World::new(0);
        w.spawn(0, 0.0, 1.0); // na frente (jogador em z=2.5 olhando para -z)
        w.spawn(0, 0.0, 4.0); // atrás
        let hits = w.strike(w.p.x, w.p.z, w.p.yaw, Shape::Cone(2.4, 1.0), 10.0, 0.0);
        assert_eq!(hits, 1);
        assert_eq!(w.e[0].hp, 30.0);
        assert_eq!(w.e[1].hp, 40.0);
    }

    #[test]
    fn line_special_pierces() {
        let mut w = World::new(1);
        for z in [1.0, -2.0, -5.0] {
            w.spawn(0, 0.0, z);
        }
        w.spawn(0, 3.0, 0.0); // fora da linha
        assert_eq!(w.strike(0.0, 2.5, PI, Shape::Line(9.0, 1.2), 5.0, 0.0), 3);
    }

    #[test]
    fn light_button_damages_enemy_in_front() {
        let mut w = World::new(2);
        w.spawn(0, 0.0, 1.0);
        run(&mut w, 0.3, LIGHT);
        assert!(w.e[0].hp < 40.0);
    }

    #[test]
    fn dead_enemy_is_removed() {
        let mut w = World::new(0);
        w.spawn(0, 0.0, 1.0);
        w.strike(0.0, 2.5, PI, Shape::Circle(10.0), 999.0, 0.0);
        assert_eq!(w.e[0].state, DEAD);
        run(&mut w, 1.2, 0);
        assert!(w.e.is_empty());
    }

    #[test]
    fn wave_starts_at_checkpoint_and_ends_when_cleared() {
        let mut w = World::new(0);
        let mut n = 0;
        while w.phase == WALKING && n < 2000 {
            w.tick(0.05, 0.0, 0.0, 0);
            n += 1;
        }
        assert_eq!((w.phase, w.wave), (FIGHTING, 1));
        run(&mut w, 3.0, 0); // todos nascem
        assert!(w.spawn_q.is_empty());
        w.strike(w.hx, w.hz, 0.0, Shape::Circle(100.0), 999.0, 0.0);
        run(&mut w, 0.2, 0);
        assert_eq!(w.phase, WALKING);
    }

    #[test]
    fn full_affliction_loses() {
        let mut w = World::new(0);
        w.spawn(0, 0.5, -0.5); // colado no humano
        w.aff = 99.99;
        w.tick(0.02, 0.0, 0.0, 0);
        assert_eq!(w.phase, LOST);
    }

    #[test]
    fn undefended_human_lasts_a_few_seconds() {
        let mut w = World::new(0);
        while w.phase == WALKING {
            w.tick(0.05, 0.0, 0.0, 0);
        }
        w.p.x = w.hx + 19.0; // guardião longe
        w.p.z = w.hz;
        let mut t = 0.0;
        while w.phase == FIGHTING && t < 30.0 {
            w.tick(0.05, 0.0, 0.0, 0);
            t += 0.05;
        }
        assert!(t > 8.0, "humano caiu em {t}s");
    }

    #[test]
    fn clearing_every_wave_wins() {
        let mut w = World::new(6);
        for _ in 0..20_000 {
            w.tick(0.05, 0.0, 0.0, 0);
            w.p.hp = w.f.hp; // isola a lógica de ondas do dano
            if w.phase == FIGHTING {
                w.strike(w.hx, w.hz, 0.0, Shape::Circle(100.0), 999.0, 0.0);
                w.aff = 0.0;
            }
            if w.phase == WON {
                break;
            }
        }
        assert_eq!((w.phase, w.wave), (WON, 5));
    }

    #[test]
    fn state_layout_matches() {
        let mut w = World::new(0);
        w.spawn(2, 0.0, -5.0);
        w.e[0].state = WINDUP;
        w.e[0].t = 0.35; // metade do windup do brutamonte (0,7 s)
        let s = w.state();
        assert_eq!(s.len(), 20 + 8);
        assert_eq!(s[7], 1.0);
        assert!((s[20 + 7] - 0.5).abs() < 1e-6, "progresso {}", s[20 + 7]);
    }
}
