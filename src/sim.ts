export type ItemKind = "spark" | "seeker" | "slick" | "aegis";
export type Difficulty = "easy" | "medium" | "hard";

export interface Driver {
  id: string;
  name: string;
  blurb: string;
  color: number;
  accent: number;
  accel: number;
  top: number;
  turn: number;
}

export const DRIVERS: Driver[] = [
  { id: "bumble", name: "Bumble", blurb: "Balanced. Easiest to drive.", color: 0x14b8a6, accent: 0xffe08a, accel: 1, top: 1, turn: 1 },
  { id: "brick", name: "Brick", blurb: "High top speed, wide turns.", color: 0xf4a261, accent: 0xfff1d6, accel: 0.82, top: 1.14, turn: 0.76 },
  { id: "zoomie", name: "Zoomie", blurb: "Fast start, lower top speed.", color: 0x9b5de5, accent: 0xffe66d, accel: 1.24, top: 0.9, turn: 1.06 },
  { id: "scoot", name: "Scoot", blurb: "Best in the corners.", color: 0xff6b35, accent: 0xffffff, accel: 0.96, top: 0.93, turn: 1.24 },
  { id: "rascal", name: "Rascal", blurb: "Quick, a little loose.", color: 0xef476f, accent: 0xffd166, accel: 1.1, top: 1.02, turn: 0.88 },
  { id: "cruiser", name: "Cruiser", blurb: "Holds a line. Rarely wastes a boost.", color: 0x118ab2, accent: 0xcaf0f8, accel: 0.94, top: 1.07, turn: 0.98 },
];

export const BOTS = ["Bumper", "Honk", "Ziggy", "Pogo", "Gizmo", "Beep"];

export function cleanName(raw: string): string {
  const trimmed = raw.replace(/\s+/g, " ").trim().slice(0, 16);
  return trimmed.length > 0 ? trimmed : "You";
}

export const LAPS = 3;
const HALF = 7.4;
const N = 280;

const BASE_ACCEL = 26;
const BASE_TOP = 31;
const BASE_TURN = 2.35;

interface BotTune {
  speed: number;
  look: number;
  noise: number;
  item: number;
}

const TUNES: Record<Difficulty, BotTune> = {
  easy: { speed: 0.76, look: 0.04, noise: 0.42, item: 0.35 },
  medium: { speed: 0.9, look: 0.055, noise: 0.16, item: 0.72 },
  hard: { speed: 1.03, look: 0.072, noise: 0.05, item: 0.92 },
};

export interface Racer {
  id: string;
  name: string;
  color: number;
  accent: number;
  isPlayer: boolean;
  accel: number;
  top: number;
  turn: number;
  x: number;
  z: number;
  yaw: number;
  speed: number;
  lap: number;
  lapFrac: number;
  finished: boolean;
  finishTime: number;
  item: ItemKind | null;
  boost: number;
  shield: boolean;
  spin: number;
  drift: number;
  place: number;
  wobble: number;
  itemLock: number;
}

interface Crate {
  u: number;
  alive: boolean;
  timer: number;
}

interface Slick {
  x: number;
  z: number;
  life: number;
  owner: string;
}

interface Seeker {
  u: number;
  lap: number;
  life: number;
  owner: string;
}

export interface Race {
  racers: Racer[];
  crates: Crate[];
  slicks: Slick[];
  seekers: Seeker[];
  time: number;
  countdown: number;
  difficulty: Difficulty;
  courseId: string;
  over: boolean;
}

export interface DriveInput {
  throttle: number;
  brake: number;
  steer: number;
  drift: boolean;
  useItem: boolean;
}

export interface TrackPoint {
  x: number;
  z: number;
  tx: number;
  tz: number;
  yaw: number;
  rx: number;
  rz: number;
}

export function wrap01(u: number): number {
  return ((u % 1) + 1) % 1;
}

export function angDelta(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

/** Closed circuits. yaw 0 faces world −Z; +yaw turns the nose left. */
export interface Course {
  id: string;
  name: string;
  blurb: string;
  points: TrackPoint[];
  sample: (u: number) => TrackPoint;
  boosts: Array<[number, number]>;
}

function courseFrom(
  id: string,
  name: string,
  blurb: string,
  shape: (t: number) => { x: number; z: number },
  boosts: Array<[number, number]>,
): Course {
  const sample = (u: number): TrackPoint => {
    const t = wrap01(u) * Math.PI * 2;
    const { x, z } = shape(t);
    const { x: x2, z: z2 } = shape(t + 0.002);
    let tx = x2 - x;
    let tz = z2 - z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    const yaw = Math.atan2(-tx, -tz);
    return { x, z, tx, tz, yaw, rx: Math.cos(yaw), rz: -Math.sin(yaw) };
  };
  return {
    id,
    name,
    blurb,
    sample,
    boosts,
    points: Array.from({ length: N }, (_, i) => sample(i / N)),
  };
}

export const COURSES: Course[] = [
  courseFrom(
    "meadow",
    "Meadow",
    "Wide and easy. Best first race.",
    (t) => ({
      x: Math.cos(t) * 84 + Math.cos(t * 2) * 16,
      z: Math.sin(t) * 50 + Math.sin(t * 3) * 11,
    }),
    [
      [0.2, 0.25],
      [0.7, 0.75],
    ],
  ),
  courseFrom(
    "switchback",
    "Switchback",
    "Tight bends. Drift or you slide wide.",
    (t) => ({
      x: Math.cos(t) * 72 + Math.cos(t * 3) * 18,
      z: Math.sin(t) * 64 + Math.sin(t * 2) * 14,
    }),
    [
      [0.12, 0.17],
      [0.48, 0.53],
      [0.78, 0.83],
    ],
  ),
  courseFrom(
    "lakeside",
    "Lakeside",
    "Long straights, then one fast kink.",
    (t) => ({
      x: Math.cos(t) * 100 + Math.sin(t * 2) * 8,
      z: Math.sin(t) * 40 + Math.cos(t * 2) * 16,
    }),
    [
      [0.33, 0.4],
      [0.62, 0.68],
    ],
  ),
];

export function courseById(id: string): Course {
  return COURSES.find((c) => c.id === id) ?? COURSES[0];
}

export function sample(u: number): TrackPoint {
  return COURSES[0].sample(u);
}

export const TRACK: TrackPoint[] = COURSES[0].points;

function nearest(course: Course, x: number, z: number, hint: number): { u: number; p: TrackPoint; dist2: number } {
  const points = course.points;
  const n = points.length;
  const i0 = Math.round(wrap01(hint) * n) % n;
  let bestI = i0;
  let bestD = Infinity;
  const scan = (from: number, to: number) => {
    for (let k = from; k <= to; k++) {
      const i = (i0 + k + n * 8) % n;
      const p = points[i];
      const d = (p.x - x) ** 2 + (p.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        bestI = i;
      }
    }
  };
  scan(-16, 42);
  if (bestD > 144) scan(-n / 2, n / 2);
  return { u: bestI / n, p: points[bestI], dist2: bestD };
}

function forwardOf(yaw: number): { fx: number; fz: number } {
  return { fx: -Math.sin(yaw), fz: -Math.cos(yaw) };
}

const GRID = [
  { lat: -2.3, du: 0.004 },
  { lat: 2.3, du: 0.002 },
  { lat: -2.3, du: -0.012 },
  { lat: 2.3, du: -0.014 },
  { lat: -2.3, du: -0.028 },
  { lat: 2.3, du: -0.03 },
];

export function createRace(playerId: string, difficulty: Difficulty, playerName = "You", trackId = "meadow"): Race {
  const course = courseById(trackId);
  const player = DRIVERS.find((d) => d.id === playerId) ?? DRIVERS[0];
  const others = DRIVERS.filter((d) => d.id !== player.id);
  const order = [others[0], player, others[1], others[2], others[3], others[4]];
  const you = cleanName(playerName);
  const used = new Set([you.toLowerCase()]);
  let bot = 0;
  const nextBot = () => {
    while (bot < BOTS.length && used.has(BOTS[bot].toLowerCase())) bot += 1;
    const name = BOTS[bot] ?? `Racer ${bot + 1}`;
    bot += 1;
    used.add(name.toLowerCase());
    return name;
  };
  const racers: Racer[] = order.map((d, i) => {
    const g = GRID[i];
    const u = wrap01(0.035 + g.du);
    const p = course.sample(u);
    const isPlayer = d.id === player.id;
    return {
      id: d.id,
      name: isPlayer ? you : nextBot(),
      color: d.color,
      accent: d.accent,
      isPlayer,
      accel: d.accel,
      top: d.top,
      turn: d.turn,
      x: p.x + p.rx * g.lat,
      z: p.z + p.rz * g.lat,
      yaw: p.yaw,
      speed: 0,
      lap: 0,
      lapFrac: u,
      finished: false,
      finishTime: 0,
      item: null,
      boost: 0,
      shield: false,
      spin: 0,
      drift: 0,
      place: i + 1,
      wobble: (i * 1.7) % 1,
      itemLock: 0.4 + i * 0.15,
    };
  });
  return {
    racers,
    crates: [0.16, 0.41, 0.63, 0.84].map((u) => ({ u, alive: true, timer: 0 })),
    slicks: [],
    seekers: [],
    time: 0,
    countdown: 3,
    difficulty,
    courseId: course.id,
    over: false,
  };
}

function rollItem(): ItemKind {
  const n = Math.random();
  if (n < 0.34) return "spark";
  if (n < 0.58) return "seeker";
  if (n < 0.82) return "slick";
  return "aegis";
}

function hitRacer(r: Racer) {
  if (r.shield) {
    r.shield = false;
    return;
  }
  r.spin = 0.95;
  r.speed *= 0.42;
  r.drift = 0;
  r.boost = 0;
}

function spendItem(race: Race, r: Racer) {
  if (!r.item || r.spin > 0) return;
  const kind = r.item;
  r.item = null;
  const { fx, fz } = forwardOf(r.yaw);
  if (kind === "spark") r.boost = Math.max(r.boost, 1.2);
  else if (kind === "aegis") r.shield = true;
  else if (kind === "slick") {
    race.slicks.push({ x: r.x - fx * 2.4, z: r.z - fz * 2.4, life: 9, owner: r.id });
  } else {
    race.seekers.push({ u: r.lapFrac, lap: r.lap, life: 5.5, owner: r.id });
  }
}

function noteLap(r: Racer, prev: number, next: number, time: number) {
  const d = next - prev;
  if (d < -0.5) {
    r.lap += 1;
    if (r.lap >= LAPS && !r.finished) {
      r.finished = true;
      r.finishTime = time;
      r.speed *= 0.92;
    }
  } else if (d > 0.5) {
    r.lap = Math.max(0, r.lap - 1);
  }
  r.lapFrac = next;
}

function rank(race: Race) {
  const ordered = [...race.racers].sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.lap !== b.lap) return b.lap - a.lap;
    return b.lapFrac - a.lapFrac;
  });
  ordered.forEach((r, i) => {
    r.place = i + 1;
  });
}

function driveBot(race: Race, r: Racer, dt: number): DriveInput {
  const tune = TUNES[race.difficulty];
  const look = courseById(race.courseId).sample(wrap01(r.lapFrac + tune.look));
  const desired = Math.atan2(-(look.x - r.x), -(look.z - r.z));
  r.wobble += dt * (0.7 + tune.noise);
  const noise = Math.sin(r.wobble * 6.3) * tune.noise * 0.55;
  let steer = Math.max(-1, Math.min(1, angDelta(r.yaw, desired) / 0.55 + noise));
  const sharp = Math.abs(angDelta(r.yaw, desired));
  const throttle = r.finished ? 0.35 : sharp > 0.9 ? 0.42 : 1;
  const brake = sharp > 1.25 && r.speed > 18 ? 1 : 0;
  const useItem = r.item !== null && r.itemLock <= 0 && Math.random() < tune.item * dt * 0.85;
  if (r.item === "spark" && r.speed > 8) return { throttle, brake, steer, drift: false, useItem: true };
  return { throttle, brake, steer, drift: false, useItem };
}

function integrate(race: Race, r: Racer, input: DriveInput, dt: number, bot: boolean) {
  if (r.itemLock > 0) r.itemLock -= dt;
  if (r.boost > 0) r.boost -= dt;
  const tune = TUNES[race.difficulty];
  const topMul = bot ? tune.speed : 1;
  const top = BASE_TOP * r.top * topMul * (r.boost > 0 ? 1.28 : 1);
  const turnRate = BASE_TURN * r.turn;

  if (r.spin > 0) {
    r.spin -= dt;
    r.yaw += dt * 7.5;
    r.speed *= Math.max(0, 1 - dt * 1.4);
  } else if (!r.finished) {
    const speedFactor = Math.min(1, Math.abs(r.speed) / 11);
    const reverse = r.speed >= -0.4 ? 1 : -1;
    const driftHeld = input.drift && input.steer !== 0 && r.speed > 9 && input.throttle > 0.4;
    if (driftHeld) {
      r.drift = Math.min(1, r.drift + dt / 1.05);
      r.speed -= dt * 5.5;
    } else if (r.drift > 0.42 && !input.drift) {
      r.boost = Math.max(r.boost, 0.38 + r.drift * 0.85);
      r.drift = 0;
    } else {
      r.drift = Math.max(0, r.drift - dt * 1.6);
    }
    const slide = driftHeld ? 1.28 : 1;
    r.yaw += input.steer * turnRate * (0.42 + 0.58 * speedFactor) * reverse * slide * dt;
    if (r.boost > 0) r.speed += dt * 36;
    else r.speed += input.throttle * BASE_ACCEL * r.accel * dt;
    r.speed -= input.brake * 38 * dt;
    const drag = 0.55 + (driftHeld ? 0.35 : 0);
    r.speed -= r.speed * drag * dt;
  } else {
    r.speed -= r.speed * 0.8 * dt;
  }

  if (r.speed > top) r.speed = top;
  if (r.speed < -8) r.speed = -8;

  const { fx, fz } = forwardOf(r.yaw);
  r.x += fx * r.speed * dt;
  r.z += fz * r.speed * dt;

  const course = courseById(race.courseId);
  const near = nearest(course, r.x, r.z, r.lapFrac);
  const lateral = (r.x - near.p.x) * near.p.rx + (r.z - near.p.z) * near.p.rz;
  if (Math.abs(lateral) > HALF) {
    const sign = Math.sign(lateral);
    const over = Math.abs(lateral) - HALF;
    r.x -= near.p.rx * sign * over;
    r.z -= near.p.rz * sign * over;
    r.speed *= 0.78;
    r.drift = 0;
  }
  if (near.dist2 > 26 * 26) {
    r.x = near.p.x;
    r.z = near.p.z;
    r.speed *= 0.4;
  }
  const prev = r.lapFrac;
  noteLap(r, prev, near.u, race.time);

  const onPad = course.boosts.some(([a, b]) => near.u > a && near.u < b) && Math.abs(lateral) < 4.2;
  if (onPad && r.speed > 6) r.boost = Math.max(r.boost, 0.55);

  if (input.useItem) spendItem(race, r);
}

export function stepRace(
  race: Race,
  dt: number,
  player: DriveInput,
  live: boolean,
  skipCountdown = false,
) {
  const step = Math.min(0.05, Math.max(0, dt));
  if (!live) return;
  if (skipCountdown) race.countdown = 0;
  if (race.countdown > 0) {
    race.countdown -= step;
    return;
  }
  race.time += step;

  for (const r of race.racers) {
    const input = r.isPlayer ? player : driveBot(race, r, step);
    integrate(race, r, input, step, !r.isPlayer);
  }

  for (const c of race.crates) {
    if (!c.alive) {
      c.timer -= step;
      if (c.timer <= 0) c.alive = true;
      continue;
    }
    const p = courseById(race.courseId).sample(c.u);
    for (const r of race.racers) {
      if (r.item || r.finished) continue;
      if ((r.x - p.x) ** 2 + (r.z - p.z) ** 2 < 3.1 * 3.1) {
        r.item = rollItem();
        c.alive = false;
        c.timer = 8;
        break;
      }
    }
  }

  for (const s of race.slicks) s.life -= step;
  race.slicks = race.slicks.filter((s) => s.life > 0);
  for (const s of race.slicks) {
    for (const r of race.racers) {
      if (r.id === s.owner || r.spin > 0) continue;
      if ((r.x - s.x) ** 2 + (r.z - s.z) ** 2 < 2.3 * 2.3) hitRacer(r);
    }
  }

  for (const k of race.seekers) {
    k.life -= step;
    const prev = k.u;
    k.u = wrap01(k.u + step * 0.28);
    if (k.u < prev) k.lap += 1;
    const p = courseById(race.courseId).sample(k.u);
    for (const r of race.racers) {
      if (r.id === k.owner || r.spin > 0) continue;
      const ahead = r.lap === k.lap || r.lap === k.lap + 1;
      if (!ahead) continue;
      if ((r.x - p.x) ** 2 + (r.z - p.z) ** 2 < 3.3 * 3.3) {
        hitRacer(r);
        k.life = 0;
        break;
      }
    }
  }
  race.seekers = race.seekers.filter((k) => k.life > 0);

  rank(race);
  const you = race.racers.find((r) => r.isPlayer);
  if (you?.finished) race.over = true;
}

export function playerOf(race: Race): Racer {
  return race.racers.find((r) => r.isPlayer) ?? race.racers[0];
}
