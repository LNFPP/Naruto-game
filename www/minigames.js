// ===== Hotel room minigames: Pac-Man, Asteroids, Snake, Blackjack =====
import { inp } from './input.js';
import { sfx } from './audio.js';

const W = 480, H = 360;
let cv, g, cur = null, onExit = null, best = {};
try { best = JSON.parse(localStorage.getItem('nf_minibest') || '{}'); } catch (e) {}
function saveBest(k, v) { if (!best[k] || v > best[k]) { best[k] = v; try { localStorage.setItem('nf_minibest', JSON.stringify(best)); } catch (e) {} } }
const dirFromInput = () => {
  if (inp.pressed.up || inp.ly < -0.6) return [0, -1];
  if (inp.pressed.down || inp.ly > 0.6) return [0, 1];
  if (inp.pressed.left || inp.lx < -0.6) return [-1, 0];
  if (inp.pressed.right || inp.lx > 0.6) return [1, 0];
  return null;
};
function text(s, x, y, size = 16, color = '#fff', align = 'center') { g.fillStyle = color; g.font = `700 ${size}px system-ui, sans-serif`; g.textAlign = align; g.fillText(s, x, y); }

export function openMinigame(name, canvas, exitCb) {
  cv = canvas; g = cv.getContext('2d'); cv.width = W; cv.height = H; onExit = exitCb;
  cur = GAMES[name](); cur.name = name;
}
export function updateMinigame(dt) {
  if (!cur) return;
  if (inp.pressed.back || inp.pressed.pause) { const c = cur; cur = null; onExit && onExit(); return; }
  cur.update(Math.min(dt, 0.05));
  cur.draw();
}
export function minigameActive() { return !!cur; }
export function closeMinigame() { cur = null; }

// ---------- SNAKE ----------
function snake() {
  const C = 16, cols = W / C, rows = (H - 30) / C;
  let s, dir, nd, food, t, score, dead;
  const reset = () => { s = [[10, 10], [9, 10], [8, 10]]; dir = [1, 0]; nd = dir; t = 0; score = 0; dead = false; place(); };
  const place = () => { do { food = [Math.floor(Math.random() * cols), Math.floor(Math.random() * rows)]; } while (s.some(p => p[0] === food[0] && p[1] === food[1])); };
  reset();
  return {
    update(dt) {
      if (dead) { if (inp.pressed.confirm || inp.pressed.jump) reset(); return; }
      const d = dirFromInput(); if (d && (d[0] !== -dir[0] || d[1] !== -dir[1])) nd = d;
      t += dt; const step = Math.max(0.06, 0.13 - score * 0.002);
      while (t > step) {
        t -= step; dir = nd;
        const h = [s[0][0] + dir[0], s[0][1] + dir[1]];
        if (h[0] < 0 || h[1] < 0 || h[0] >= cols || h[1] >= rows || s.some(p => p[0] === h[0] && p[1] === h[1])) { dead = true; sfx('error'); saveBest('snake', score); return; }
        s.unshift(h);
        if (h[0] === food[0] && h[1] === food[1]) { score++; sfx('chomp'); place(); } else s.pop();
      }
    },
    draw() {
      g.fillStyle = '#0b1a10'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#123322'; g.fillRect(0, 30, W, H - 30);
      g.fillStyle = '#ff4d4d'; g.fillRect(food[0] * C + 3, food[1] * C + 33, C - 6, C - 6);
      s.forEach((p, i) => { g.fillStyle = i ? '#4ade80' : '#bbf7d0'; g.fillRect(p[0] * C + 1, p[1] * C + 31, C - 2, C - 2); });
      text(`Snake   Score ${score}   Best ${best.snake || 0}`, 10, 21, 15, '#fff', 'left');
      if (dead) { text('Game over', W / 2, H / 2, 32); text('A to restart · B to leave', W / 2, H / 2 + 30, 15, '#ccc'); }
    },
  };
}

// ---------- PAC-MAN ----------
const MAZE = [
  '###################',
  '#........#........#',
  '#o##.###.#.###.##o#',
  '#.................#',
  '#.##.#.#####.#.##.#',
  '#....#...#...#....#',
  '####.### # ###.####',
  '   #.#   G   #.#   ',
  '####.# ##-## #.####',
  '    .  #GGG#  .    ',
  '####.# ##### #.####',
  '   #.#       #.#   ',
  '####.# ##### #.####',
  '#........#........#',
  '#.##.###.#.###.##.#',
  '#o.#.....P.....#.o#',
  '##.#.#.#####.#.#.##',
  '#....#...#...#....#',
  '#.######.#.######.#',
  '#.................#',
  '###################',
];
function pacman() {
  const C = 16, ox = (W - 19 * C) / 2, oy = 22;
  let grid, pac, ghosts, score, lives, power, dead, won, mouth = 0;
  const wall = (x, y, ghost) => { const r = grid[y]; if (!r) return true; const c = r[((x % 19) + 19) % 19]; return c === '#' || (c === '-' && !ghost); };
  const reset = (full) => {
    if (full) { grid = MAZE.map(r => r.split('')); score = 0; lives = 3; won = false; }
    pac = { x: 9, y: 15, dx: 0, dy: 0, nx: 0, ny: 0, p: 0 };
    ghosts = [[9, 7, '#ff4d4d'], [8, 9, '#ffb8ff'], [9, 9, '#00e5ff'], [10, 9, '#ffb852']].map(([x, y, c], i) => ({ x, y, dx: 0, dy: -1, p: 0, c, wait: i * 2 }));
    for (const r of grid) for (let i = 0; i < r.length; i++) if (r[i] === 'P' || r[i] === 'G') r[i] = ' ';
    power = 0; dead = false;
  };
  reset(true);
  const step = (e, spd, dt, chooser) => {
    e.p += spd * dt;
    while (e.p >= 1) {
      e.p -= 1; e.x += e.dx; e.y += e.dy; e.x = ((e.x % 19) + 19) % 19;
      chooser(e);
    }
  };
  const opts = (e) => [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => !wall(e.x + dx, e.y + dy, true));
  return {
    update(dt) {
      if (dead || won) { if (inp.pressed.confirm || inp.pressed.jump) reset(lives <= 0 || won); return; }
      const d = dirFromInput(); if (d) { pac.nx = d[0]; pac.ny = d[1]; if (pac.dx === 0 && pac.dy === 0 && !wall(pac.x + d[0], pac.y + d[1])) { pac.dx = d[0]; pac.dy = d[1]; } if ((pac.dx || pac.dy) && pac.dx === -d[0] && pac.dy === -d[1] && pac.p > 0) { pac.x += pac.dx; pac.y += pac.dy; pac.p = 1 - pac.p; pac.dx = d[0]; pac.dy = d[1]; } }
      step(pac, 7, dt, (e) => {
        const c = grid[e.y][e.x];
        if (c === '.') { grid[e.y][e.x] = ' '; score += 10; sfx('chomp'); }
        if (c === 'o') { grid[e.y][e.x] = ' '; score += 50; power = 7; }
        if (!wall(e.x + e.nx, e.y + e.ny)) { e.dx = e.nx; e.dy = e.ny; }
        if (wall(e.x + e.dx, e.y + e.dy)) { e.dx = 0; e.dy = 0; e.p = 0; }
      });
      if (power > 0) power -= dt;
      mouth += dt * 12;
      for (const gh of ghosts) {
        if (gh.wait > 0) { gh.wait -= dt; continue; }
        step(gh, power > 0 ? 4 : 6, dt, (e) => {
          let o = opts(e).filter(([dx, dy]) => !(dx === -e.dx && dy === -e.dy));
          if (!o.length) o = opts(e);
          o.sort((a, b) => {
            const da = Math.hypot(e.x + a[0] - pac.x, e.y + a[1] - pac.y), db = Math.hypot(e.x + b[0] - pac.x, e.y + b[1] - pac.y);
            return power > 0 ? db - da : da - db;
          });
          const pick = Math.random() < 0.75 ? o[0] : o[Math.floor(Math.random() * o.length)];
          e.dx = pick[0]; e.dy = pick[1];
        });
        const px = pac.x + pac.dx * pac.p, py = pac.y + pac.dy * pac.p, gx = gh.x + gh.dx * gh.p, gy = gh.y + gh.dy * gh.p;
        if (Math.hypot(px - gx, py - gy) < 0.7) {
          if (power > 0) { score += 200; gh.x = 9; gh.y = 9; gh.p = 0; gh.wait = 3; sfx('buy'); }
          else { lives--; dead = true; sfx('error'); saveBest('pacman', score); }
        }
      }
      if (!grid.some(r => r.includes('.'))) { won = true; saveBest('pacman', score); sfx('win'); }
    },
    draw() {
      g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
      for (let y = 0; y < grid.length; y++) for (let x = 0; x < 19; x++) {
        const c = grid[y][x], px = ox + x * C, py = oy + y * C;
        if (c === '#') { g.fillStyle = '#1f3fff'; g.fillRect(px + 1, py + 1, C - 2, C - 2); }
        else if (c === '-') { g.fillStyle = '#ffb8ff'; g.fillRect(px, py + 6, C, 3); }
        else if (c === '.') { g.fillStyle = '#ffd7a8'; g.fillRect(px + 7, py + 7, 3, 3); }
        else if (c === 'o') { g.fillStyle = '#ffd7a8'; g.beginPath(); g.arc(px + 8, py + 8, 5, 0, 7); g.fill(); }
      }
      const px = ox + (pac.x + pac.dx * pac.p) * C + 8, py = oy + (pac.y + pac.dy * pac.p) * C + 8;
      const ang = Math.atan2(pac.dy, pac.dx || (pac.dy ? 0 : 1)), m = Math.abs(Math.sin(mouth)) * 0.7;
      g.fillStyle = '#ffe600'; g.beginPath(); g.moveTo(px, py); g.arc(px, py, 7, ang + m, ang + Math.PI * 2 - m); g.fill();
      for (const gh of ghosts) {
        const gx = ox + (gh.x + gh.dx * gh.p) * C + 8, gy = oy + (gh.y + gh.dy * gh.p) * C + 8;
        g.fillStyle = power > 0 ? (power < 2 && Math.floor(power * 6) % 2 ? '#fff' : '#2233ff') : gh.c;
        g.beginPath(); g.arc(gx, gy - 1, 7, Math.PI, 0); g.lineTo(gx + 7, gy + 7); g.lineTo(gx - 7, gy + 7); g.fill();
        g.fillStyle = '#fff'; g.fillRect(gx - 4, gy - 3, 3, 3); g.fillRect(gx + 1, gy - 3, 3, 3);
      }
      text(`Pac-Man   Score ${score}   Lives ${lives}   Best ${best.pacman || 0}`, 10, 16, 14, '#fff', 'left');
      if (dead) { text(lives > 0 ? 'Caught!' : 'Game over', W / 2, H / 2, 30, '#ffe600'); text('A to continue · B to leave', W / 2, H / 2 + 26, 14, '#ccc'); }
      if (won) { text('Maze cleared!', W / 2, H / 2, 30, '#ffe600'); text('A to play again', W / 2, H / 2 + 26, 14, '#ccc'); }
    },
  };
}

// ---------- ASTEROIDS ----------
function asteroids() {
  let ship, rocks, shots, score, lives, dead, cool, wave, inv;
  const spawnWave = () => { for (let i = 0; i < 3 + wave; i++) { let x, y; do { x = Math.random() * W; y = Math.random() * H; } while (Math.hypot(x - ship.x, y - ship.y) < 120); rocks.push(rock(x, y, 3)); } };
  const rock = (x, y, s) => { const a = Math.random() * 7, v = 30 + Math.random() * 40 * (4 - s); const pts = []; for (let i = 0; i < 10; i++) pts.push(0.7 + Math.random() * 0.4); return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s, r: s * 12, pts, rot: 0 }; };
  const reset = () => { ship = { x: W / 2, y: H / 2, a: -Math.PI / 2, vx: 0, vy: 0 }; rocks = []; shots = []; score = 0; lives = 3; dead = false; cool = 0; wave = 0; inv = 2; spawnWave(); };
  reset();
  const wrap = o => { o.x = (o.x + W) % W; o.y = (o.y + H) % H; };
  return {
    update(dt) {
      if (dead) { if (inp.pressed.confirm || inp.pressed.jump) reset(); return; }
      const turn = inp.lx || (inp.down.left ? -1 : inp.down.right ? 1 : 0);
      ship.a += turn * 4.5 * dt;
      const thrust = inp.ly < -0.3 || inp.down.up || inp.down.kick;
      if (thrust) { ship.vx += Math.cos(ship.a) * 220 * dt; ship.vy += Math.sin(ship.a) * 220 * dt; }
      ship.vx *= 0.99; ship.vy *= 0.99; ship.x += ship.vx * dt; ship.y += ship.vy * dt; wrap(ship);
      cool -= dt; if (inv > 0) inv -= dt;
      if ((inp.down.jump || inp.down.punch || inp.down.confirm) && cool <= 0) { cool = 0.18; shots.push({ x: ship.x, y: ship.y, vx: Math.cos(ship.a) * 380 + ship.vx, vy: Math.sin(ship.a) * 380 + ship.vy, t: 1 }); sfx('blip'); }
      for (const s of shots) { s.x += s.vx * dt; s.y += s.vy * dt; s.t -= dt; wrap(s); }
      shots = shots.filter(s => s.t > 0);
      for (const r of rocks) { r.x += r.vx * dt; r.y += r.vy * dt; r.rot += dt; wrap(r); }
      for (const s of shots) for (const r of rocks) if (!r.dead && Math.hypot(s.x - r.x, s.y - r.y) < r.r) {
        r.dead = true; s.t = 0; score += (4 - r.s) * 20; sfx('hit');
        if (r.s > 1) { rocks.push(rock(r.x, r.y, r.s - 1), rock(r.x, r.y, r.s - 1)); }
      }
      rocks = rocks.filter(r => !r.dead);
      if (inv <= 0) for (const r of rocks) if (Math.hypot(ship.x - r.x, ship.y - r.y) < r.r + 8) {
        lives--; sfx('boom'); inv = 2.5; ship.x = W / 2; ship.y = H / 2; ship.vx = ship.vy = 0;
        if (lives <= 0) { dead = true; saveBest('asteroids', score); }
        break;
      }
      if (!rocks.length) { wave++; spawnWave(); }
    },
    draw() {
      g.fillStyle = '#05050a'; g.fillRect(0, 0, W, H);
      g.strokeStyle = '#eee'; g.lineWidth = 1.6;
      for (const r of rocks) { g.beginPath(); r.pts.forEach((p, i) => { const a = i / r.pts.length * Math.PI * 2 + r.rot; const x = r.x + Math.cos(a) * r.r * p, y = r.y + Math.sin(a) * r.r * p; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath(); g.stroke(); }
      if (!(inv > 0 && Math.floor(inv * 10) % 2)) {
        g.beginPath(); const c = Math.cos(ship.a), s = Math.sin(ship.a);
        g.moveTo(ship.x + c * 12, ship.y + s * 12); g.lineTo(ship.x - c * 8 - s * 7, ship.y - s * 8 + c * 7); g.lineTo(ship.x - c * 8 + s * 7, ship.y - s * 8 - c * 7); g.closePath(); g.stroke();
      }
      g.fillStyle = '#fff'; for (const s of shots) g.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
      text(`Asteroids   Score ${score}   Lives ${lives}   Best ${best.asteroids || 0}`, 10, 18, 14, '#fff', 'left');
      text('Stick turn/thrust · A or RB fire', W - 10, H - 10, 11, '#888', 'right');
      if (dead) { text('Game over', W / 2, H / 2, 32); text('A to restart · B to leave', W / 2, H / 2 + 30, 15, '#ccc'); }
    },
  };
}

// ---------- BLACKJACK ----------
function blackjack() {
  let deck, player, dealer, phase, chips = 100, bet = 10, msg;
  try { chips = +localStorage.getItem('nf_chips') || 100; } catch (e) {}
  const saveChips = () => { try { localStorage.setItem('nf_chips', chips); } catch (e) {} };
  const newDeck = () => { deck = []; for (const s of ['♠', '♥', '♦', '♣']) for (let r = 1; r <= 13; r++) deck.push({ r, s }); for (let i = deck.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; } };
  const val = h => { let v = 0, a = 0; for (const c of h) { v += c.r === 1 ? 11 : Math.min(10, c.r); if (c.r === 1) a++; } while (v > 21 && a) { v -= 10; a--; } return v; };
  const draw1 = () => { if (deck.length < 10) newDeck(); sfx('card'); return deck.pop(); };
  const deal = () => { if (chips < bet) { chips = 100; } player = [draw1(), draw1()]; dealer = [draw1(), draw1()]; phase = 'play'; msg = ''; if (val(player) === 21) finish(); };
  const finish = () => {
    phase = 'done';
    while (val(dealer) < 17) dealer.push(draw1());
    const p = val(player), d = val(dealer);
    if (p > 21) { msg = 'Bust! You lose'; chips -= bet; sfx('lose'); }
    else if (d > 21 || p > d) { msg = p === 21 && player.length === 2 ? 'Blackjack! You win' : 'You win'; chips += p === 21 && player.length === 2 ? Math.floor(bet * 1.5) : bet; sfx('win'); }
    else if (p === d) msg = 'Push';
    else { msg = 'Dealer wins'; chips -= bet; sfx('lose'); }
    saveChips(); saveBest('blackjack', chips);
  };
  newDeck(); phase = 'bet'; msg = '';
  const card = (c, x, y, hidden) => {
    g.fillStyle = hidden ? '#7a1f2b' : '#fff'; g.fillRect(x, y, 46, 66); g.strokeStyle = '#222'; g.strokeRect(x, y, 46, 66);
    if (hidden) return;
    const red = c.s === '♥' || c.s === '♦'; const name = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }[c.r] || c.r;
    text(name, x + 12, y + 20, 16, red ? '#c62828' : '#111'); text(c.s, x + 23, y + 48, 24, red ? '#c62828' : '#111');
  };
  return {
    update() {
      if (phase === 'bet') {
        if (inp.pressed.up || inp.pressed.right) bet = Math.min(chips, bet + 10);
        if (inp.pressed.down || inp.pressed.left) bet = Math.max(10, bet - 10);
        if (inp.pressed.confirm || inp.pressed.jump) deal();
      } else if (phase === 'play') {
        if (inp.pressed.confirm || inp.pressed.jump || inp.pressed.punch) { player.push(draw1()); if (val(player) >= 21) finish(); }
        else if (inp.pressed.kick || inp.pressed.swap) finish();
      } else if (inp.pressed.confirm || inp.pressed.jump) phase = 'bet';
    },
    draw() {
      g.fillStyle = '#0f4d2c'; g.fillRect(0, 0, W, H);
      text(`Blackjack   Chips ${chips}   Bet ${bet}`, 10, 22, 16, '#ffe08a', 'left');
      if (phase === 'bet') { text('Place your bet', W / 2, 140, 26); text('Up/Down change bet · A deal · B leave', W / 2, 175, 14, '#cfe'); return; }
      text('Dealer' + (phase === 'done' ? ` (${val(dealer)})` : ''), 20, 60, 14, '#cfe', 'left');
      dealer.forEach((c, i) => card(c, 20 + i * 52, 70, phase === 'play' && i === 1));
      text(`You (${val(player)})`, 20, 175, 14, '#cfe', 'left');
      player.forEach((c, i) => card(c, 20 + i * 52, 185, false));
      if (phase === 'play') text('A hit · X stand', W / 2, H - 16, 15, '#fff');
      else { text(msg, W / 2, H - 40, 22, '#ffe08a'); text('A next hand · B leave', W / 2, H - 14, 13, '#cfe'); }
    },
  };
}
const GAMES = { snake, pacman, asteroids, blackjack };
