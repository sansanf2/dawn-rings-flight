// Dawn Rings — an original chase-view flight game in plain canvas.
// You fly a little seaplane over a sunrise island, thread twelve glowing rings, gather sun orbs
// for fuel, steer clear of storm balloons, and finish by bringing her down on the far runway.
// The world is a projected 3D course (curving island, fields, lighthouse, village, volcano,
// runways at both ends) drawn with 2D canvas shapes, so it runs offline with no assets at all.

import { SoundBank } from './audio.js';

const W = 1280, H = 720, FOCAL = 720;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W; canvas.height = H;
const statusEl = document.getElementById('status');
const sound = new SoundBank();

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
// Deterministic hash so the island looks the same on every run and in every screenshot.
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const courseX = (z) => Math.sin(z * 0.00068) * 190 + Math.sin(z * 0.00021 + 1.3) * 130;

const RING_COUNT = 12;
const RUNWAY_Z = 6450, RUNWAY_END = 6950, FINISH_Z = 7000;
const RUNWAY_X = courseX(6700);

function buildCourse() {
  const rings = [], orbs = [], balloons = [];
  for (let i = 0; i < RING_COUNT; i++) {
    const z = 520 + i * 485;
    rings.push({
      z, x: courseX(z) + Math.sin(i * 2.1) * 85,
      y: 118 + Math.sin(i * 1.7 + 0.6) * 58, r: 30 - Math.min(i, 8) * 0.7,
      state: 'open', // open | hit | missed
    });
    for (let j = 0; j < 3; j++) {
      const oz = z + 130 + j * 105;
      orbs.push({ z: oz, x: courseX(oz) + Math.sin(i * 3 + j * 1.4) * 70, y: 105 + Math.cos(i + j * 2) * 55, taken: false });
    }
    if (i >= 2) {
      const bz = z + 235;
      balloons.push({ z: bz, x: courseX(bz) + (i % 2 ? 95 : -95) + Math.sin(i * 5) * 40, y: 125 + Math.sin(i * 2.6) * 60, hue: i % 3, hit: false });
    }
  }
  return { rings, orbs, balloons };
}

const game = {
  screen: 'title', // title | play | over
  camera: 'chase', // chase | cockpit
  time: 0, score: 0, combo: 0, bestCombo: 0, ringsHit: 0, orbsGot: 0,
  fuel: 100, hull: 3, boost: 100, shake: 0, flash: 0, message: '', messageT: 0,
  result: null, paused: false, particles: [],
  plane: { z: 0, x: courseX(0), alt: 132, speed: 74, bank: 0, pitch: 0, vx: 0, vy: 0, throttle: 0.62 },
  camX: courseX(0), camAlt: 150,
  ...buildCourse(),
};

function reset() {
  Object.assign(game, {
    screen: 'play', time: 0, score: 0, combo: 0, bestCombo: 0, ringsHit: 0, orbsGot: 0,
    fuel: 100, hull: 3, boost: 100, shake: 0, flash: 0, message: 'THREAD THE GOLD RINGS', messageT: 2.4,
    result: null, paused: false, particles: [],
    plane: { z: 0, x: courseX(0), alt: 132, speed: 74, bank: 0, pitch: 0, vx: 0, vy: 0, throttle: 0.62 },
    camX: courseX(0), camAlt: 150, ...buildCourse(),
  });
  announce('Flight started. Thread the gold rings.');
}

function announce(text) { statusEl.textContent = text; }
function say(text, seconds = 1.6) { game.message = text; game.messageT = seconds; }

// ---- input ---------------------------------------------------------------------------------
const keys = new Set();
let pointer = null;
addEventListener('keydown', (e) => {
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' '].includes(e.key)) e.preventDefault();
  keys.add(e.key.toLowerCase());
  sound.start();
  if (e.key === 'Enter' && game.screen !== 'play') reset();
  if (e.key.toLowerCase() === 'r' && game.screen === 'over') reset();
  if (e.key.toLowerCase() === 'p' && game.screen === 'play') game.paused = !game.paused;
  if (e.key.toLowerCase() === 'm') { sound.muted = !sound.muted; say(sound.muted ? 'SOUND OFF' : 'SOUND ON', 0.9); }
  if (e.key.toLowerCase() === 'c') { game.camera = game.camera === 'chase' ? 'cockpit' : 'chase'; say(game.camera.toUpperCase() + ' CAMERA', 0.9); }
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointerdown', (e) => { sound.start(); pointer = pointerPos(e); if (game.screen !== 'play') reset(); });
canvas.addEventListener('pointermove', (e) => { if (pointer) pointer = pointerPos(e); });
addEventListener('pointerup', () => { pointer = null; });
function pointerPos(e) {
  const r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}

// ---- simulation ----------------------------------------------------------------------------
function step(dt) {
  const p = game.plane;
  game.time += dt;
  let bankIn = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0);
  let pitchIn = (keys.has('arrowup') ? 1 : 0) - (keys.has('arrowdown') ? 1 : 0);
  if (pointer && game.screen === 'play') {
    bankIn = clamp((pointer.x - W / 2) / 260, -1, 1);
    pitchIn = clamp((H * 0.46 - pointer.y) / 220, -1, 1);
  }
  p.bank = lerp(p.bank, bankIn, 1 - Math.pow(0.0015, dt));
  p.pitch = lerp(p.pitch, pitchIn, 1 - Math.pow(0.002, dt));
  if (keys.has('shift')) p.throttle = clamp(p.throttle + dt * 0.7, 0.15, 1);
  if (keys.has('control')) p.throttle = clamp(p.throttle - dt * 0.7, 0.15, 1);
  const boosting = keys.has(' ') && game.boost > 1 && game.screen === 'play';
  if (boosting) { game.boost = Math.max(0, game.boost - dt * 34); if (Math.random() < 0.1) sound.boost(); }
  else game.boost = Math.min(100, game.boost + dt * 7);

  const gust = p.z > 3200 ? Math.sin(game.time * 0.7 + p.z * 0.002) * 7 : 0;
  const targetSpeed = 42 + p.throttle * 58 + (boosting ? 34 : 0) - p.pitch * 9;
  p.speed = lerp(p.speed, targetSpeed, 1 - Math.pow(0.08, dt));
  p.vx = lerp(p.vx, p.bank * 62 + gust, 1 - Math.pow(0.01, dt));
  p.vy = lerp(p.vy, p.pitch * 34 - Math.abs(p.bank) * 5, 1 - Math.pow(0.01, dt));
  const prevZ = p.z;
  p.z += p.speed * dt;
  p.x += p.vx * dt;
  p.alt += p.vy * dt;
  if (p.alt > 330) { p.alt = 330; p.vy = Math.min(p.vy, 0); }
  if (p.alt < 13) {
    p.alt = 13;
    if (p.vy < -12 && game.screen === 'play') { damage('HARD CONTACT WITH THE SEA'); p.vy = 14; }
    else p.vy = Math.max(p.vy, 2);
  }
  game.camX = lerp(game.camX, p.x, 1 - Math.pow(0.02, dt));
  game.camAlt = lerp(game.camAlt, p.alt + 17, 1 - Math.pow(0.01, dt));
  game.fuel = Math.max(0, game.fuel - dt * (0.72 + (boosting ? 0.9 : 0)));
  game.shake = Math.max(0, game.shake - dt * 3);
  game.flash = Math.max(0, game.flash - dt * 2.4);
  game.messageT = Math.max(0, game.messageT - dt);

  if (game.screen === 'play') {
    for (const ring of game.rings) {
      if (ring.state === 'open' && prevZ < ring.z && p.z >= ring.z) {
        const d = Math.hypot(p.x - ring.x, p.alt - ring.y);
        if (d < ring.r) {
          ring.state = 'hit'; game.ringsHit++; game.combo++;
          game.bestCombo = Math.max(game.bestCombo, game.combo);
          const centre = 1 - d / ring.r;
          const points = Math.round((300 + centre * 500) * (1 + game.combo * 0.15));
          game.score += points; game.flash = 0.55;
          say(centre > 0.72 ? `DEAD CENTRE  +${points}` : `RING ${game.ringsHit}/${RING_COUNT}  +${points}`);
          sound.ring(game.combo); burst(ring.x, ring.y, ring.z, '#ffd23c');
          announce(`Ring ${game.ringsHit} of ${RING_COUNT}. Score ${game.score}.`);
        } else {
          ring.state = 'missed'; game.combo = 0; say('RING MISSED — KEEP FLYING'); sound.miss();
        }
      }
    }
    for (const orb of game.orbs) {
      if (!orb.taken && Math.abs(orb.z - p.z) < 16 && Math.hypot(p.x - orb.x, p.alt - orb.y) < 22) {
        orb.taken = true; game.orbsGot++; game.score += 120;
        game.fuel = Math.min(100, game.fuel + 7); game.boost = Math.min(100, game.boost + 18);
        sound.orb(); burst(orb.x, orb.y, orb.z, '#7df0ff');
      }
    }
    for (const b of game.balloons) {
      if (!b.hit && Math.abs(b.z - p.z) < 14 && Math.hypot(p.x - b.x, p.alt - b.y) < 24) {
        b.hit = true; damage('STORM BALLOON! HULL DAMAGED'); burst(b.x, b.y, b.z, '#ff6b5e');
      }
    }
    if (p.z > RUNWAY_Z - 700 && p.z < RUNWAY_Z && game.messageT <= 0) say('RUNWAY AHEAD — DESCEND AND FLARE', 2);
    if (game.fuel <= 0) finish(false, 'The tank ran dry over the bay. The sea was kind, this time.');
    else if (game.hull <= 0) finish(false, 'Too many knocks. She settled onto the water in one piece, mostly.');
    else if (p.z >= FINISH_Z) {
      const onLine = Math.abs(p.x - RUNWAY_X) < 34;
      if (p.alt < 34 && onLine) {
        const soft = p.alt < 22 && p.speed < 92;
        const bonus = soft ? 2500 : 1400;
        game.score += bonus + Math.round(game.fuel) * 12;
        finish(true, soft ? 'A greaser. The floats kissed the runway as the sun cleared the volcano.' : 'Down safe, with a bounce the village will talk about for a week.');
        sound.fanfare();
      } else finish(true, 'You crossed the far shore still flying. Pretty, but the runway was right there.');
    }
  }
  for (const q of game.particles) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy -= 26 * dt; }
  game.particles = game.particles.filter((q) => q.life > 0);
  sound.update(p.throttle, clamp((p.speed - 40) / 95, 0, 1), game.screen === 'play');
}

function damage(text) {
  game.hull--; game.shake = 1; game.combo = 0; say(text, 2); sound.thud(); sound.warning();
  announce(text);
}
function burst(x, y, z, color) {
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, s = 12 + Math.random() * 34;
    game.particles.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.7 + Math.random() * 0.5, color });
  }
}
function finish(won, text) {
  game.screen = 'over';
  const grade = !won ? '—' : game.ringsHit >= 11 ? 'S' : game.ringsHit >= 9 ? 'A' : game.ringsHit >= 7 ? 'B' : game.ringsHit >= 5 ? 'C' : 'D';
  game.result = { won, text, grade };
  announce(text);
}

// ---- projection ----------------------------------------------------------------------------
function projector() {
  const p = game.plane;
  const horizon = 318 + clamp(p.vy, -30, 30) * 1.15 + Math.abs(p.bank) * 8;
  return {
    horizon,
    scale: (dz) => FOCAL / Math.max(dz, 6),
    x: (x, dz) => W / 2 + (x - game.camX) * (FOCAL / Math.max(dz, 6)),
    y: (y, dz) => horizon + (game.camAlt - y) * (FOCAL / Math.max(dz, 6)),
  };
}
function poly(points, fill) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function circle(x, y, r, fill) { ctx.beginPath(); ctx.arc(x, y, Math.max(r, 0.1), 0, 7); ctx.fillStyle = fill; ctx.fill(); }

// ---- scenery -------------------------------------------------------------------------------
function drawSky(pr) {
  const p = game.plane;
  const sky = ctx.createLinearGradient(0, 0, 0, pr.horizon + 60);
  sky.addColorStop(0, '#1c2a5e'); sky.addColorStop(0.42, '#4a4a8a');
  sky.addColorStop(0.72, '#c65f7d'); sky.addColorStop(0.92, '#f59a5c'); sky.addColorStop(1, '#ffd98a');
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, pr.horizon + 2);
  // Fading stars up top.
  for (let i = 0; i < 90; i++) {
    const x = (hash(i * 3) * 1600 - (game.camX * 0.12) % 1600 + 1600) % 1600 - 160;
    const y = hash(i * 7) * 150;
    ctx.globalAlpha = (1 - y / 170) * (0.35 + hash(i) * 0.6);
    circle(x, y, hash(i * 11) > 0.9 ? 1.8 : 1, '#dfe8ff');
  }
  ctx.globalAlpha = 1;
  // The sun, low over the sea, drifting slowly as you turn.
  const sunX = W * 0.66 - clamp(game.camX - courseX(p.z), -300, 300) * 0.35 - p.bank * 26;
  const sunY = pr.horizon - 58;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 330);
  glow.addColorStop(0, 'rgba(255,236,180,.95)'); glow.addColorStop(0.18, 'rgba(255,190,110,.55)');
  glow.addColorStop(1, 'rgba(255,150,90,0)');
  ctx.fillStyle = glow; ctx.fillRect(sunX - 340, sunY - 340, 680, 680);
  circle(sunX, sunY, 46, '#ffe9b0'); circle(sunX, sunY, 38, '#fff3c8');
  // Volcano and headlands on the horizon.
  const par = (game.camX * 0.22) % 900;
  ctx.fillStyle = '#3a3568';
  ctx.beginPath(); ctx.moveTo(-100, pr.horizon + 2);
  for (let x = -100; x <= W + 100; x += 60) ctx.lineTo(x, pr.horizon - 14 - Math.abs(Math.sin((x + par) * 0.006)) * 46 - hash(Math.round((x + par) / 60)) * 18);
  ctx.lineTo(W + 100, pr.horizon + 2); ctx.closePath(); ctx.fill();
  const vx = W * 0.16 - par * 0.4;
  poly([[vx - 230, pr.horizon + 2], [vx - 42, pr.horizon - 148], [vx + 8, pr.horizon - 162], [vx + 52, pr.horizon - 146], [vx + 250, pr.horizon + 2]], '#2e2a5c');
  poly([[vx - 42, pr.horizon - 148], [vx + 8, pr.horizon - 162], [vx + 52, pr.horizon - 146], [vx + 22, pr.horizon - 128], [vx - 16, pr.horizon - 130]], '#f2c9a0');
  // Dawn clouds, lit from underneath.
  for (let i = 0; i < 16; i++) {
    const drift = ((hash(i * 13) * 1900 - game.camX * (0.25 + hash(i) * 0.3) - game.time * (2 + i % 4)) % 1900 + 1900) % 1900 - 300;
    const y = 36 + hash(i * 17) * 210, s = 0.55 + hash(i * 19) * 1.15;
    cloud(drift, y, s, i);
  }
}
function cloud(x, y, s, seed) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s * 0.62);
  const puffs = [[0, 0, 46], [42, 6, 34], [-44, 8, 32], [14, -14, 30], [-14, -10, 26]];
  ctx.fillStyle = 'rgba(90,76,140,.82)';
  for (const [px, py, r] of puffs) { ctx.beginPath(); ctx.arc(px, py + 7, r, 0, 7); ctx.fill(); }
  ctx.fillStyle = seed % 3 ? 'rgba(248,178,150,.92)' : 'rgba(255,205,170,.95)';
  for (const [px, py, r] of puffs) { ctx.beginPath(); ctx.arc(px, py, r * 0.94, 0, 7); ctx.fill(); }
  ctx.fillStyle = 'rgba(255,232,205,.9)';
  for (const [px, py, r] of puffs.slice(0, 3)) { ctx.beginPath(); ctx.arc(px - 6, py - 8, r * 0.55, 0, 7); ctx.fill(); }
  ctx.restore();
}

function drawSeaAndIsland(pr) {
  const p = game.plane;
  const sea = ctx.createLinearGradient(0, pr.horizon, 0, H);
  sea.addColorStop(0, '#e8906a'); sea.addColorStop(0.14, '#7a5f8e');
  sea.addColorStop(0.45, '#274a7d'); sea.addColorStop(1, '#12294f');
  ctx.fillStyle = sea; ctx.fillRect(0, pr.horizon, W, H - pr.horizon);
  // Sun glitter path and moving wavelets.
  const sunX = W * 0.66 - clamp(game.camX - courseX(p.z), -300, 300) * 0.35;
  for (let i = 0; i < 130; i++) {
    const dz = 40 + Math.pow(hash(i * 23 + Math.floor(p.z / 900)), 2) * 2600;
    const y = pr.y(0, dz);
    if (y < pr.horizon + 3 || y > H) continue;
    const spread = 30 + (y - pr.horizon) * 0.55;
    const x = sunX + (hash(i * 29) - 0.5) * spread * 2.4 + Math.sin(game.time * 2 + i) * 4;
    ctx.globalAlpha = 0.25 + hash(i) * 0.6;
    ctx.fillStyle = i % 4 ? '#ffd98a' : '#fff0c0';
    ctx.fillRect(x, y, 4 + (y - pr.horizon) * 0.09 * hash(i * 31), 1.6);
  }
  ctx.globalAlpha = 1;

  // Island strips, far to near: sand rim, then field patches in dawn colours.
  const SEG = 46, VIEW = 3000;
  const first = Math.floor((p.z + VIEW) / SEG), last = Math.max(0, Math.floor((p.z - 30) / SEG));
  const fieldColors = ['#2e6b4f', '#35754f', '#47855a', '#6d9a55', '#8fa653', '#c2a15c', '#275e4a', '#3f7d63'];
  for (let i = first; i >= last; i--) {
    const z1 = i * SEG, z2 = z1 + SEG;
    const d1 = z1 - p.z, d2 = z2 - p.z;
    if (d2 < 8) continue;
    const half = (z) => 330 + Math.sin(z * 0.0011 + 2) * 120 + Math.sin(z * 0.004) * 36;
    const c1 = courseX(z1), c2 = courseX(z2);
    const y1 = pr.y(0, Math.max(d1, 8)), y2 = pr.y(0, d2);
    if (y2 < pr.horizon - 4 && y1 < pr.horizon - 4) continue;
    // Foam then sand.
    poly([[pr.x(c1 - half(z1) - 26, Math.max(d1, 8)), y1], [pr.x(c1 + half(z1) + 26, Math.max(d1, 8)), y1],
          [pr.x(c2 + half(z2) + 26, d2), y2], [pr.x(c2 - half(z2) - 26, d2), y2]], 'rgba(255,240,220,.75)');
    poly([[pr.x(c1 - half(z1), Math.max(d1, 8)), y1], [pr.x(c1 + half(z1), Math.max(d1, 8)), y1],
          [pr.x(c2 + half(z2), d2), y2], [pr.x(c2 - half(z2), d2), y2]], '#d9b47c');
    // Fields: six lateral patches, colours fixed per patch so they read as farmland.
    const patches = 6;
    for (let j = 0; j < patches; j++) {
      const f0 = -0.9 + j * (1.8 / patches), f1 = f0 + 1.8 / patches;
      const shade = fieldColors[Math.floor(hash(i * 7.3 + j * 13.7 + Math.floor(i / 5) * 3.1) * fieldColors.length)];
      poly([[pr.x(c1 + half(z1) * f0, Math.max(d1, 8)), y1], [pr.x(c1 + half(z1) * f1, Math.max(d1, 8)), y1],
            [pr.x(c2 + half(z2) * f1, d2), y2], [pr.x(c2 + half(z2) * f0, d2), y2]], shade);
    }
    // A coast road hugging the course, with a pale centre line.
    const road = 9;
    poly([[pr.x(c1 - 120 - road, Math.max(d1, 8)), y1], [pr.x(c1 - 120 + road, Math.max(d1, 8)), y1],
          [pr.x(c2 - 120 + road, d2), y2], [pr.x(c2 - 120 - road, d2), y2]], '#5a5566');
    if (i % 2 === 0) poly([[pr.x(c1 - 121, Math.max(d1, 8)), y1], [pr.x(c1 - 119, Math.max(d1, 8)), y1],
          [pr.x(c2 - 119, d2), y2], [pr.x(c2 - 121, d2), y2]], '#e8dcc0');
  }
  drawRunway(pr, courseX(160), -80, 420, '07');
  drawRunway(pr, RUNWAY_X, RUNWAY_Z, RUNWAY_END, '25');
}

function drawRunway(pr, cx, zA, zB, number) {
  const p = game.plane;
  const SEG = 40;
  for (let z = zB; z > zA; z -= SEG) {
    const z1 = z - SEG, d1 = z1 - p.z, d2 = z - p.z;
    if (d2 < 8 || d1 > 3200) continue;
    const a = Math.max(d1, 8);
    const y1 = pr.y(0, a), y2 = pr.y(0, d2);
    poly([[pr.x(cx - 24, a), y1], [pr.x(cx + 24, a), y1], [pr.x(cx + 24, d2), y2], [pr.x(cx - 24, d2), y2]], '#33343e');
    poly([[pr.x(cx - 24, a), y1], [pr.x(cx - 21.5, a), y1], [pr.x(cx - 21.5, d2), y2], [pr.x(cx - 24, d2), y2]], '#e8e4da');
    poly([[pr.x(cx + 21.5, a), y1], [pr.x(cx + 24, a), y1], [pr.x(cx + 24, d2), y2], [pr.x(cx + 21.5, d2), y2]], '#e8e4da');
    if (Math.floor(z / SEG) % 2 === 0)
      poly([[pr.x(cx - 1.4, a), y1], [pr.x(cx + 1.4, a), y1], [pr.x(cx + 1.4, d2), y2], [pr.x(cx - 1.4, d2), y2]], '#f4efe2');
    // Edge lights, still lit at dawn.
    for (const side of [-28, 28]) {
      const lx = pr.x(cx + side, d2), ly = pr.y(1.5, d2), r = clamp(pr.scale(d2) * 1.4, 0.6, 5);
      circle(lx, ly, r * 2.6, 'rgba(255,200,90,.28)'); circle(lx, ly, r, '#ffd98a');
    }
  }
  // Threshold stripes and runway number at the near end.
  const d = zA + 60 - p.z;
  if (d > 20 && d < 1600) {
    const s = pr.scale(d);
    ctx.save();
    ctx.translate(pr.x(cx, d), pr.y(0, d));
    ctx.scale(s, s * 0.32);
    ctx.fillStyle = 'rgba(244,239,226,.92)';
    ctx.font = '700 34px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(number, 0, 30);
    ctx.restore();
  }
}

// Billboards: trees, houses, lighthouse, hills — sorted with the gameplay objects.
function sceneryItems() {
  const p = game.plane, items = [];
  const from = Math.floor((p.z - 40) / 46), to = Math.floor((p.z + 2900) / 46);
  for (let i = from; i <= to; i++) {
    const z = i * 46 + hash(i * 3.7) * 30;
    for (let j = 0; j < 3; j++) {
      const side = hash(i * 9 + j * 4) > 0.5 ? 1 : -1;
      const x = courseX(z) + side * (70 + hash(i + j * 31) * 250);
      if (Math.abs(x - RUNWAY_X) < 60 && z > RUNWAY_Z - 150 && z < RUNWAY_END + 100) continue;
      items.push({ kind: 'tree', z: z + j * 13, x, s: 0.8 + hash(i * 5 + j) * 0.9, pine: hash(i + j) > 0.45 });
    }
    if (i % 17 === 6) items.push({ kind: 'house', z, x: courseX(z) - 165 - hash(i) * 60, s: 1, seed: i });
    if (i % 23 === 11) items.push({ kind: 'house', z: z + 20, x: courseX(z) + 180 + hash(i * 2) * 70, s: 1, seed: i * 3 });
    if (i % 31 === 9) items.push({ kind: 'hill', z, x: courseX(z) + (i % 62 < 31 ? -330 : 340), s: 1 + hash(i) * 0.8 });
  }
  items.push({ kind: 'lighthouse', z: 2650, x: courseX(2650) + 355, s: 1 });
  items.push({ kind: 'lighthouse', z: 6100, x: courseX(6100) - 370, s: 1 });
  items.push({ kind: 'windmill', z: 1500, x: courseX(1500) - 250, s: 1 });
  items.push({ kind: 'windmill', z: 4400, x: courseX(4400) + 265, s: 1 });
  return items.filter((it) => it.z - p.z > 12 && it.z - p.z < 3000);
}

function drawTree(x, y, s, pine) {
  ctx.fillStyle = 'rgba(20,30,40,.35)';
  ctx.beginPath(); ctx.ellipse(x + s * 6, y, s * 16, s * 4, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#4a3527'; ctx.fillRect(x - s * 2, y - s * 16, s * 4, s * 16);
  if (pine) {
    const greens = ['#1d4d3a', '#256048', '#2f7355'];
    for (let i = 0; i < 3; i++) {
      const w = s * (24 - i * 6), top = y - s * (34 + i * 17), base = y - s * (12 + i * 15);
      poly([[x - w, base], [x + w, base], [x, top]], greens[i]);
      poly([[x, base], [x + w, base], [x, top]], 'rgba(255,180,110,.20)');
    }
  } else {
    circle(x, y - s * 30, s * 21, '#27604a');
    circle(x - s * 13, y - s * 22, s * 14, '#2f7355');
    circle(x + s * 12, y - s * 24, s * 15, '#357c58');
    circle(x + s * 7, y - s * 36, s * 10, 'rgba(255,190,120,.45)');
  }
}
function drawHouse(x, y, s, seed) {
  const walls = ['#e8d9c2', '#dcc7a8', '#cfe0e2', '#e6c4b2'][Math.floor(hash(seed) * 4)];
  const roof = ['#a34a3a', '#7d4a52', '#4d5a7a'][Math.floor(hash(seed * 3) * 3)];
  ctx.fillStyle = 'rgba(20,30,40,.35)';
  ctx.beginPath(); ctx.ellipse(x + s * 8, y, s * 30, s * 6, 0, 0, 7); ctx.fill();
  ctx.fillStyle = walls; ctx.fillRect(x - s * 24, y - s * 26, s * 48, s * 26);
  poly([[x - s * 29, y - s * 26], [x + s * 29, y - s * 26], [x + s * 12, y - s * 44], [x - s * 12, y - s * 44]], roof);
  poly([[x, y - s * 26], [x + s * 29, y - s * 26], [x + s * 12, y - s * 44], [x, y - s * 44]], 'rgba(255,180,110,.25)');
  ctx.fillStyle = '#ffd98a';
  ctx.fillRect(x - s * 16, y - s * 19, s * 8, s * 9);
  ctx.fillRect(x + s * 8, y - s * 19, s * 8, s * 9);
  ctx.fillStyle = '#5a4636'; ctx.fillRect(x - s * 4, y - s * 17, s * 8, s * 17);
}
function drawLighthouse(x, y, s) {
  ctx.fillStyle = 'rgba(20,30,40,.4)';
  ctx.beginPath(); ctx.ellipse(x + s * 10, y, s * 26, s * 6, 0, 0, 7); ctx.fill();
  for (let i = 0; i < 5; i++) {
    const w0 = s * (17 - i * 1.6), w1 = s * (17 - (i + 1) * 1.6);
    const y0 = y - i * s * 24, y1 = y - (i + 1) * s * 24;
    poly([[x - w0, y0], [x + w0, y0], [x + w1, y1], [x - w1, y1]], i % 2 ? '#c8453a' : '#f0e6d8');
  }
  ctx.fillStyle = '#2c2c38'; ctx.fillRect(x - s * 13, y - s * 138, s * 26, s * 18);
  const sweep = Math.sin(game.time * 0.9) ;
  ctx.save(); ctx.globalAlpha = 0.34 + Math.abs(sweep) * 0.3;
  poly([[x, y - s * 130], [x + sweep * s * 320, y - s * 96], [x + sweep * s * 320, y - s * 168]], '#ffe9a8');
  ctx.restore();
  circle(x, y - s * 129, s * 7, '#ffe9a8');
  poly([[x - s * 15, y - s * 138], [x + s * 15, y - s * 138], [x, y - s * 160]], '#2c2c38');
}
function drawWindmill(x, y, s) {
  ctx.fillStyle = '#e3d7c4';
  poly([[x - s * 15, y], [x + s * 15, y], [x + s * 8, y - s * 72], [x - s * 8, y - s * 72]], '#e3d7c4');
  poly([[x - s * 12, y - s * 72], [x + s * 12, y - s * 72], [x, y - s * 90]], '#6b4a3a');
  ctx.save(); ctx.translate(x, y - s * 78); ctx.rotate(game.time * 0.8);
  ctx.fillStyle = 'rgba(240,230,215,.92)';
  for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 2); ctx.fillRect(s * 2, -s * 52, s * 9, s * 48); }
  ctx.restore();
  circle(x, y - s * 78, s * 5, '#4a3527');
}
function drawHill(x, y, s) {
  poly([[x - s * 150, y], [x - s * 30, y - s * 92], [x + s * 26, y - s * 104], [x + s * 160, y]], '#2a5c4c');
  poly([[x + s * 26, y - s * 104], [x + s * 160, y], [x + s * 30, y]], 'rgba(255,180,110,.22)');
  poly([[x - s * 30, y - s * 92], [x + s * 26, y - s * 104], [x + s * 40, y - s * 84], [x - s * 6, y - s * 78]], '#3d7a5e');
}

function drawRing(pr, ring, isNext) {
  const dz = ring.z - game.plane.z;
  const x = pr.x(ring.x, dz), y = pr.y(ring.y, dz), s = pr.scale(dz);
  const r = ring.r * s;
  if (r < 2) return;
  const pulse = isNext ? 1 + Math.sin(game.time * 5) * 0.035 : 1;
  const colors = ring.state === 'hit' ? ['rgba(90,255,190,.25)', '#4fe8a8']
    : ring.state === 'missed' ? ['rgba(150,150,170,.12)', 'rgba(170,170,190,.55)']
    : isNext ? ['rgba(255,210,60,.30)', '#ffd23c'] : ['rgba(255,170,80,.16)', 'rgba(255,190,100,.8)'];
  ctx.save();
  ctx.lineWidth = clamp(r * 0.30, 1, 30); ctx.strokeStyle = colors[0];
  ctx.beginPath(); ctx.arc(x, y, r * pulse, 0, 7); ctx.stroke();
  ctx.lineWidth = clamp(r * 0.11, 1, 11); ctx.strokeStyle = colors[1];
  ctx.beginPath(); ctx.arc(x, y, r * pulse, 0, 7); ctx.stroke();
  ctx.lineWidth = clamp(r * 0.035, 0.6, 4); ctx.strokeStyle = 'rgba(255,250,230,.95)';
  ctx.beginPath(); ctx.arc(x, y, r * pulse, 0, 7); ctx.stroke();
  // Lit studs around the rim, and a soft centre glow on the next ring.
  if (r > 14) {
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2 + game.time * (isNext ? 0.7 : 0.15);
      circle(x + Math.cos(a) * r * pulse, y + Math.sin(a) * r * pulse, clamp(r * 0.055, 1, 5),
        ring.state === 'open' && i % 2 ? '#fff0c0' : colors[1]);
    }
  }
  if (isNext && r > 20) {
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(255,225,150,.20)'); g.addColorStop(1, 'rgba(255,225,150,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  }
  ctx.restore();
}
function drawOrb(pr, orb) {
  const dz = orb.z - game.plane.z;
  const x = pr.x(orb.x, dz), y = pr.y(orb.y + Math.sin(game.time * 2.4 + orb.z) * 3, dz);
  const r = clamp(5.5 * pr.scale(dz), 1, 30);
  circle(x, y, r * 2.5, 'rgba(90,220,255,.18)');
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
  g.addColorStop(0, '#eaffff'); g.addColorStop(0.5, '#7df0ff'); g.addColorStop(1, '#1d7fd0');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
}
function drawBalloon(pr, b) {
  const dz = b.z - game.plane.z;
  const x = pr.x(b.x + Math.sin(game.time * 0.6 + b.z) * 6, dz);
  const y = pr.y(b.y + Math.sin(game.time * 0.9 + b.z * 0.1) * 5, dz);
  const s = pr.scale(dz);
  const r = 17 * s;
  if (r < 2) return;
  const stripes = [['#c8453a', '#f0e6d8'], ['#4d5a9a', '#e8d9a8'], ['#7a3a6e', '#f0c8a8']][b.hue];
  ctx.save();
  ctx.beginPath(); ctx.ellipse(x, y, r, r * 1.14, 0, 0, 7); ctx.clip();
  ctx.fillStyle = stripes[1]; ctx.fillRect(x - r, y - r * 1.2, r * 2, r * 2.4);
  ctx.fillStyle = stripes[0];
  for (let i = -3; i <= 3; i += 2) ctx.fillRect(x + i * r * 0.30 - r * 0.15, y - r * 1.2, r * 0.30, r * 2.4);
  const shade = ctx.createLinearGradient(x - r, 0, x + r, 0);
  shade.addColorStop(0, 'rgba(20,16,50,.55)'); shade.addColorStop(0.55, 'rgba(20,16,50,0)');
  shade.addColorStop(1, 'rgba(255,190,120,.35)');
  ctx.fillStyle = shade; ctx.fillRect(x - r, y - r * 1.2, r * 2, r * 2.4);
  ctx.restore();
  ctx.strokeStyle = 'rgba(40,32,40,.8)'; ctx.lineWidth = clamp(s * 0.5, 0.5, 2);
  for (const side of [-0.45, 0.45]) {
    ctx.beginPath(); ctx.moveTo(x + side * r, y + r * 1.02); ctx.lineTo(x + side * r * 0.5, y + r * 1.55); ctx.stroke();
  }
  ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x - r * 0.34, y + r * 1.52, r * 0.68, r * 0.42);
  ctx.fillStyle = 'rgba(255,200,130,.5)'; ctx.fillRect(x - r * 0.34, y + r * 1.52, r * 0.68, r * 0.08);
}

// ---- the seaplane --------------------------------------------------------------------------
function drawPlane() {
  const p = game.plane;
  const px = W / 2 + clamp((p.x - game.camX) * 5.2, -190, 190);
  const py = 478 - clamp(p.vy, -34, 34) * 1.6 + Math.sin(game.time * 7) * 2.2;
  const bank = p.bank * 0.62;
  const boost = keys.has(' ') && game.boost > 1 && game.screen === 'play';
  ctx.save(); ctx.translate(px, py); ctx.rotate(bank);
  const lift = 1 + Math.abs(p.pitch) * 0.04;
  ctx.scale(1.12, 1.12 * lift);

  // Contrails from the wingtips when she is working hard.
  if (Math.abs(p.bank) > 0.35 || boost) {
    ctx.strokeStyle = 'rgba(255,240,230,.5)'; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.lineWidth = 5; ctx.beginPath();
      ctx.moveTo(side * 178, 6);
      ctx.quadraticCurveTo(side * 196, 66, side * 172 - p.bank * 40, 138); ctx.stroke();
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.stroke();
      ctx.strokeStyle = 'rgba(255,240,230,.5)';
    }
  }
  // Main wing, cream over teal with dawn light on the right.
  const wing = (side) => {
    const g = ctx.createLinearGradient(0, -22, 0, 26);
    g.addColorStop(0, '#f6ead2'); g.addColorStop(0.55, '#e2cfa8'); g.addColorStop(1, '#9a7d5e');
    poly([[side * 18, -16], [side * 186, 2], [side * 192, 14], [side * 176, 24], [side * 20, 20]], g);
    poly([[side * 128, -6], [side * 186, 2], [side * 192, 14], [side * 176, 24], [side * 128, 18]], '#c8453a');
    poly([[side * 128, -6], [side * 140, -4], [side * 140, 19], [side * 128, 18]], '#f6ead2');
    ctx.strokeStyle = 'rgba(70,52,40,.45)'; ctx.lineWidth = 1.4;
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(side * (30 + i * 24), -13 + i * 2.6);
      ctx.lineTo(side * (30 + i * 24), 19 + i * 0.6); ctx.stroke();
    }
    // Aileron, deflected with the bank.
    const defl = -p.bank * side * 12;
    poly([[side * 96, 17], [side * 172, 23], [side * 170, 30 + defl], [side * 96, 25 + defl * 0.5]], '#b89a72');
    circle(side * 190, 10, 5, side < 0 ? '#ff5a4a' : '#4aff9a');
    circle(side * 190, 10, 11, side < 0 ? 'rgba(255,90,74,.3)' : 'rgba(74,255,154,.3)');
  };
  wing(-1); wing(1);
  // Floats and struts.
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#3d4654'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(side * 26, 34); ctx.lineTo(side * 62, 78); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 10, 52); ctx.lineTo(side * 62, 78); ctx.stroke();
    const fg = ctx.createLinearGradient(0, 70, 0, 102);
    fg.addColorStop(0, '#2e7d8c'); fg.addColorStop(0.5, '#1d5a6b'); fg.addColorStop(1, '#123a47');
    ctx.fillStyle = fg;
    ctx.beginPath();
    ctx.ellipse(side * 64, 88, 17, 30, side * 0.10, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,210,160,.55)';
    ctx.beginPath(); ctx.ellipse(side * 58, 74, 6, 16, side * 0.10, 0, 7); ctx.fill();
  }
  // Fuselage, seen from behind and slightly above.
  const body = ctx.createLinearGradient(-46, 0, 46, 0);
  body.addColorStop(0, '#7a6a72'); body.addColorStop(0.28, '#e8d8bc');
  body.addColorStop(0.55, '#f8efdc'); body.addColorStop(0.82, '#d9b98e'); body.addColorStop(1, '#8a6a58');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(0, -96);
  ctx.bezierCurveTo(30, -92, 44, -58, 42, -8);
  ctx.bezierCurveTo(40, 44, 26, 92, 8, 122);
  ctx.lineTo(-8, 122);
  ctx.bezierCurveTo(-26, 92, -40, 44, -42, -8);
  ctx.bezierCurveTo(-44, -58, -30, -92, 0, -96);
  ctx.fill();
  // Teal cheatline and red tail band.
  ctx.save(); ctx.clip();
  ctx.fillStyle = '#1d6b7d'; ctx.fillRect(-46, 18, 92, 15);
  ctx.fillStyle = '#c8453a'; ctx.fillRect(-46, 33, 92, 5);
  ctx.fillStyle = 'rgba(70,52,40,.35)';
  for (let y = -70; y < 120; y += 22) ctx.fillRect(-46, y, 92, 1.4);
  ctx.restore();
  // Canopy with the pilot's silhouette and a dawn reflection.
  const glass = ctx.createLinearGradient(-24, -88, 24, -30);
  glass.addColorStop(0, '#2c3a66'); glass.addColorStop(0.5, '#5a6fa8'); glass.addColorStop(1, '#f0a878');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.moveTo(0, -90);
  ctx.bezierCurveTo(22, -88, 28, -66, 26, -40);
  ctx.bezierCurveTo(24, -22, 12, -14, 0, -14);
  ctx.bezierCurveTo(-12, -14, -24, -22, -26, -40);
  ctx.bezierCurveTo(-28, -66, -22, -88, 0, -90);
  ctx.fill();
  circle(0, -46, 11, 'rgba(24,20,36,.92)');           // helmet
  ctx.fillStyle = 'rgba(24,20,36,.92)';
  ctx.beginPath(); ctx.ellipse(0, -26, 15, 10, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#e8d8bc'; ctx.fillRect(-11, -52, 22, 4); // goggle strap
  ctx.fillStyle = 'rgba(255,240,215,.75)';
  ctx.beginPath(); ctx.ellipse(11, -66, 5, 17, 0.35, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(30,28,44,.8)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(0, -90); ctx.lineTo(0, -15); ctx.stroke();
  // Engine cowling ahead of the canopy and the blurred propeller disc.
  ctx.fillStyle = '#c8453a';
  ctx.beginPath(); ctx.ellipse(0, -98, 21, 13, 0, 0, 7); ctx.fill();
  ctx.save(); ctx.translate(0, -104); ctx.scale(1, 0.30);
  const disc = ctx.createRadialGradient(0, 0, 6, 0, 0, 92);
  disc.addColorStop(0, 'rgba(40,36,50,.10)'); disc.addColorStop(0.8, 'rgba(40,36,50,.30)');
  disc.addColorStop(0.96, 'rgba(255,220,170,.35)'); disc.addColorStop(1, 'rgba(40,36,50,0)');
  ctx.fillStyle = disc; ctx.beginPath(); ctx.arc(0, 0, 92, 0, 7); ctx.fill();
  ctx.rotate(game.time * 34);
  ctx.fillStyle = 'rgba(36,30,42,.55)';
  for (let i = 0; i < 3; i++) { ctx.rotate(Math.PI * 2 / 3); ctx.beginPath(); ctx.ellipse(0, -52, 7, 46, 0, 0, 7); ctx.fill(); }
  ctx.restore();
  circle(0, -104, 8, '#2c2c38'); circle(0, -104, 4, '#c8ccd8');
  // Tailplane and fin, rudder kicked with the turn.
  for (const side of [-1, 1]) {
    poly([[side * 6, 104], [side * 78, 116], [side * 80, 126], [side * 70, 132], [side * 8, 124]], '#e2cfa8');
    poly([[side * 56, 112], [side * 78, 116], [side * 80, 126], [side * 70, 132], [side * 56, 126]], '#c8453a');
  }
  const rud = p.bank * 10;
  poly([[-5, 66], [7, 58], [10 + rud, 104], [8 + rud, 130], [-7, 128]], '#c8453a');
  poly([[0, 62], [7, 58], [10 + rud, 104], [8 + rud, 130], [0, 128]], 'rgba(255,190,130,.35)');
  ctx.fillStyle = '#f6ead2'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('07', 2 + rud * 0.5, 96);
  circle(0, 132, 4, '#ffffff'); circle(0, 132, 10, 'rgba(255,255,255,.35)');
  if (boost) {
    const fl = 46 + Math.sin(game.time * 40) * 14;
    const fg2 = ctx.createLinearGradient(0, 96, 0, 96 + fl + 60);
    fg2.addColorStop(0, 'rgba(160,230,255,.9)'); fg2.addColorStop(0.4, 'rgba(90,160,255,.55)'); fg2.addColorStop(1, 'rgba(90,160,255,0)');
    poly([[-13, 100], [13, 100], [0, 110 + fl + 60]], fg2);
  }
  ctx.restore();
  return { px, py };
}

function drawCockpit() {
  // Frame, glareshield and a lit panel; the world still shows through the windscreen.
  ctx.fillStyle = '#171a26';
  poly([[0, 0], [W, 0], [W, 54], [1010, 120], [270, 120], [0, 54]], '#171a26');
  poly([[0, 40], [270, 120], [196, H], [0, H]], '#1d2130');
  poly([[W, 40], [1010, 120], [1084, H], [W, H]], '#1d2130');
  const panel = ctx.createLinearGradient(0, 470, 0, H);
  panel.addColorStop(0, '#2a2f42'); panel.addColorStop(0.12, '#1c2030'); panel.addColorStop(1, '#12141f');
  ctx.fillStyle = panel;
  ctx.beginPath();
  ctx.moveTo(150, H); ctx.lineTo(190, 512);
  ctx.quadraticCurveTo(W / 2, 452, W - 190, 512);
  ctx.lineTo(W - 150, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,190,130,.20)';
  ctx.beginPath();
  ctx.moveTo(190, 512); ctx.quadraticCurveTo(W / 2, 452, W - 190, 512);
  ctx.lineTo(W - 196, 528); ctx.quadraticCurveTo(W / 2, 470, 196, 528); ctx.closePath(); ctx.fill();
  const p = game.plane;
  gauge(392, 612, 62, (p.speed * 1.94 - 60) / 220, 'KNOTS', Math.round(p.speed * 1.94));
  attitude(W / 2, 606, 74);
  gauge(888, 612, 62, p.alt * 3.28 / 1200, 'FEET', Math.round(p.alt * 3.28));
  gauge(560, 664, 40, p.throttle, 'THR', Math.round(p.throttle * 100));
  gauge(720, 664, 40, game.fuel / 100, 'FUEL', Math.round(game.fuel));
  // Yoke, turning with the bank.
  ctx.save(); ctx.translate(W / 2, 726); ctx.rotate(p.bank * 0.7);
  ctx.strokeStyle = '#0e1018'; ctx.lineWidth = 17; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-96, -34); ctx.quadraticCurveTo(-40, 6, 0, 2); ctx.quadraticCurveTo(40, 6, 96, -34); ctx.stroke();
  ctx.strokeStyle = '#343a50'; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(-96, -38); ctx.quadraticCurveTo(-40, 2, 0, -2); ctx.quadraticCurveTo(40, 2, 96, -38); ctx.stroke();
  circle(0, 2, 19, '#232838'); circle(0, 2, 9, '#c8453a');
  ctx.restore();
}
function gauge(x, y, r, value01, label, readout) {
  circle(x, y, r + 6, '#0c0e16');
  const g = ctx.createRadialGradient(x, y - r * 0.3, 4, x, y, r);
  g.addColorStop(0, '#2c3350'); g.addColorStop(1, '#141826');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.85)';
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.78 + i / 10 * Math.PI * 1.44;
    ctx.lineWidth = i % 5 ? 1.6 : 3;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92); ctx.stroke();
  }
  const a = Math.PI * 0.78 + clamp(value01, 0, 1) * Math.PI * 1.44;
  ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82); ctx.stroke();
  circle(x, y, r * 0.13, '#c8ccd8');
  ctx.fillStyle = '#ffe2b0'; ctx.textAlign = 'center';
  ctx.font = `700 ${Math.round(r * 0.30)}px system-ui, sans-serif`;
  ctx.fillText(String(readout), x, y + r * 0.58);
  ctx.font = `600 ${Math.round(r * 0.19)}px system-ui, sans-serif`; ctx.fillStyle = '#9fb0d8';
  ctx.fillText(label, x, y + r * 0.82);
}
function attitude(x, y, r) {
  const p = game.plane;
  circle(x, y, r + 6, '#0c0e16');
  ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.clip();
  ctx.translate(x, y); ctx.rotate(-p.bank * 0.62); ctx.translate(0, clamp(p.vy, -34, 34) * 0.9);
  ctx.fillStyle = '#3d6fb8'; ctx.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 1.6);
  ctx.fillStyle = '#7a5638'; ctx.fillRect(-r * 1.6, 0, r * 3.2, r * 1.6);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-r * 1.6, -1.5, r * 3.2, 3);
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  for (const d of [-36, -18, 18, 36]) ctx.fillRect(-16, d - 1, 32, 2);
  ctx.restore();
  ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x - 42, y); ctx.lineTo(x - 13, y); ctx.lineTo(x - 13, y + 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 42, y); ctx.lineTo(x + 13, y); ctx.lineTo(x + 13, y + 8); ctx.stroke();
  circle(x, y, 4.5, '#ffd23c');
}

// ---- HUD -----------------------------------------------------------------------------------
function heading() {
  // The course runs roughly north-east; banking swings the nose a little either way.
  const p = game.plane;
  const curve = Math.atan2(courseX(p.z + 300) - courseX(p.z), 300) * 180 / Math.PI;
  return (42 + curve + p.bank * 16 + 360) % 360;
}
function tape(x, y, h, value, step, fmt, label, color) {
  ctx.save();
  ctx.fillStyle = 'rgba(10,16,34,.58)';
  ctx.beginPath(); ctx.roundRect(x - 46, y - h / 2, 92, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,255,.35)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(x - 46, y - h / 2, 92, h, 12); ctx.clip();
  ctx.textAlign = 'center';
  const pxPer = 34 / step;
  const first = Math.floor((value - h / 2 / pxPer) / step) * step;
  for (let v = first; v < value + h / 2 / pxPer + step; v += step) {
    if (v < 0) continue;
    const yy = y - (v - value) * pxPer;
    ctx.strokeStyle = 'rgba(200,230,255,.75)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(x - 40, yy); ctx.lineTo(x - 24, yy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 24, yy); ctx.lineTo(x + 40, yy); ctx.stroke();
    ctx.fillStyle = 'rgba(220,238,255,.92)'; ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(fmt(v), x, yy + 5);
  }
  ctx.restore();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x - 44, y - 19, 88, 38, 8); ctx.fill();
  ctx.fillStyle = '#0c1428'; ctx.textAlign = 'center';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(fmt(Math.round(value)), x, y + 8);
  ctx.fillStyle = 'rgba(200,225,255,.95)'; ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText(label, x, y - h / 2 - 9);
}
function drawHUD() {
  const p = game.plane;
  // Compass tape across the top.
  const hdg = heading();
  ctx.save();
  ctx.fillStyle = 'rgba(10,16,34,.58)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 230, 14, 460, 46, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(160,220,255,.35)'; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(W / 2 - 230, 14, 460, 46, 12); ctx.clip();
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  ctx.textAlign = 'center';
  for (let d = Math.floor((hdg - 70) / 15) * 15; d <= hdg + 70; d += 15) {
    const dd = ((d % 360) + 360) % 360;
    const x = W / 2 + (d - hdg) * 3.1;
    ctx.strokeStyle = 'rgba(200,230,255,.8)'; ctx.lineWidth = dd % 45 ? 1.2 : 2.4;
    ctx.beginPath(); ctx.moveTo(x, 46); ctx.lineTo(x, dd % 45 ? 54 : 58); ctx.stroke();
    ctx.fillStyle = names[dd] ? '#ffd23c' : 'rgba(220,238,255,.9)';
    ctx.font = names[dd] ? '800 17px system-ui, sans-serif' : '600 13px system-ui, sans-serif';
    if (names[dd] || dd % 30 === 0) ctx.fillText(names[dd] || String(dd / 10).padStart(2, '0'), x, 40);
  }
  ctx.restore();
  poly([[W / 2 - 9, 10], [W / 2 + 9, 10], [W / 2, 24]], '#ffd23c');
  ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.font = '800 15px system-ui, sans-serif';
  ctx.fillText(`${String(Math.round(hdg)).padStart(3, '0')}°`, W / 2, 80);

  tape(74, 330, 300, p.speed * 1.94, 20, (v) => String(Math.round(v)), 'AIRSPEED KT', '#7df0ff');
  tape(W - 74, 330, 300, p.alt * 3.28, 100, (v) => String(Math.round(v)), 'ALTITUDE FT', '#ffd23c');

  // Score block, top left under nothing else; rings and combo read at a glance.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(10,16,34,.55)';
  ctx.beginPath(); ctx.roundRect(18, 16, 252, 92, 14); ctx.fill();
  ctx.fillStyle = '#9fb8e0'; ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('SCORE', 36, 40);
  ctx.fillStyle = '#ffffff'; ctx.font = '800 34px system-ui, sans-serif';
  ctx.fillText(game.score.toLocaleString('en-US'), 36, 76);
  ctx.font = '700 15px system-ui, sans-serif'; ctx.fillStyle = '#ffd23c';
  ctx.fillText(`◎ ${game.ringsHit}/${RING_COUNT}`, 36, 100);
  ctx.fillStyle = '#7df0ff'; ctx.fillText(`✦ ${game.orbsGot}`, 112, 100);
  if (game.combo > 1) { ctx.fillStyle = '#ffb35c'; ctx.fillText(`COMBO ×${game.combo}`, 168, 100); }

  // Course progress with ring pips and the runway at the end, top right.
  const bx = W - 282, bw = 252;
  ctx.fillStyle = 'rgba(10,16,34,.55)';
  ctx.beginPath(); ctx.roundRect(bx - 14, 16, bw + 28, 92, 14); ctx.fill();
  ctx.fillStyle = '#9fb8e0'; ctx.font = '700 12px system-ui, sans-serif';
  ctx.fillText('DAWN RUN', bx, 40);
  ctx.textAlign = 'right'; ctx.fillStyle = '#ffffff'; ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText(`${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}`, bx + bw, 40);
  ctx.textAlign = 'left';
  ctx.strokeStyle = 'rgba(180,210,255,.4)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bx, 62); ctx.lineTo(bx + bw, 62); ctx.stroke();
  ctx.strokeStyle = '#ffd23c';
  ctx.beginPath(); ctx.moveTo(bx, 62); ctx.lineTo(bx + bw * clamp(p.z / FINISH_Z, 0, 1), 62); ctx.stroke();
  for (const ring of game.rings) {
    const x = bx + bw * (ring.z / FINISH_Z);
    circle(x, 62, 5, ring.state === 'hit' ? '#4fe8a8' : ring.state === 'missed' ? '#5a5f78' : '#ffd23c');
  }
  ctx.fillStyle = '#ffffff'; ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillText('🛬', bx + bw - 8, 86);
  const next = game.rings.find((r) => r.state === 'open');
  ctx.fillStyle = '#cfe0ff'; ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillText(next ? `Next ring ${Math.max(0, Math.round(next.z - p.z))} m` : p.z < RUNWAY_Z ? `Runway ${Math.round(RUNWAY_Z - p.z)} m — descend` : 'Flare…', bx, 96);

  // Bottom centre: lit mini instruments plus fuel, boost and hull.
  if (game.camera === 'chase') {
    ctx.fillStyle = 'rgba(12,16,30,.78)';
    ctx.beginPath(); ctx.roundRect(W / 2 - 252, H - 104, 504, 96, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,210,140,.30)'; ctx.lineWidth = 1.4; ctx.stroke();
    gauge(W / 2 - 176, H - 56, 40, (p.speed * 1.94 - 60) / 220, 'KT', Math.round(p.speed * 1.94));
    attitude(W / 2 - 62, H - 56, 44);
    gauge(W / 2 + 52, H - 56, 40, p.alt * 3.28 / 1200, 'FT', Math.round(p.alt * 3.28));
    const bar = (x, y, w, value, color, label) => {
      ctx.fillStyle = '#9fb8e0'; ctx.font = '700 11px system-ui, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(label, x, y - 5);
      ctx.fillStyle = 'rgba(255,255,255,.14)';
      ctx.beginPath(); ctx.roundRect(x, y, w, 10, 5); ctx.fill();
      ctx.fillStyle = value < 0.22 && label === 'FUEL' ? (Math.sin(game.time * 8) > 0 ? '#ff5a4a' : '#a33') : color;
      ctx.beginPath(); ctx.roundRect(x, y, Math.max(w * clamp(value, 0, 1), 4), 10, 5); ctx.fill();
    };
    bar(W / 2 + 118, H - 82, 112, game.fuel / 100, '#ffd23c', 'FUEL');
    bar(W / 2 + 118, H - 48, 112, game.boost / 100, '#5cc8ff', 'BOOST');
    ctx.fillStyle = '#9fb8e0'; ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText('HULL', W / 2 + 118, H - 16);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < game.hull ? '#4fe8a8' : 'rgba(255,255,255,.16)';
      ctx.beginPath(); ctx.roundRect(W / 2 + 162 + i * 24, H - 26, 18, 10, 3); ctx.fill();
    }
  }
  // Guidance arrow toward the next ring when it is off centre.
  if (next && game.screen === 'play') {
    const dx = next.x - p.x, dy = next.y - p.alt;
    if (Math.hypot(dx, dy) > 34) {
      const a = Math.atan2(-dy, dx);
      ctx.save(); ctx.translate(W / 2, 128); ctx.rotate(a);
      ctx.fillStyle = 'rgba(255,210,60,.92)';
      poly([[26, 0], [4, -9], [8, 0], [4, 9]], 'rgba(255,210,60,.92)');
      ctx.restore();
    }
  }
  if (game.messageT > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(game.messageT, 0, 1);
    ctx.textAlign = 'center'; ctx.font = '800 27px system-ui, sans-serif';
    ctx.shadowColor = 'rgba(6,10,26,.9)'; ctx.shadowBlur = 10;
    ctx.fillStyle = '#fff3d0';
    ctx.fillText(game.message, W / 2, 168);
    ctx.restore();
  }
  if (game.flash > 0) {
    ctx.fillStyle = `rgba(255,220,130,${game.flash * 0.16})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (game.paused) {
    ctx.fillStyle = 'rgba(8,12,28,.55)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fff3d0'; ctx.textAlign = 'center'; ctx.font = '800 44px system-ui, sans-serif';
    ctx.fillText('PAUSED', W / 2, H / 2);
    ctx.font = '600 18px system-ui, sans-serif'; ctx.fillStyle = '#cfe0ff';
    ctx.fillText('P to keep flying', W / 2, H / 2 + 38);
  }
}

// ---- screens -------------------------------------------------------------------------------
function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(10,15,34,.82)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 22); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,.45)'; ctx.lineWidth = 1.6; ctx.stroke();
}
function drawTitle() {
  ctx.textAlign = 'left';
  panel(56, 70, 540, 600);
  ctx.fillStyle = '#ffb35c'; ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('A  S U N R I S E   R I N G   R U N', 92, 140);
  ctx.fillStyle = '#fff3d0'; ctx.font = '900 76px system-ui, sans-serif';
  ctx.fillText('DAWN', 88, 216);
  const g = ctx.createLinearGradient(88, 230, 480, 300);
  g.addColorStop(0, '#ffd23c'); g.addColorStop(1, '#ff7a5c');
  ctx.fillStyle = g; ctx.fillText('RINGS', 88, 292);
  ctx.fillStyle = '#d7e4ff'; ctx.font = '500 18px system-ui, sans-serif';
  const lines = [
    'Thread twelve gold rings over the island,',
    'gather sun orbs for fuel, dodge the storm',
    'balloons — then land on the far runway',
    'before the tank runs dry.',
  ];
  lines.forEach((l, i) => ctx.fillText(l, 92, 338 + i * 26));
  const controls = [
    ['← →  or  A D', 'bank and turn'],
    ['↑ ↓', 'climb and dive'],
    ['SHIFT / CTRL', 'throttle up and down'],
    ['SPACE', 'boost (orbs refill it)'],
    ['MOUSE', 'hold and steer toward the pointer'],
    ['C · P · M', 'cockpit camera · pause · mute'],
  ];
  controls.forEach(([k, v], i) => {
    const y = 458 + i * 26;
    ctx.fillStyle = 'rgba(255,255,255,.10)';
    ctx.beginPath(); ctx.roundRect(92, y - 18, 150, 23, 6); ctx.fill();
    ctx.fillStyle = '#ffd98a'; ctx.font = '700 13px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(k, 167, y - 2);
    ctx.textAlign = 'left'; ctx.fillStyle = '#b9cbe8'; ctx.font = '500 15px system-ui, sans-serif';
    ctx.fillText(v, 260, y - 2);
  });
  const pulse = 0.72 + Math.sin(game.time * 3.4) * 0.28;
  ctx.save(); ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffd23c'; ctx.font = '800 21px system-ui, sans-serif';
  ctx.fillText('PRESS ENTER OR CLICK TO FLY  →', 92, 650);
  ctx.restore();
}
function drawOver() {
  const r = game.result || { won: false, text: '', grade: '—' };
  ctx.fillStyle = 'rgba(8,12,28,.42)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 330, 104, 660, 512);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffb35c'; ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(r.won ? 'F L I G H T   C O M P L E T E' : 'F L I G H T   O V E R', W / 2, 164);
  ctx.fillStyle = '#fff3d0'; ctx.font = '900 52px system-ui, sans-serif';
  ctx.fillText(r.won ? 'You made the far shore' : 'Down in the bay', W / 2, 222);
  // Grade medallion.
  const gy = 316;
  circle(W / 2, gy, 58, 'rgba(255,210,60,.18)');
  ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(W / 2, gy, 52, 0, 7); ctx.stroke();
  ctx.fillStyle = '#ffd23c'; ctx.font = '900 58px system-ui, sans-serif';
  ctx.fillText(r.grade, W / 2, gy + 20);
  ctx.fillStyle = '#d7e4ff'; ctx.font = '500 17px system-ui, sans-serif';
  wrapText(r.text, W / 2, 412, 540, 24);
  const stats = [
    ['SCORE', game.score.toLocaleString('en-US')],
    ['RINGS', `${game.ringsHit}/${RING_COUNT}`],
    ['ORBS', String(game.orbsGot)],
    ['BEST COMBO', '×' + game.bestCombo],
    ['TIME', `${Math.floor(game.time / 60)}:${String(Math.floor(game.time % 60)).padStart(2, '0')}`],
    ['FUEL LEFT', Math.round(game.fuel) + '%'],
  ];
  stats.forEach(([k, v], i) => {
    const x = W / 2 - 220 + (i % 3) * 220, y = 486 + Math.floor(i / 3) * 62;
    ctx.fillStyle = '#8fa5cc'; ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(k, x, y);
    ctx.fillStyle = '#ffffff'; ctx.font = '800 25px system-ui, sans-serif';
    ctx.fillText(v, x, y + 30);
  });
  ctx.fillStyle = '#ffd23c'; ctx.font = '800 18px system-ui, sans-serif';
  ctx.fillText('ENTER — FLY IT AGAIN', W / 2, 592);
}
function wrapText(text, x, y, maxW, lineH) {
  const words = text.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { ctx.fillText(line, x, yy); yy += lineH; line = w; }
    else line = line ? line + ' ' + w : w;
  }
  ctx.fillText(line, x, yy);
}

// ---- frame ---------------------------------------------------------------------------------
function draw() {
  const pr = projector();
  ctx.save();
  if (game.shake > 0) ctx.translate((Math.random() - 0.5) * 14 * game.shake, (Math.random() - 0.5) * 10 * game.shake);
  ctx.translate(W / 2, H / 2); ctx.rotate(-game.plane.bank * 0.055); ctx.translate(-W / 2, -H / 2);
  drawSky(pr);
  drawSeaAndIsland(pr);
  // Everything with a z, far to near, so rings pass in front of trees and behind the plane.
  const next = game.rings.find((r) => r.state === 'open');
  const items = sceneryItems();
  for (const ring of game.rings) if (ring.z - game.plane.z > 10 && ring.z - game.plane.z < 3000) items.push({ kind: 'ring', z: ring.z, ring });
  for (const orb of game.orbs) if (!orb.taken && orb.z - game.plane.z > 10 && orb.z - game.plane.z < 2200) items.push({ kind: 'orb', z: orb.z, orb });
  for (const b of game.balloons) if (!b.hit && b.z - game.plane.z > 10 && b.z - game.plane.z < 2800) items.push({ kind: 'balloon', z: b.z, b });
  items.sort((a, b) => b.z - a.z);
  for (const it of items) {
    const dz = it.z - game.plane.z;
    if (it.kind === 'ring') drawRing(pr, it.ring, it.ring === next);
    else if (it.kind === 'orb') drawOrb(pr, it.orb);
    else if (it.kind === 'balloon') drawBalloon(pr, it.b);
    else {
      const x = pr.x(it.x, dz), y = pr.y(0, dz), s = pr.scale(dz) * (it.s || 1);
      if (x < -260 || x > W + 260) continue;
      if (it.kind === 'tree') drawTree(x, y, s, it.pine);
      else if (it.kind === 'house') drawHouse(x, y, s, it.seed);
      else if (it.kind === 'lighthouse') drawLighthouse(x, y, s);
      else if (it.kind === 'windmill') drawWindmill(x, y, s);
      else if (it.kind === 'hill') drawHill(x, y, s);
    }
  }
  for (const q of game.particles) {
    const dz = Math.max(q.z - game.plane.z, 14);
    ctx.globalAlpha = clamp(q.life, 0, 1);
    circle(pr.x(q.x, dz), pr.y(q.y, dz), clamp(pr.scale(dz) * 1.6, 1, 6), q.color);
  }
  ctx.globalAlpha = 1;
  if (game.camera === 'chase') drawPlane(); else drawCockpit();
  ctx.restore();
  // Vignette to seat the dawn light.
  const v = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.42, W / 2, H * 0.52, H * 0.98);
  v.addColorStop(0, 'rgba(8,10,30,0)'); v.addColorStop(1, 'rgba(8,10,30,.42)');
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
  if (game.screen === 'play') drawHUD();
  else if (game.screen === 'title') drawTitle();
  else { drawHUD(); drawOver(); }
}

// ---- screenshot scenes and the main loop ---------------------------------------------------
// ?shot=play|title|landing|cockpit stages a real moment of the game (the same code, a set state)
// so screenshots are honest renders. Normal play never takes this path.
const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  reset();
  const p = game.plane;
  if (shot === 'title') {
    game.screen = 'title';
    Object.assign(p, { z: 1750, x: courseX(1750) - 30, alt: 138, speed: 82, bank: 0.34, pitch: 0.1, vy: 4 });
  } else if (shot === 'landing') {
    Object.assign(p, { z: 6020, x: RUNWAY_X - 18, alt: 64, speed: 68, bank: -0.12, pitch: -0.25, vy: -9, throttle: 0.34 });
    game.rings.forEach((r, i) => { r.state = i < 10 ? 'hit' : i === 10 ? 'hit' : 'missed'; });
    Object.assign(game, { score: 8420, ringsHit: 11, orbsGot: 19, combo: 4, fuel: 31, time: 82, message: 'RUNWAY AHEAD — DESCEND AND FLARE', messageT: 2 });
  } else if (shot === 'cockpit') {
    game.camera = 'cockpit';
    Object.assign(p, { z: 2380, x: courseX(2380) + 22, alt: 152, speed: 88, bank: 0.42, pitch: 0.15, vy: 6, throttle: 0.78 });
    game.rings.forEach((r, i) => { if (i < 4) r.state = 'hit'; });
    Object.assign(game, { score: 3260, ringsHit: 4, orbsGot: 8, combo: 4, fuel: 76, time: 34 });
  } else {
    Object.assign(p, { z: 1760, x: game.rings[3].x - 34, alt: game.rings[3].y + 16, speed: 90, bank: 0.34, pitch: 0.18, vy: 7, throttle: 0.82 });
    game.rings.forEach((r, i) => { if (i < 3) r.state = 'hit'; });
    Object.assign(game, { score: 2480, ringsHit: 3, orbsGot: 7, combo: 3, fuel: 81, boost: 88, time: 29, message: 'DEAD CENTRE  +920', messageT: 1.6 });
  }
  game.camX = p.x - p.bank * 46;
  game.camAlt = p.alt + 17;
  draw();
} else {
  // Title attract: she flies herself gently over the island until you take over.
  Object.assign(game.plane, { z: 1400, x: courseX(1400), alt: 140, speed: 78 });
  game.camX = game.plane.x; game.camAlt = 157;
  let last = performance.now();
  const frame = (now) => {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now;
    if (game.screen === 'title') {
      const p = game.plane;
      p.z += p.speed * dt;
      if (p.z > 5600) p.z = 900;
      p.x = lerp(p.x, courseX(p.z + 240), dt * 0.5);
      p.alt = 140 + Math.sin(game.time * 0.35) * 26;
      p.bank = clamp((courseX(p.z + 300) - p.x) / 260, -0.7, 0.7);
      p.vy = Math.cos(game.time * 0.35) * 9;
      game.time += dt;
      game.camX = lerp(game.camX, p.x, dt * 1.6);
      game.camAlt = lerp(game.camAlt, p.alt + 17, dt * 1.6);
    } else if (game.screen === 'play' && !game.paused) step(dt);
    else game.time += dt * 0.25;
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
