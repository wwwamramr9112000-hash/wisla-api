/**
 * Wisla Rooms — غرف صوتية بسيطة
 * Worker + Durable Object واحد لكل غرفة (حضور + signaling + شات).
 */

const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const MAX_MIC = 6;
const GIFTS = [
  { id: 'rose', e: '🌹', p: 1, n: 'وردة' },
  { id: 'choc', e: '🍫', p: 3, n: 'شوكولاتة' },
  { id: 'star', e: '⭐', p: 5, n: 'نجمة' },
  { id: 'gift', e: '🎁', p: 10, n: 'هدية' },
  { id: 'diamond', e: '💎', p: 25, n: 'ألماسة' },
  { id: 'crown', e: '👑', p: 50, n: 'تاج' },
  { id: 'rocket', e: '🚀', p: 99, n: 'صاروخ' },
];

const BANNED_PHRASES = [
  'سكس اطفال', 'سكس أطفال', 'جنس اطفال', 'جنس أطفال', 'اطفال عرايا', 'أطفال عرايا',
  'child porn', 'childporn', 'pedo', 'pedophile', 'underage sex', 'loli',
  'اقتل', 'هقتلك', 'هذبحك', 'i will kill you',
];
function blockedText(text) {
  if (!text) return null;
  const t = String(text).toLowerCase().replace(/\s+/g, ' ');
  for (const p of BANNED_PHRASES) if (t.includes(p)) return p;
  return null;
}


/* ---------------------------------------------------------------- بلياردو */
const POOL_W = 100, POOL_H = 50, POOL_R = 2.3, POCKET_R = 3.6;
const POCKETS = [[0, 0], [POOL_W / 2, 0], [POOL_W, 0], [0, POOL_H], [POOL_W / 2, POOL_H], [POOL_W, POOL_H]];

function poolRack() {
  const balls = [{ id: 0, x: 25, y: POOL_H / 2, vx: 0, vy: 0, potted: false }];
  let id = 1;
  const startX = 68;
  for (let col = 0; col < 5; col++) {
    for (let row = 0; row <= col; row++) {
      balls.push({
        id: id++,
        x: startX + col * (POOL_R * 1.78),
        y: POOL_H / 2 + (row - col / 2) * (POOL_R * 2.05),
        vx: 0, vy: 0, potted: false,
      });
    }
  }
  return balls;
}

/** محاكاة الضربة على السيرفر — ترجع الكرات بعد ما تقف والكرات اللي اتسجلت. */
function poolShoot(balls, angleDeg, power) {
  const rad = (angleDeg * Math.PI) / 180;
  const arr = balls.map((b) => Object.assign({}, b));
  const cue = arr.find((b) => b.id === 0);
  if (cue.potted) { cue.potted = false; cue.x = 25; cue.y = POOL_H / 2; }
  cue.vx = Math.cos(rad) * power * 0.12;
  cue.vy = Math.sin(rad) * power * 0.12;
  const potted = [];
  for (let step = 0; step < 900; step++) {
    let moving = false;
    for (const b of arr) {
      if (b.potted) continue;
      b.x += b.vx; b.y += b.vy;
      b.vx *= 0.985; b.vy *= 0.985;
      if (Math.abs(b.vx) < 0.02) b.vx = 0;
      if (Math.abs(b.vy) < 0.02) b.vy = 0;
      if (b.vx || b.vy) moving = true;
      if (b.x < POOL_R) { b.x = POOL_R; b.vx = Math.abs(b.vx) * 0.9; }
      if (b.x > POOL_W - POOL_R) { b.x = POOL_W - POOL_R; b.vx = -Math.abs(b.vx) * 0.9; }
      if (b.y < POOL_R) { b.y = POOL_R; b.vy = Math.abs(b.vy) * 0.9; }
      if (b.y > POOL_H - POOL_R) { b.y = POOL_H - POOL_R; b.vy = -Math.abs(b.vy) * 0.9; }
    }
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (a.potted) continue;
      for (let j = i + 1; j < arr.length; j++) {
        const b = arr[j];
        if (b.potted) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < POOL_R * 2) {
          const nx = dx / dist, ny = dy / dist;
          const overlap = POOL_R * 2 - dist;
          a.x -= (nx * overlap) / 2; a.y -= (ny * overlap) / 2;
          b.x += (nx * overlap) / 2; b.y += (ny * overlap) / 2;
          const p = a.vx * nx + a.vy * ny - (b.vx * nx + b.vy * ny);
          if (p > 0) { a.vx -= p * nx; a.vy -= p * ny; b.vx += p * nx; b.vy += p * ny; }
        }
      }
    }
    for (const b of arr) {
      if (b.potted) continue;
      for (const pk of POCKETS) {
        if (Math.hypot(b.x - pk[0], b.y - pk[1]) < POCKET_R) { b.potted = true; b.vx = 0; b.vy = 0; potted.push(b.id); }
      }
    }
    if (!moving && step > 5) break;
  }
  return { balls: arr, potted: potted };
}


/* ------------------------------------------------ تحدي الكاندي (match-3) */
const CANDY_W = 8, CANDY_H = 8, CANDY_COLORS = 6, CANDY_MOVES = 22;
const candyTarget = (level) => 700 + (Math.max(1, level) - 1) * 350;

function candyBoard() {
  const b = new Array(CANDY_W * CANDY_H).fill(0);
  for (let r = 0; r < CANDY_H; r++) {
    for (let c = 0; c < CANDY_W; c++) {
      let v = 0, tries = 0;
      do { v = Math.floor(Math.random() * CANDY_COLORS); tries++; } while (tries < 40 && (
        (c >= 2 && b[r * CANDY_W + c - 1] === v && b[r * CANDY_W + c - 2] === v) ||
        (r >= 2 && b[(r - 1) * CANDY_W + c] === v && b[(r - 2) * CANDY_W + c] === v)));
      b[r * CANDY_W + c] = v;
    }
  }
  return b;
}

function candyMatches(b) {
  const set = new Set();
  for (let r = 0; r < CANDY_H; r++) {
    let run = 1;
    for (let c = 1; c <= CANDY_W; c++) {
      const same = c < CANDY_W && b[r * CANDY_W + c] >= 0 && b[r * CANDY_W + c] === b[r * CANDY_W + c - 1];
      if (same) run++;
      else { if (run >= 3) for (let k = c - run; k < c; k++) set.add(r * CANDY_W + k); run = 1; }
    }
  }
  for (let c = 0; c < CANDY_W; c++) {
    let run = 1;
    for (let r = 1; r <= CANDY_H; r++) {
      const same = r < CANDY_H && b[r * CANDY_W + c] >= 0 && b[r * CANDY_W + c] === b[(r - 1) * CANDY_W + c];
      if (same) run++;
      else { if (run >= 3) for (let k = r - run; k < r; k++) set.add(k * CANDY_W + c); run = 1; }
    }
  }
  return Array.from(set);
}

function candyCollapse(b) {
  for (let c = 0; c < CANDY_W; c++) {
    let write = CANDY_H - 1;
    for (let r = CANDY_H - 1; r >= 0; r--) {
      const v = b[r * CANDY_W + c];
      if (v >= 0) {
        if (write !== r) { b[write * CANDY_W + c] = v; b[r * CANDY_W + c] = -1; }
        write--;
      }
    }
    for (let r = write; r >= 0; r--) b[r * CANDY_W + c] = Math.floor(Math.random() * CANDY_COLORS);
  }
}

function candyHasMove(b) {
  for (let i = 0; i < CANDY_W * CANDY_H; i++) {
    const r = Math.floor(i / CANDY_W), c = i % CANDY_W;
    const nb = [];
    if (r > 0) nb.push(i - CANDY_W);
    if (r < CANDY_H - 1) nb.push(i + CANDY_W);
    if (c > 0) nb.push(i - 1);
    if (c < CANDY_W - 1) nb.push(i + 1);
    for (const j of nb) {
      const t = b[i]; b[i] = b[j]; b[j] = t;
      const ok = candyMatches(b).length > 0;
      const u = b[i]; b[i] = b[j]; b[j] = u;
      if (ok) return true;
    }
  }
  return false;
}

function candyFreshBoard() {
  for (let k = 0; k < 20; k++) {
    const b = candyBoard();
    if (candyHasMove(b)) return b;
  }
  return candyBoard();
}

function candyResolve(b) {
  let score = 0, cascades = 0;
  for (let guard = 0; guard < 40; guard++) {
    const m = candyMatches(b);
    if (!m.length) break;
    cascades++;
    score += m.length * 10 * cascades;
    for (const i of m) b[i] = -1;
    candyCollapse(b);
  }
  return { score, cascades };
}

const SAFE_CELLS = [0, 8, 13, 21, 26, 34, 39, 47];
const START_OFFSET = [0, 13, 26, 39];

/** خانة المسار المطلقة (0..51) للحجر، أو null لو الحجر في البيت/الملعب. */
function absCell(seat, steps) {
  if (steps < 0 || steps > 50) return null;
  return (START_OFFSET[seat % 4] + steps) % 52;
}

/** الحجرات اللي اللاعب يقدر يحرّكها بالرمية الحالية. */
function legalMoves(player, dice) {
  const out = [];
  for (let i = 0; i < 4; i++) {
    const cur = player.tokens[i];
    if (cur === 56) continue;
    if (cur < 0) { if (dice === 6) out.push(i); continue; }
    if (cur + dice <= 56) out.push(i);
  }
  return out;
}

const SNAKES = {
  4: 14, 9: 31, 17: 7, 20: 38, 28: 84, 40: 59, 51: 67, 54: 34, 62: 19, 63: 81, 64: 60,
  71: 91, 87: 24, 93: 73, 95: 75, 99: 78
};

function winnerOfBoard(b) {
  const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
  for (const l of lines) {
    const a = b[l[0]];
    if (a && a === b[l[1]] && a === b[l[2]]) return a;
  }
  return null;
}

const VIP_TIERS = [0, 50, 200, 800, 3000];
function vipLevel(spent) {
  let lvl = 0;
  for (let i = 0; i < VIP_TIERS.length; i++) if (spent >= VIP_TIERS[i]) lvl = i;
  return lvl;
}

const json = (o, s = 200) => new Response(JSON.stringify(o), {
  status: s,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});
const html = (b) => new Response(b, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });

export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.conns = new Map();
    this.pk = null;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === '/rooms' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const list = (await this.state.storage.get('rooms')) || [];
      list.unshift({ id: body.id, title: body.title, createdAt: Date.now() });
      await this.state.storage.put('rooms', list.slice(0, 100));
      return json({ ok: true });
    }

    if (url.pathname === '/rooms' && request.method === 'GET') {
      const list = (await this.state.storage.get('rooms')) || [];
      return json({ rooms: list });
    }

    if (url.pathname === '/title' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      await this.state.storage.put('title', String(body.title || 'غرفة').slice(0, 40));
      return json({ ok: true });
    }

    if (url.pathname === '/coins') {
      const owner = url.searchParams.get('owner') || '';
      const row = await this.env.DB.prepare('SELECT coins FROM room_wallets WHERE owner = ?').bind(owner).first();
      return json({ coins: row ? row.coins : 0 });
    }

    if (url.pathname === '/info') {
      let mic = 0;
      for (const c of this.conns.values()) if (c.mic) mic++;
      return json({ peers: this.conns.size, mic });
    }

    if (url.pathname === '/pk_invite' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      const seconds = Math.min(600, Math.max(30, Number(b.seconds) || 180));
      this.pk = { a: String(b.from || ''), aName: String(b.fromName || 'الغرفة التانية').slice(0, 24), b: this.state.id.toString(), bName: (await this.state.storage.get('title')) || 'غرفتنا', aScore: 0, bScore: 0, endsAt: Date.now() + seconds * 1000 };
      this.broadcast({ t: 'pk', pk: this.pk });
      return json({ ok: true });
    }

    if (url.pathname === '/pk_score' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      if (!this.pk) return json({ ok: false });
      const pts = Math.max(0, Number(b.points) || 0);
      if (String(b.from) === this.pk.a) this.pk.aScore += pts;
      else if (String(b.from) === this.pk.b) this.pk.bScore += pts;
      this.broadcast({ t: 'pk', pk: this.pk });
      return json({ ok: true });
    }

    if (url.pathname === '/kick' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      const owner = String(b.owner || '');
      const minutes = Math.min(1440, Math.max(1, Number(b.minutes) || 15));
      if (!owner) return json({ kicked: 0 });
      this.kicked = this.kicked || new Map();
      this.kicked.set(owner, Date.now() + minutes * 60000);
      let kicked = 0;
      for (const entry of this.conns.entries()) {
        if (entry[1].owner !== owner) continue;
        try { entry[0].send(JSON.stringify({ t: 'kicked' })); entry[0].close(); } catch (e) {}
        kicked++;
      }
      return json({ kicked: kicked });
    }

    if (url.pathname === '/ws/match') return this.handleMatch(request, url);

    if (url.pathname === '/ws/game') return this.handleGame(request, url);

    if (url.pathname === '/ws/snake') return this.handleSnake(request, url);

    if (url.pathname === '/ws/ludo') return this.handleLudo(request, url);

    if (url.pathname === '/ws/domino') return this.handleDomino(request, url);

    if (url.pathname === '/ws/pool') return this.handlePool(request, url);

    if (url.pathname === '/ws/candy') return this.handleCandy(request, url);

    if (url.pathname === '/ws') return this.handleSocket(request, url);

    return json({ error: 'not_found' }, 404);
  }

  async handleSocket(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    const id = crypto.randomUUID().slice(0, 8);
    const name = (url.searchParams.get('name') || 'زائر').slice(0, 24);
    const owner = (url.searchParams.get('owner') || '').slice(0, 40);
    const kickedUntil = (this.kicked && this.kicked.get(owner)) || 0;
    let muteUntil = 0;
    if (owner) {
      try {
        const st = await this.env.DB.prepare('SELECT muted_until, banned_until FROM mod_state WHERE user_id = ?').bind(owner).first();
        const usr = await this.env.DB.prepare('SELECT blocked_admin FROM users WHERE id = ?').bind(owner).first();
        const banned = !!(usr && usr.blocked_admin) || !!(st && st.banned_until && Date.parse(st.banned_until) > Date.now());
        if (kickedUntil > Date.now() || banned) {
          const p1 = new WebSocketPair();
          p1[1].accept();
          try {
            p1[1].send(JSON.stringify({ t: 'error', message: banned ? 'الحساب موقوف من الإشراف.' : 'اتطردت من الغرفة مؤقتًا — استنى ربع ساعة.' }));
            p1[1].close();
          } catch (e) {}
          return new Response(null, { status: 101, webSocket: p1[0] });
        }
        muteUntil = st && st.muted_until ? Date.parse(st.muted_until) : 0;
      } catch (e) {}
    }
    const title = (await this.state.storage.get('title')) || 'غرفة';
    const locked = !!(await this.state.storage.get('locked'));
    let hostId = await this.state.storage.get('hostId');
    if (!hostId) { hostId = id; await this.state.storage.put('hostId', id); }
    if (locked) {
      const p0 = new WebSocketPair();
      p0[1].accept();
      try { p0[1].send(JSON.stringify({ t: 'error', message: 'الغرفة مقفولة من المضيف.' })); p0[1].close(); } catch (e) {}
      return new Response(null, { status: 101, webSocket: p0[0] });
    }

    let micCount = 0;
    for (const c of this.conns.values()) if (c.mic) micCount++;

    const peers = [];
    for (const c of this.conns.values()) peers.push({ id: c.id, name: c.name, mic: c.mic, vip: c.vip || 0, owner: c.owner || '', seat: typeof c.seat === 'number' ? c.seat : -1 });

    let vip = 0;
    if (owner) {
      try {
        const spent = await this.env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM coin_ledger WHERE from_owner = ?').bind(owner).first();
        vip = vipLevel((spent && spent.s) || 0);
      } catch (e) {}
    }
    this.conns.set(server, { id, name, mic: false, owner, vip, muteUntil });

    const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
    const mods = (await this.state.storage.get('mods')) || [];
    const lockedSeats = (await this.state.storage.get('lockedSeats')) || [];
    const giftTotal = (await this.state.storage.get('giftTotal')) || 0;
    send(server, { t: 'welcome', pk: this.pk, you: id, title, peers, micSeats: MAX_MIC, micUsed: micCount, ice: this.iceServers(), hostId, locked, mods, lockedSeats, giftTotal, gifts: GIFTS });
    this.broadcast({ t: 'peer-join', peer: { id, name, mic: false, vip, owner, seat: -1 } }, server);

    server.addEventListener('message', async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      const me = this.conns.get(server);
      if (!me) return;

      if (msg.t === 'chat') {
        if (me.muteUntil && me.muteUntil > Date.now()) {
          send(server, { t: 'error', message: 'أنت مكتوم من الإشراف مؤقتًا.' });
          return;
        }
        const nowC = Date.now();
        me.chatTimes = (me.chatTimes || []).filter(function (t) { return nowC - t < 10000; });
        if (me.chatTimes.length >= 12) { send(server, { t: 'error', message: 'بتبعت بسرعة كبيرة — استنى ثانية.' }); return; }
        me.chatTimes.push(nowC);
        const text = String(msg.text || '').slice(0, 500).trim();
        const hit = blockedText(text);
        if (hit) {
          try {
            await this.env.DB.prepare('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
              .bind(crypto.randomUUID(), 'system', 'content', me.id, 'auto_filter', String(hit).slice(0, 60) + ' | ' + text.slice(0, 120), new Date().toISOString()).run();
          } catch (e) {}
          send(server, { t: 'error', message: 'الرسالة فيها محتوى ممنوع ومش هتتبعت.' });
          return;
        }
        if (text) this.broadcast({ t: 'chat', from: me.id, name: me.name, text, ts: Date.now() });
      } else if (msg.t === 'mic') {
        const on = !!msg.on;
        let used = 0;
        for (const c of this.conns.values()) if (c.mic) used++;
        if (on && !me.mic && used >= MAX_MIC) {
          send(server, { t: 'error', message: 'كل أماكن المايك مشغولة.' });
          return;
        }
        if (on) {
          const lockedSeats = (await this.state.storage.get('lockedSeats')) || [];
          const taken = new Set();
          for (const c of this.conns.values()) if (c.mic && typeof c.seat === 'number') taken.add(c.seat);
          let seat = -1;
          for (let i = 0; i < MAX_MIC; i++) { if (!taken.has(i) && !lockedSeats.includes(i)) { seat = i; break; } }
          if (seat < 0) { send(server, { t: 'error', message: 'مفيش مقعد مايك فاضي.' }); return; }
          me.seat = seat;
        } else {
          me.seat = null;
        }
        this.broadcast({ t: 'mic', id: me.id, on, seat: me.seat });
      } else if (msg.t === 'hand') {
        this.broadcast({ t: 'hand', id: me.id, name: me.name, on: !!msg.on });
      } else if (msg.t === 'invite') {
        const hostId = await this.state.storage.get('hostId');
        if (me.id !== hostId) return;
        for (const entry of this.conns.entries()) {
          if (entry[1].id === msg.to) send(entry[0], { t: 'invited', by: me.name });
        }
      } else if (msg.t === 'seatlock') {
        const hostId = await this.state.storage.get('hostId');
        const mods0 = (await this.state.storage.get('mods')) || [];
        if (me.id !== hostId && !mods0.includes(me.id)) return;
        const lockedSeats = (await this.state.storage.get('lockedSeats')) || [];
        const seat = Number(msg.seat);
        if (!(seat >= 0 && seat < MAX_MIC)) return;
        const next = msg.on ? Array.from(new Set(lockedSeats.concat([seat]))) : lockedSeats.filter((x) => x !== seat);
        await this.state.storage.put('lockedSeats', next);
        this.broadcast({ t: 'seatlock', lockedSeats: next });
      } else if (msg.t === 'mod') {
        const hostId = await this.state.storage.get('hostId');
        if (me.id !== hostId) return;
        const mods = (await this.state.storage.get('mods')) || [];
        const target = String(msg.id || '');
        if (!target) return;
        const next = msg.on ? Array.from(new Set(mods.concat([target]))) : mods.filter((x) => x !== target);
        await this.state.storage.put('mods', next);
        this.broadcast({ t: 'mods', mods: next });
      } else if (msg.t === 'mute' || msg.t === 'kick') {
        const hostId = await this.state.storage.get('hostId');
        const modsList = (await this.state.storage.get('mods')) || [];
        if (me.id !== hostId && !modsList.includes(me.id)) return;
        for (const entry of this.conns.entries()) {
          const ws = entry[0], c = entry[1];
          if (c.id !== msg.id) continue;
          if (msg.t === 'mute') {
            c.mic = false;
            send(ws, { t: 'force-mute' });
            this.broadcast({ t: 'mic', id: c.id, on: false });
          } else {
            send(ws, { t: 'kicked' });
            try { ws.close(); } catch (e) {}
          }
        }
      } else if (msg.t === 'lock') {
        const hostId = await this.state.storage.get('hostId');
        if (me.id !== hostId) return;
        await this.state.storage.put('locked', !!msg.on);
        this.broadcast({ t: 'locked', on: !!msg.on });
      } else if (msg.t === 'gift') {
        const nowMs = Date.now();
        me.giftTimes = (me.giftTimes || []).filter(function (t) { return nowMs - t < 60000; });
        if (me.giftTimes.length >= 20) { send(server, { t: 'error', message: 'بعثت هدايا كتير — استنى دقيقة وجرب تاني.' }); return; }
        if (me.lastGift && nowMs - me.lastGift < 700) { send(server, { t: 'error', message: 'استنى لحظة صغيرة بين الهدايا.' }); return; }
        me.lastGift = nowMs; me.giftTimes.push(nowMs);
        const to = String(msg.to || '');
        const item = GIFTS.find((g) => g.id === String(msg.gift || 'rose')) || GIFTS[0];
        const gift = item.e;
        if (!to || to === me.id) return;
        const price = item.p;
        const payer = String(msg.owner || me.id).slice(0, 40);
        const sender = await this.env.DB.prepare('SELECT coins FROM room_wallets WHERE owner = ?').bind(payer).first();
        if (!sender || sender.coins < price) {
          send(server, { t: 'error', message: 'معندكش عملات كفاية — خد مكافأة اليوم من الزرار.' });
          return;
        }
        try {
        await this.env.DB.batch([
          this.env.DB.prepare('UPDATE room_wallets SET coins = coins - ? WHERE owner = ?').bind(price, payer),
          this.env.DB.prepare('INSERT INTO room_wallets (owner, coins) VALUES (?, ?) ON CONFLICT(owner) DO UPDATE SET coins = coins + ?').bind(to, price, price),
          this.env.DB.prepare('INSERT INTO coin_ledger (id, room_id, from_owner, to_owner, amount, kind, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(crypto.randomUUID(), this.state.id.toString(), payer, to, price, 'gift', new Date().toISOString()),
          this.env.DB.prepare('INSERT INTO room_gifts (id, room_id, from_owner, to_owner, gift_id, amount, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .bind(crypto.randomUUID(), this.state.id.toString(), payer, to, item.id, price, new Date().toISOString()),
        ]);
        } catch (err) {
          send(server, { t: 'error', message: 'فشل إرسال الهدية: ' + String(err && err.message || err) });
          return;
        }
        const giftTotal = ((await this.state.storage.get('giftTotal')) || 0) + 1;
        await this.state.storage.put('giftTotal', giftTotal);
        this.broadcast({ t: 'gift', from: me.id, fromName: me.name, to, gift, giftId: item.id, giftName: item.n, price, giftTotal });
        if (this.pk && Date.now() < this.pk.endsAt) {
          const myId = this.state.id.toString();
          if (this.pk.a === myId) this.pk.aScore += price;
          else if (this.pk.b === myId) this.pk.bScore += price;
          this.broadcast({ t: 'pk', pk: this.pk });
          const opp = (this.pk.a === myId) ? this.pk.b : this.pk.a;
          try {
            await this.env.ROOM.get(this.env.ROOM.idFromName('room:' + opp)).fetch('https://do/pk_score', { method: 'POST', body: JSON.stringify({ from: myId, points: price }) });
          } catch (e) {}
        }
      } else if (msg.t === 'pk_start') {
        const hostId = await this.state.storage.get('hostId');
        if (me.id !== hostId) return;
        const opp = String(msg.opp || '').slice(0, 40);
        if (!opp) return;
        const myId = this.state.id.toString();
        if (opp === myId) return;
        const seconds = Math.min(600, Math.max(30, Number(msg.seconds) || 180));
        const myTitle = (await this.state.storage.get('title')) || 'غرفة';
        this.pk = { a: myId, aName: myTitle, b: opp, bName: String(msg.oppName || 'الغرفة التانية').slice(0, 24), aScore: 0, bScore: 0, endsAt: Date.now() + seconds * 1000 };
        this.broadcast({ t: 'pk', pk: this.pk });
        try {
          await this.env.ROOM.get(this.env.ROOM.idFromName('room:' + opp)).fetch('https://do/pk_invite', { method: 'POST', body: JSON.stringify({ from: myId, fromName: myTitle, seconds }) });
        } catch (e) {}
      } else if (msg.t === 'report') {
        await this.env.DB.prepare('INSERT INTO reports (id, reporter_id, target_type, target_id, reason, details, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), me.id, 'room_user', String(msg.target || ''), String(msg.reason || 'room').slice(0, 40), String(msg.name || '').slice(0, 60), new Date().toISOString());
        send(server, { t: 'error', message: 'تم إرسال البلاغ، شكرًا.' });
      } else if (msg.t === 'signal') {
        const to = msg.to;
        for (const entry of this.conns.entries()) {
          const ws = entry[0], c = entry[1];
          if (c.id === to) send(ws, { t: 'signal', from: me.id, data: msg.data });
        }
      }
    });

    const drop = () => {
      const me = this.conns.get(server);
      if (!me) return;
      this.conns.delete(server);
      this.broadcast({ t: 'peer-leave', id: me.id });
      // لو المضيف خرج، الغرفة تفضل مفتوحة وأول واحد يدخل بعد كده يبقى مضيف.
      this.state.storage.get('hostId').then((hostId) => {
        if (hostId && hostId === me.id) return this.state.storage.delete('hostId');
      }).catch(() => {});
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);

    return new Response(null, { status: 101, webSocket: client });
  }

  async handleMatch(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    if (!this.queue) this.queue = [];
    const name = (url.searchParams.get('name') || 'زائر').slice(0, 24);
    const owner = (url.searchParams.get('owner') || '').slice(0, 40);
    const entry = { ws: server, name, owner };
    this.queue.push(entry);
    this.matchBroadcast({ t: 'queued', waiting: this.queue.length });

    const drop = () => {
      this.queue = (this.queue || []).filter((q) => q !== entry);
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);
    server.addEventListener('message', async (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m && m.t === 'cancel') { drop(); try { server.close(); } catch (e) {} }
    });

    if (this.queue.length >= 2) {
      const a = this.queue.shift();
      const b = this.queue.shift();
      const roomId = crypto.randomUUID().replace(/-/g, '').slice(0, 8);
      const title = 'مكالمة سريعة ' + a.name + ' و' + b.name;
      try {
        await this.env.ROOM.get(this.env.ROOM.idFromName('lobby')).fetch('https://do/rooms', { method: 'POST', body: JSON.stringify({ id: roomId, title }) });
        await this.env.ROOM.get(this.env.ROOM.idFromName('room:' + roomId)).fetch('https://do/title', { method: 'POST', body: JSON.stringify({ title }) });
      } catch (e) {}
      const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
      send(a.ws, { t: 'matched', room: roomId, title });
      send(b.ws, { t: 'matched', room: roomId, title });
      setTimeout(() => { try { a.ws.close(); } catch (e) {} try { b.ws.close(); } catch (e) {} }, 1500);
    }

    return new Response(null, { status: 101, webSocket: client });
  }





  async handlePool(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    if (!this.pconns) this.pconns = new Map();
    const name = (url.searchParams.get('name') || 'لاعب').slice(0, 24);
    const me = { id: crypto.randomUUID().slice(0, 6), name };
    let g = this.pool || null;
    if (!g) { g = { players: [], started: false, turn: 0, balls: [], scores: [0, 0], winner: null, log: [] }; this.pool = g; }
    if (g.players.length >= 2) {
      try { server.send(JSON.stringify({ t: 'full', message: 'الماتش بدأ خلاص — اعمل ماتش جديد.' })); server.close(); } catch (e) {}
      return new Response(null, { status: 101, webSocket: client });
    }
    const seat = g.players.length;
    g.players.push({ id: me.id, name: name });
    this.pconns.set(server, { id: me.id, name: name, seat: seat });
    const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
    const view = (seatNow) => ({
      t: 'state', started: g.started, you: seatNow, turn: g.turn, balls: g.balls, scores: g.scores,
      players: g.players.map((p, i) => ({ name: p.name, seat: i })), winner: g.winner, log: g.log.slice(-4),
    });
    const broadcast = () => { for (const entry of this.pconns.entries()) send(entry[0], view(entry[1].seat)); };
    broadcast();

    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      const who = this.pconns.get(server);
      if (!who) return;
      if (m.t === 'start') {
        if (g.players.length < 2) { send(server, { t: 'error', message: 'محتاجين لاعب تاني.' }); return; }
        g.balls = poolRack();
        g.started = true; g.turn = 0; g.scores = [0, 0]; g.winner = null; g.log = ['الماتش بدأ'];
        broadcast();
      } else if (m.t === 'shoot') {
        if (!g.started || g.winner) return;
        if (who.seat !== g.turn) { send(server, { t: 'error', message: 'مش دورك.' }); return; }
        const angle = Number(m.angle);
        const power = Math.max(8, Math.min(100, Number(m.power) || 50));
        if (!Number.isFinite(angle)) return;
        const res = poolShoot(g.balls, angle, power);
        g.balls = res.balls;
        const scored = res.potted.filter((b) => b !== 0).length;
        g.scores[who.seat] = g.scores[who.seat] + scored;
        if (res.potted.indexOf(0) >= 0) g.log.push(g.players[who.seat].name + ' وقّع الكرة البيضا');
        if (scored) g.log.push(g.players[who.seat].name + ' سجّل ' + scored + ' كرة');
        const remaining = g.balls.filter((b) => b.id !== 0 && !b.potted).length;
        if (remaining === 0) {
          g.winner = g.scores[0] === g.scores[1] ? 'تعادل' : (g.scores[0] > g.scores[1] ? g.players[0].name : g.players[1].name);
          g.log.push('خلصت الكرات — ' + g.winner);
        } else if (!scored) {
          g.turn = (g.turn + 1) % 2;
        }
        broadcast();
      } else if (m.t === 'restart') {
        g.balls = []; g.started = false; g.scores = [0, 0]; g.winner = null; g.turn = 0; g.log = [];
        broadcast();
      }
    });
    const drop = () => {
      const who = this.pconns.get(server);
      if (!who) return;
      this.pconns.delete(server);
      if (this.pool) {
        this.pool.players = this.pool.players.filter((p) => p.id !== who.id);
        for (const entry of this.pconns.entries()) {
          send(entry[0], { t: 'state', started: this.pool.started, you: entry[1].seat, turn: this.pool.turn, balls: this.pool.balls,
            scores: this.pool.scores, players: this.pool.players.map((p, i) => ({ name: p.name, seat: i })),
            winner: this.pool.winner, log: this.pool.log.slice(-4) });
        }
      }
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleDomino(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    if (!this.dconns) this.dconns = new Map();
    const name = (url.searchParams.get('name') || 'لاعب').slice(0, 24);
    const me = { id: crypto.randomUUID().slice(0, 6), name };
    let g = this.domino || null;
    if (!g) { g = { players: [], started: false, turn: 0, board: [], left: null, right: null, boneyard: [], winner: null, log: [] }; this.domino = g; }
    if (g.started || g.players.length >= 4) {
      try { server.send(JSON.stringify({ t: 'full', message: 'اللعبة بدأت خلاص — اعمل لعبة جديدة.' })); server.close(); } catch (e) {}
      return new Response(null, { status: 101, webSocket: client });
    }
    const seat = g.players.length;
    g.players.push({ id: me.id, name, hand: [] });
    this.dconns.set(server, { ...me, seat });

    const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
    const view = (seatNow) => {
      const p = g.players[seatNow];
      return {
        t: 'state',
        started: g.started,
        you: seatNow,
        turn: g.turn,
        board: g.board,
        left: g.left,
        right: g.right,
        boneyard: g.boneyard.length,
        winner: g.winner,
        hand: p ? p.hand : [],
        players: g.players.map((x, i) => ({ name: x.name, count: x.hand.length, seat: i })),
        log: g.log.slice(-6)
      };
    };
    const broadcast = () => { for (const entry of this.dconns.entries()) send(entry[0], view(entry[1].seat)); };
    broadcast();

    const startIfReady = () => {
      if (g.started || g.players.length < 2) return;
      g.started = true;
      const all = [];
      for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) all.push({ a, b });
      for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = all[i]; all[i] = all[j]; all[j] = t; }
      const perPlayer = g.players.length === 2 ? 7 : 5;
      for (const p of g.players) p.hand = all.splice(0, perPlayer);
      g.boneyard = all;
      g.turn = 0;
      g.log.push('اللعبة بدأت — ' + g.players.length + ' لاعبين');
    };

    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      const who = this.dconns.get(server);
      if (!who) return;

      if (m.t === 'start') {
        if (g.players.length < 2) { send(server, { t: 'error', message: 'محتاجين لاعب تاني على الأقل.' }); return; }
        startIfReady();
        broadcast();
      } else if (m.t === 'play') {
        if (!g.started || g.winner) return;
        if (who.seat !== g.turn) { send(server, { t: 'error', message: 'مش دورك.' }); return; }
        const idx = Number(m.tile);
        const p = g.players[who.seat];
        const tile = p.hand[idx];
        if (!tile) return;
        const end = m.end === 'left' ? 'left' : 'right';
        if (g.board.length === 0) {
          g.board.push({ a: tile.a, b: tile.b });
          g.left = tile.a; g.right = tile.b;
        } else {
          if (end === 'left') {
            if (tile.a === g.left) { g.board.unshift({ a: tile.b, b: tile.a }); g.left = tile.b; }
            else if (tile.b === g.left) { g.board.unshift({ a: tile.a, b: tile.b }); g.left = tile.a; }
            else { send(server, { t: 'error', message: 'الحجر مش راكب على الطرف ده.' }); return; }
          } else {
            if (tile.a === g.right) { g.board.push({ a: tile.a, b: tile.b }); g.right = tile.b; }
            else if (tile.b === g.right) { g.board.push({ a: tile.b, b: tile.a }); g.right = tile.a; }
            else { send(server, { t: 'error', message: 'الحجر مش راكب على الطرف ده.' }); return; }
          }
        }
        p.hand.splice(idx, 1);
        g.log.push(p.name + ' لعب [' + tile.a + '|' + tile.b + ']');
        if (p.hand.length === 0) {
          g.winner = p.name;
          g.log.push(p.name + ' خلص أحجاره — كسب!');
        } else {
          g.turn = (g.turn + 1) % g.players.length;
        }
        broadcast();
      } else if (m.t === 'draw') {
        if (!g.started || g.winner) return;
        if (who.seat !== g.turn) { send(server, { t: 'error', message: 'مش دورك.' }); return; }
        const p = g.players[who.seat];
        if (g.boneyard.length === 0) {
          g.log.push(p.name + ' مالوش حركة ولا فيه أحجار في المخزن — الدور بيتنقل');
          g.turn = (g.turn + 1) % g.players.length;
        } else {
          p.hand.push(g.boneyard.pop());
          g.log.push(p.name + ' سحب حجر من المخزن');
        }
        broadcast();
      } else if (m.t === 'restart') {
        g.started = false; g.board = []; g.left = null; g.right = null; g.boneyard = []; g.winner = null; g.turn = 0; g.log = [];
        for (const p of g.players) p.hand = [];
        broadcast();
      }
    });

    const drop = () => {
      const who = this.dconns.get(server);
      if (!who) return;
      this.dconns.delete(server);
      if (this.domino) {
        this.domino.players = this.domino.players.filter((p) => p.id !== who.id);
        this.domino.players.forEach((p, i) => { p.seat = i; });
        if (this.domino.turn >= this.domino.players.length) this.domino.turn = 0;
        for (const entry of this.dconns.entries()) {
          send(entry[0], { t: 'state', started: this.domino.started, you: entry[1].seat, turn: this.domino.turn, board: this.domino.board,
            left: this.domino.left, right: this.domino.right, boneyard: this.domino.boneyard.length, winner: this.domino.winner,
            hand: (this.domino.players[entry[1].seat] || {}).hand || [],
            players: this.domino.players.map((x, i) => ({ name: x.name, count: x.hand.length, seat: i })), log: this.domino.log.slice(-6) });
        }
      }
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleLudo(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    if (!this.lconns) this.lconns = new Map();
    const name = (url.searchParams.get('name') || 'لاعب').slice(0, 24);
    const me = { id: crypto.randomUUID().slice(0, 6), name };
    let g = this.ludo || null;
    if (!g) { g = { players: [], turn: 0, dice: 0, rolled: false, winner: null, log: [] }; this.ludo = g; }
    if (g.players.length >= 4) {
      try { server.send(JSON.stringify({ t: 'full', message: 'اللعبة مليانة — ٤ لاعبين بالكتير.' })); server.close(); } catch (e) {}
      return new Response(null, { status: 101, webSocket: client });
    }
    const seat = g.players.length;
    g.players.push({ id: me.id, name, seat, tokens: [-1, -1, -1, -1], home: 0 });
    this.lconns.set(server, { ...me, seat });
    const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
    const snapshot = (ws, extra) => send(ws, Object.assign({ t: 'state', players: g.players, turn: g.turn, dice: g.dice, rolled: g.rolled, winner: g.winner, you: (this.lconns.get(ws) || {}).seat, log: g.log.slice(-6) }, extra || {}));
    const broadcast = () => { for (const ws of this.lconns.keys()) snapshot(ws); };
    broadcast();

    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      const who = this.lconns.get(server);
      if (!who) return;
      if (m.t === 'roll') {
        if (g.winner) return;
        if (g.players.length < 2) { send(server, { t: 'error', message: 'مستنيين لاعب تاني يدخل.' }); return; }
        if (who.seat !== g.turn) { send(server, { t: 'error', message: 'مش دورك.' }); return; }
        if (g.rolled) { send(server, { t: 'error', message: 'ارمى مرة واحدة في الدور.' }); return; }
        g.dice = 1 + Math.floor(Math.random() * 6);
        g.rolled = true;
        const p = g.players[who.seat];
        const legal = legalMoves(p, g.dice);
        if (legal.length === 0) {
          g.log.push(p.name + ' رمى ' + g.dice + ' — مفيش حركة');
          g.rolled = false;
          g.dice = 0;
          g.turn = (g.turn + 1) % g.players.length;
        }
        broadcast();
      } else if (m.t === 'move') {
        if (g.winner || !g.rolled) return;
        if (who.seat !== g.turn) { send(server, { t: 'error', message: 'مش دورك.' }); return; }
        const idx = Number(m.token);
        const p = g.players[who.seat];
        if (!(idx >= 0 && idx < 4)) return;
        if (!legalMoves(p, g.dice).includes(idx)) { send(server, { t: 'error', message: 'الحركة دي مش مسموحة.' }); return; }
        const cur = p.tokens[idx];
        p.tokens[idx] = (cur < 0) ? 0 : cur + g.dice;
        if (p.tokens[idx] === 56) { p.home += 1; g.log.push(p.name + ' وصّل حجر للبيت'); }
        // أكل: لو الحجر على المسار وبعد خطوات، نشوف لو فيه خصم في نفس الخانة
        const abs = absCell(p.seat, p.tokens[idx]);
        if (abs !== null && !SAFE_CELLS.includes(abs)) {
          for (const other of g.players) {
            if (other.seat === p.seat) continue;
            for (let t = 0; t < 4; t++) {
              const oAbs = absCell(other.seat, other.tokens[t]);
              if (oAbs !== null && oAbs === abs) {
                other.tokens[t] = -1;
                g.log.push(p.name + ' أكل حجر ' + other.name);
              }
            }
          }
        }
        g.log.push(p.name + ' رمى ' + g.dice + ' وحرّك حجر ' + (idx + 1));
        if (p.home >= 4) { g.winner = p.name; }
        g.rolled = false;
        const extra = g.dice === 6 && !g.winner;
        g.dice = 0;
        if (!extra) g.turn = (g.turn + 1) % g.players.length;
        broadcast();
      } else if (m.t === 'restart') {
        for (const p of g.players) { p.tokens = [-1, -1, -1, -1]; p.home = 0; }
        g.turn = 0; g.dice = 0; g.rolled = false; g.winner = null; g.log = [];
        broadcast();
      }
    });
    const drop = () => {
      const who = this.lconns.get(server);
      if (!who) return;
      this.lconns.delete(server);
      if (this.ludo) {
        this.ludo.players = this.ludo.players.filter((p) => p.id !== who.id);
        this.ludo.players.forEach((p, i) => { p.seat = i; });
        if (this.ludo.turn >= this.ludo.players.length) this.ludo.turn = 0;
        for (const ws of this.lconns.keys()) {
          const seatNow = (this.lconns.get(ws) || {}).seat;
          send(ws, { t: 'state', players: this.ludo.players, turn: this.ludo.turn, dice: this.ludo.dice, rolled: this.ludo.rolled, winner: this.ludo.winner, you: seatNow, log: this.ludo.log.slice(-6) });
        }
      }
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleSnake(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    if (!this.sconns) this.sconns = new Map();
    const name = (url.searchParams.get('name') || 'لاعب').slice(0, 24);
    const me = { id: crypto.randomUUID().slice(0, 6), name };
    let g = this.snake || null;
    if (!g) { g = { players: [], turn: 0, lastRoll: 0, winner: null }; this.snake = g; }
    if (g.players.length >= 4) {
      try { server.send(JSON.stringify({ t: 'full', message: 'الغرفة مليانة — ٤ لاعبين بالكتير.' })); server.close(); } catch (e) {}
      return new Response(null, { status: 101, webSocket: client });
    }
    const seat = g.players.length;
    g.players.push({ id: me.id, name, pos: 0 });
    this.sconns.set(server, { ...me, seat });
    const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
    const broadcast = () => {
      for (const entry of this.sconns.entries()) {
        send(entry[0], { t: 'state', players: g.players, turn: g.turn, lastRoll: g.lastRoll, winner: g.winner, you: entry[1].seat });
      }
    };
    broadcast();
    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      const who = this.sconns.get(server);
      if (!who) return;
      if (m.t === 'roll') {
        if (g.winner) return;
        if (who.seat !== g.turn) { send(server, { t: 'error', message: 'مش دورك.' }); return; }
        if (g.players.length < 2) { send(server, { t: 'error', message: 'مستنيين لاعب تاني يدخل.' }); return; }
        const roll = 1 + Math.floor(Math.random() * 6);
        g.lastRoll = roll;
        const p = g.players[who.seat];
        let pos = p.pos + roll;
        if (pos > 100) pos = p.pos;
        const jump = SNAKES[pos];
        if (jump) pos = jump;
        p.pos = pos;
        if (pos === 100) g.winner = p.name;
        g.turn = (g.turn + 1) % g.players.length;
        broadcast();
      } else if (m.t === 'restart') {
        for (const p of g.players) p.pos = 0;
        g.turn = 0; g.lastRoll = 0; g.winner = null;
        broadcast();
      }
    });
    const drop = () => {
      const who = this.sconns.get(server);
      if (!who) return;
      this.sconns.delete(server);
      if (this.snake) {
        this.snake.players = this.snake.players.filter((p) => p.id !== who.id);
        if (this.snake.turn >= this.snake.players.length) this.snake.turn = 0;
        for (const entry of this.sconns.entries()) send(entry[0], { t: 'state', players: this.snake.players, turn: this.snake.turn, lastRoll: this.snake.lastRoll, winner: this.snake.winner, you: entry[1].seat });
      }
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleCandy(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();
    if (!this.cconns) this.cconns = new Map();
    const name = (url.searchParams.get('name') || 'لاعب').slice(0, 24);
    this.cconns.set(server, { name: name });
    const send = (obj) => { try { server.send(JSON.stringify(obj)); } catch (e) {} };
    let g = this.candy || null;
    if (!g) { g = { level: 1, score: 0, moves: CANDY_MOVES, board: candyFreshBoard(), won: false, over: false, msg: '' }; this.candy = g; }
    const view = () => ({ t: 'state', level: g.level, score: g.score, moves: g.moves, target: candyTarget(g.level),
      board: g.board, won: g.won, over: g.over, msg: g.msg });
    const resetLevel = (lv) => { g.level = lv; g.score = 0; g.moves = CANDY_MOVES; g.board = candyFreshBoard(); g.won = false; g.over = false; g.msg = ''; };
    send(view());

    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (m.t === 'swap') {
        if (g.won || g.over || g.moves <= 0) { send({ t: 'error', message: 'المستوى خلص — اضغط المستوى التالي أو إعادة.' }); return; }
        const a = Number(m.a), b = Number(m.b);
        if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0 || a >= CANDY_W * CANDY_H || b >= CANDY_W * CANDY_H || a === b) return;
        const ra = Math.floor(a / CANDY_W), ca = a % CANDY_W, rb = Math.floor(b / CANDY_W), cb = b % CANDY_W;
        if (Math.abs(ra - rb) + Math.abs(ca - cb) !== 1) { send({ t: 'error', message: 'التبديل بين مربعين جنب بعض بس.' }); return; }
        const tmp = g.board[a]; g.board[a] = g.board[b]; g.board[b] = tmp;
        if (!candyMatches(g.board).length) {
          const back = g.board[a]; g.board[a] = g.board[b]; g.board[b] = back;
          g.msg = 'التبديل ده مش بيعمل صف — جرّب غيره.';
          send(view());
          return;
        }
        g.moves -= 1;
        const res = candyResolve(g.board);
        g.score += res.score;
        if (!candyHasMove(g.board)) { g.board = candyFreshBoard(); res.reshuffled = true; }
        g.msg = res.cascades > 1 ? ('سلسلة ×' + res.cascades + ' — ' + res.score + ' نقطة') : ('+' + res.score + ' نقطة');
        if (res.reshuffled) g.msg += ' — الشبكة اتغيرت عشان مفيش حركة';
        if (g.score >= candyTarget(g.level)) { g.won = true; g.msg = 'خلصت المستوى! ' + g.score + ' نقطة'; }
        else if (g.moves <= 0) { g.over = true; g.msg = 'خلصت الحركات — ' + g.score + ' من ' + candyTarget(g.level); }
        send(view());
      } else if (m.t === 'restart') {
        resetLevel(g.level);
        send(view());
      } else if (m.t === 'next') {
        if (!g.won) { send({ t: 'error', message: 'لسه ما خلصتش المستوى.' }); return; }
        resetLevel(g.level + 1);
        send(view());
      } else if (m.t === 'first') {
        resetLevel(1);
        send(view());
      }
    });
    server.addEventListener('close', () => { this.cconns.delete(server); });
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleGame(request, url) {
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'upgrade_required' }, 426);
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    server.accept();

    if (!this.gconns) this.gconns = new Map();
    const name = (url.searchParams.get('name') || 'لاعب').slice(0, 24);
    const me = { id: crypto.randomUUID().slice(0, 6), name };

    let g = this.game || null;
    if (!g) {
      g = { board: Array(9).fill(''), turn: 'X', players: {}, winner: null, score: { X: 0, O: 0 } };
      this.game = g;
    }
    let side = null;
    if (!g.players.X) side = 'X';
    else if (!g.players.O) side = 'O';
    if (!side) {
      try { server.send(JSON.stringify({ t: 'full', message: 'اللعبة دي مليانة — اعمل لعبة جديدة.' })); server.close(); } catch (e) {}
      return new Response(null, { status: 101, webSocket: client });
    }
    g.players[side] = me.id;
    this.gconns.set(server, { ...me, side });

    const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
    const broadcastState = () => {
      for (const entry of this.gconns.entries()) {
        send(entry[0], { t: 'state', board: g.board, turn: g.turn, winner: g.winner, you: entry[1].side, score: g.score,
          players: { X: this.playerName(g.players.X), O: this.playerName(g.players.O) } });
      }
    };
    this.playerName = (id) => {
      for (const c of (this.gconns || new Map()).values()) if (c.id === id) return c.name;
      return '';
    };
    broadcastState();

    server.addEventListener('message', (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      const who = this.gconns.get(server);
      if (!who) return;
      if (m.t === 'move') {
        const i = Number(m.i);
        if (!(i >= 0 && i < 9)) return;
        if (g.winner) return;
        if (g.turn !== who.side) { send(server, { t: 'error', message: 'مش دورك.' }); return; }
        if (g.board[i] !== '') return;
        g.board[i] = who.side;
        g.winner = winnerOfBoard(g.board);
        if (!g.winner && g.board.every((c) => c !== '')) g.winner = 'draw';
        if (g.winner === 'X' || g.winner === 'O') g.score[g.winner] += 1;
        g.turn = g.turn === 'X' ? 'O' : 'X';
        broadcastState();
      } else if (m.t === 'restart') {
        g.board = Array(9).fill(''); g.turn = 'X'; g.winner = null;
        broadcastState();
      } else if (m.t === 'leave') {
        try { server.close(); } catch (e) {}
      }
    });

    const drop = () => {
      const who = this.gconns.get(server);
      if (!who) return;
      this.gconns.delete(server);
      if (g && g.players[who.side] === who.id) g.players[who.side] = null;
      for (const entry of this.gconns.entries()) send(entry[0], { t: 'opponent-left', message: 'الطرف التاني خرج من اللعبة.' });
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);

    return new Response(null, { status: 101, webSocket: client });
  }

  matchBroadcast(obj) {
    const data = JSON.stringify(obj);
    for (const q of (this.queue || [])) { try { q.ws.send(data); } catch (e) {} }
  }

  iceServers() {
    const list = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
    const urls = (this.env.TURN_URLS || '').split(',').map((x) => x.trim()).filter(Boolean);
    if (urls.length && this.env.TURN_USERNAME && this.env.TURN_CREDENTIAL) {
      list.push({ urls, username: this.env.TURN_USERNAME, credential: this.env.TURN_CREDENTIAL });
    }
    return list;
  }

  broadcast(obj, except) {
    const data = JSON.stringify(obj);
    for (const ws of this.conns.keys()) {
      if (ws === except) continue;
      try { ws.send(data); } catch (e) {}
    }
  }
}

const MESSAGES_PAGE = String.raw`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>الرسايل — وصلة</title>
<style>
:root{--bg:#0b0e13;--card:#141a25;--line:#222b3a;--text:#e9edf4;--muted:#8e9bb0;--accent:#5b8cff;--accent2:#8b5cf6}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,'Segoe UI',Tahoma,sans-serif;height:100vh;display:flex;flex-direction:column}
header{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line);font-size:15px}
header a{color:var(--muted);text-decoration:none;font-size:18px}
.list{flex:1;overflow-y:auto;padding:12px 16px;max-width:560px;width:100%;margin:0 auto}
.thread{display:flex;justify-content:space-between;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;margin-bottom:8px;text-decoration:none;color:var(--text);font-size:13.5px}
.thread .p{font-weight:700}
.thread .b{color:var(--muted);font-size:12px;margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:230px}
.chat{flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:8px;max-width:560px;width:100%;margin:0 auto}
.msg{max-width:78%;padding:9px 12px;border-radius:14px;font-size:13.5px;line-height:1.6;background:#1a2230;align-self:flex-start}
.msg.me{background:linear-gradient(135deg,var(--accent),var(--accent2));align-self:flex-end;color:#fff}
.bar{position:fixed;inset-inline:0;bottom:0;background:#0f141d;border-top:1px solid var(--line);display:flex;justify-content:space-around;align-items:center;padding:8px 6px;max-width:560px;margin:0 auto;z-index:5}
.bar a{color:var(--muted);text-decoration:none;font-size:10.5px;display:flex;flex-direction:column;align-items:center;gap:2px}
.bar a.on{color:var(--text)}
.composer{display:flex;gap:8px;padding:10px 16px 16px;border-top:1px solid var(--line);max-width:560px;width:100%;margin:0 auto}
input{flex:1;padding:12px;border-radius:12px;border:1px solid #2a3444;background:#0f141d;color:var(--text);font:inherit}
button{padding:0 18px;border:0;border-radius:12px;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;font:inherit;font-weight:700}
.empty{color:var(--muted);font-size:13px;text-align:center;margin-top:30px}
</style></head><body>
<header><a href="/">↩</a><span id="title">الرسايل</span></header>
<div id="list" class="list"></div>
<div id="chat" class="chat" style="display:none"></div>
<div class="composer" id="composer" style="display:none">
  <input id="msg" placeholder="اكتب رسالة..." maxlength="500" onkeydown="if(event.key==='Enter')send()">
  <button onclick="send()">إرسال</button>
</div>
<script>
const me = localStorage.getItem('wisla_owner') || '';
const qs = new URLSearchParams(location.search);
const peer = qs.get('with') || '';
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let names = {};
async function loadNames(list){
  for(const p of list){ if(names[p]) continue;
    try{ const d = await (await fetch('/api/profile?owner='+encodeURIComponent(p))).json(); names[p] = (d.profile||{}).name || p; }catch(e){ names[p]=p; }
  }
}
async function loadList(){
  const d = await (await fetch('/api/dms?owner='+encodeURIComponent(me))).json();
  const threads = d.threads || [];
  await loadNames(threads.map(function(t){return t.peer;}));
  document.getElementById('list').innerHTML = threads.length ? threads.map(function(t){
    return '<a class="thread" href="/messages?with='+encodeURIComponent(t.peer)+'"><div><div class="p">'+esc(names[t.peer]||t.peer)+'</div><div class="b">'+esc(t.body)+'</div></div><span class="b">'+t.created_at.slice(11,16)+'</span></a>';
  }).join('') : '<div class="empty">مفيش رسايل لسه. تقدر تفتح بروفايل أي حد وتكلمه.</div>';
}
async function loadThread(){
  const d = await (await fetch('/api/dms?owner='+encodeURIComponent(me)+'&with='+encodeURIComponent(peer))).json();
  const msgs = d.messages || [];
  const el = document.getElementById('chat');
  el.innerHTML = msgs.map(function(m){ return '<div class="msg '+(m.from_owner===me?'me':'')+'">'+esc(m.body)+'</div>'; }).join('') || '<div class="empty">ابدأ المحادثة</div>';
  el.scrollTop = el.scrollHeight;
}
async function send(){
  const v = (document.getElementById('msg').value||'').trim();
  if(!v) return;
  const r = await fetch('/api/dms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:me,to:peer,body:v})});
  if(r.ok){ document.getElementById('msg').value=''; loadThread(); }
  else { const d = await r.json(); alert(d.message || 'مش قادر أبعت.'); }
}
if(peer){
  document.getElementById('list').style.display='none';
  document.getElementById('chat').style.display='flex';
  document.getElementById('composer').style.display='flex';
  fetch('/api/profile?owner='+encodeURIComponent(peer)).then(function(r){return r.json();}).then(function(d){ document.getElementById('title').textContent = (d.profile||{}).name || 'محادثة'; });
  loadThread(); setInterval(loadThread, 4000);
} else { loadList(); setInterval(loadList, 6000); }
</script><div class="bar">
  <a href="/"><span style="font-size:19px">🏠</span>الغرف</a>
  <a class="on" href="/messages"><span style="font-size:19px">💬</span>الرسايل</a>
  <a href="/leaderboard"><span style="font-size:19px">🏆</span>الترتيب</a>
  <a href="/u"><span style="font-size:19px">👤</span>حسابي</a>
</div>
</body></html>`;

const PROFILE_PAGE = String.raw`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>بروفايل — وصلة</title>
<style>
:root{--bg:#0b0e13;--card:#141a25;--line:#222b3a;--text:#e9edf4;--muted:#8e9bb0;--accent:#5b8cff;--accent2:#8b5cf6}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;padding-bottom:80px}
.wrap{max-width:560px;margin:0 auto;padding:14px 14px 0}
.topbar{display:flex;align-items:center;justify-content:space-between;color:var(--muted);font-size:12.5px;margin-bottom:8px}
.topbar a{color:var(--muted);text-decoration:none;font-size:18px}
.head{display:flex;align-items:center;gap:14px;margin:6px 0 14px}
.ava{width:76px;height:76px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent2));display:grid;place-items:center;font-size:30px;font-weight:800;flex:0 0 auto}
.who{flex:1}
.name{font-size:19px;font-weight:700;display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.uid{color:var(--muted);font-size:11.5px;margin-top:2px}
.badge{display:inline-flex;align-items:center;gap:4px;background:#1b2433;border:1px solid var(--line);color:#c8d4e6;font-size:11px;padding:2px 8px;border-radius:999px}
.badge.gold{background:linear-gradient(135deg,#f5b942,#e58b2a);color:#2a1a00;border:0;font-weight:800}
.stats{display:grid;grid-template-columns:repeat(4,1fr);background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px 6px;text-align:center;margin-bottom:14px}
.stats b{display:block;font-size:16px}
.stats span{font-size:11px;color:var(--muted)}
.rows{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;margin-bottom:12px}
.row{display:flex;align-items:center;gap:10px;padding:14px;border-bottom:1px solid var(--line);color:var(--text);text-decoration:none;font-size:14px}
.row:last-child{border-bottom:0}
.row .ic{width:22px;text-align:center;font-size:16px}
.row .ar{margin-inline-start:auto;color:#5c6879;font-size:16px}
.row.soon{opacity:.55}
.soon-tag{font-size:10px;background:#1b2433;border:1px solid var(--line);color:var(--muted);padding:2px 7px;border-radius:999px;margin-inline-start:auto}
.vip{background:linear-gradient(135deg,#2a2410,#3a2a08);border:1px solid #6b5320;border-radius:14px;padding:14px;display:flex;align-items:center;gap:10px;margin-bottom:12px;text-decoration:none;color:#ffe6a8}
.vip .t{flex:1}
.vip .t b{display:block;font-size:14.5px}
.vip .t span{font-size:11.5px;color:#c8a86a}
.bar{position:fixed;inset-inline:0;bottom:0;background:#0f141d;border-top:1px solid var(--line);display:flex;justify-content:space-around;align-items:center;padding:8px 6px;max-width:560px;margin:0 auto}
.bar a{color:var(--muted);text-decoration:none;font-size:11px;display:flex;flex-direction:column;align-items:center;gap:3px}
.bar a.on{color:var(--text)}
.bar .cam{width:52px;height:52px;border-radius:50%;background:linear-gradient(135deg,var(--accent),var(--accent2));display:grid;place-items:center;font-size:22px;color:#fff;text-decoration:none;margin-top:-14px}
.muted{color:var(--muted);font-size:12px}
</style></head><body>
<div class="wrap">
  <div class="topbar"><a href="/" title="رجوع">↩</a><span id="country">مصر 🇪🇬</span></div>
  <div class="head">
    <div class="ava" id="ava">🙂</div>
    <div class="who">
      <div class="name"><span id="pname">...</span><span id="vipbadge"></span></div>
      <div class="uid">ID: <span id="pid">—</span></div>
      <div style="margin-top:6px" id="badges"></div>
    </div>
  </div>
  <div class="stats">
    <div><b id="sFollow">0</b><span>متابعين</span></div>
    <div><b id="sFollowing">0</b><span>متابعون</span></div>
    <div><b id="sDiamonds">0</b><span>💎 الواردة</span></div>
    <div><b id="sSent">0</b><span>🪙 تم الإرسال</span></div>
  </div>
  <div id="followWrap"></div>
  <div class="rows">
    <div class="row soon"><span class="ic">📝</span><span>منشوراتي</span><span class="soon-tag">قريبًا</span></div>
    <div class="row soon"><span class="ic">👨‍👩‍👧</span><span>العائلة</span><span class="soon-tag">قريبًا</span></div>
    <div class="row soon"><span class="ic">🪙</span><span>شراء العملات</span><span class="soon-tag">قريبًا</span></div>
    <div class="row soon"><span class="ic">🛍️</span><span>المتجر</span><span class="soon-tag">قريبًا</span></div>
  </div>
  <a class="vip" href="#" onclick="alert('الترقية بتيجي من قيمة الهدايا اللي بتبعتها.');return false">
    <span style="font-size:22px">👑</span>
    <span class="t"><b id="vipTitle">قم بالترقية الآن</b><span id="vipSub">اجمع عملات وابعت هدايا وارتقِ</span></span>
    <span>‹</span>
  </a>
  <div class="rows">
    <div class="row"><span class="ic">🎖️</span><span>مستوى المستخدم</span><span class="ar" id="levelVal">‹</span></div>
    <div class="row soon"><span class="ic">📹</span><span>إعدادات المكالمات الخاصة</span><span class="soon-tag">قريبًا</span></div>
    <a class="row" href="/leaderboard"><span class="ic">🏆</span><span>أفضل الداعمين</span><span class="ar">‹</span></a>
  </div>
  <div class="rows" id="giftBox" style="display:none">
    <div style="padding:12px 14px;font-size:12.5px;color:var(--muted)">آخر الهدايا المستلمة</div>
    <div id="gifts" style="padding:0 14px 12px;font-size:13px;color:#c8d4e6"></div>
  </div>
  <div class="rows" id="editBox" style="display:none;padding:14px">
    <div class="muted" style="margin-bottom:6px">تعديل بروفايلك</div>
    <input id="ename" maxlength="24" placeholder="الاسم" style="width:100%;padding:11px;border-radius:11px;border:1px solid #2a3444;background:#0f141d;color:#e9edf4;font:inherit;margin-top:8px">
    <input id="eavatar" maxlength="4" placeholder="إيموجي كصورة" style="width:100%;padding:11px;border-radius:11px;border:1px solid #2a3444;background:#0f141d;color:#e9edf4;font:inherit;margin-top:8px">
    <input id="ebio" maxlength="120" placeholder="نبذة قصيرة" style="width:100%;padding:11px;border-radius:11px;border:1px solid #2a3444;background:#0f141d;color:#e9edf4;font:inherit;margin-top:8px">
    <button onclick="saveProfile()" style="width:100%;padding:12px;border-radius:12px;border:0;background:linear-gradient(135deg,#5b8cff,#8b5cf6);color:#fff;font:inherit;font-weight:700;margin-top:10px">حفظ</button>
  </div>
</div>
<div class="bar">
  <a href="/"><span style="font-size:19px">🏠</span>الغرف</a>
  <a href="/messages"><span style="font-size:19px">💬</span>الرسايل</a>
  <a class="cam" href="/" title="اعمل غرفة">📹</a>
  <a href="/leaderboard"><span style="font-size:19px">🏆</span>الترتيب</a>
  <a class="on" href="/u"><span style="font-size:19px">👤</span>حسابي</a>
</div>
<script>
const qs = new URLSearchParams(location.search);
const me = localStorage.getItem('wisla_owner') || '';
let target = qs.get('owner') || me;
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const VIP_NAMES = ['عضو جديد','VIP ١','VIP ٢','VIP ٣','VIP ٤'];
async function load(){
  const d = await (await fetch('/api/profile?owner='+encodeURIComponent(target)+'&me='+encodeURIComponent(me))).json();
  const p = d.profile || {};
  document.getElementById('ava').textContent = p.avatar || '🙂';
  document.getElementById('pname').textContent = p.name || 'مستخدم';
  document.getElementById('pid').textContent = (target || '').toUpperCase();
  document.getElementById('sFollow').textContent = d.followers;
  document.getElementById('sFollowing').textContent = d.following;
  document.getElementById('sDiamonds').textContent = d.coinsReceived || 0;
  document.getElementById('sSent').textContent = d.spent || 0;
  document.getElementById('vipbadge').innerHTML = d.vip ? '<span class="badge gold">V'+d.vip+'</span>' : '';
  const badges = [];
  if (d.followers >= 10) badges.push('<span class="badge">🏅 المعجبون</span>');
  if (d.vip) badges.push('<span class="badge">'+VIP_NAMES[d.vip]+'</span>');
  if (d.giftsReceived) badges.push('<span class="badge">🎁 '+d.giftsReceived+' هدية</span>');
  document.getElementById('badges').innerHTML = badges.join(' ');
  document.getElementById('levelVal').textContent = VIP_NAMES[d.vip] || 'عضو جديد';
  document.getElementById('vipTitle').textContent = d.vip ? ('أنت ' + VIP_NAMES[d.vip]) : 'قم بالترقية الآن';
  document.getElementById('vipSub').textContent = 'المستوى الجاي عند ' + d.next + ' 🪙';
  const fw = document.getElementById('followWrap');
  if (target !== me && me) {
    fw.innerHTML = '<button onclick="toggleFollow()" style="width:100%;padding:12px;border-radius:12px;border:0;background:linear-gradient(135deg,#5b8cff,#8b5cf6);color:#fff;font:inherit;font-weight:700;margin-bottom:12px">'+(d.followingMe?'إلغاء المتابعة':'متابعة')+'</button>';
  } else if (target === me) {
    fw.innerHTML = '<button onclick="showEdit()" style="width:100%;padding:12px;border-radius:12px;border:1px solid #222b3a;background:#1a2230;color:#e9edf4;font:inherit;font-weight:700;margin-bottom:12px">تعديل بروفايلي</button>';
  }
  if ((d.recentGifts||[]).length) {
    document.getElementById('giftBox').style.display='block';
    document.getElementById('gifts').innerHTML = d.recentGifts.map(function(g){ return '<div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid #1c2432"><span>'+esc(g.gift_id)+'</span><span>'+g.amount+' 💎</span></div>'; }).join('');
  }
}
function showEdit(){ document.getElementById('editBox').style.display='block'; }
async function toggleFollow(){
  await fetch('/api/follow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:me,target:target,on:true})});
  load();
}
async function saveProfile(){
  await fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:me,name:document.getElementById('ename').value,avatar:document.getElementById('eavatar').value,bio:document.getElementById('ebio').value})});
  target = me; load();
}
load();
</script></body></html>`;

const LEADERBOARD = String.raw`<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>الترتيب — غرف وصلة</title>
<style>
body{margin:0;background:#0b0e13;color:#e9edf4;font-family:system-ui,'Segoe UI',Tahoma,sans-serif}
.wrap{max-width:560px;margin:0 auto;padding:16px}
h1{font-size:18px;margin:6px 0 4px}
.sub{color:#8e9bb0;font-size:12.5px;margin-bottom:14px}
.tabs{display:flex;gap:8px;margin-bottom:14px}
.tab{flex:1;text-align:center;padding:9px;border-radius:11px;background:#141a25;border:1px solid #222b3a;color:#e9edf4;font-size:13px;text-decoration:none}
.tab.on{background:linear-gradient(135deg,#5b8cff,#8b5cf6);border-color:transparent;color:#fff;font-weight:700}
.card{background:#141a25;border:1px solid #222b3a;border-radius:14px;padding:12px;margin-bottom:12px}
.card h2{font-size:14px;margin:0 0 8px;color:#9fb6e6}
.row{display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid #1c2432;font-size:13px}
.row:last-child{border-bottom:0}
.rk{color:#8e9bb0;width:22px;display:inline-block}
.empty{color:#8e9bb0;font-size:12.5px}
a.back{color:#5b8cff;font-size:12.5px;text-decoration:none}
</style></head><body><div class="wrap">
<h1>الترتيب وأفضل الداعمين</h1>
<div class="sub">الترتيب بيتحسب من قيمة الهدايا المرسلة في الغرف.</div>
<div class="tabs">
<a class="tab" data-r="24h" href="/leaderboard?range=24h">٢٤ ساعة</a>
<a class="tab" data-r="7d" href="/leaderboard?range=7d">٧ أيام</a>
<a class="tab" data-r="all" href="/leaderboard?range=all">كل الوقت</a>
</div>
<div class="card"><h2>أفضل الداعمين (اللي بيبعتوا)</h2><div id="top" class="empty">...</div></div>
<div class="card"><h2>أكتر ناس بتستقبل هدايا</h2><div id="recv" class="empty">...</div></div>
<p><a class="back" href="/">رجوع للغرف</a></p>
</div>
<script>
const range = new URLSearchParams(location.search).get('range') || '24h';
document.querySelectorAll('.tab').forEach(function(t){ if(t.dataset.r===range) t.classList.add('on'); });
const esc=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function rows(list){
  if(!list || !list.length) return '<div class="empty">لسه مفيش بيانات.</div>';
  return list.map(function(x,i){ return '<div class="row"><span><span class="rk">'+(i+1)+'</span>'+esc(x.owner)+'</span><span>'+x.total+' 🪙 · '+x.gifts+' هدية</span></div>'; }).join('');
}
fetch('/api/leaderboard?range='+range).then(r=>r.json()).then(function(d){
  document.getElementById('top').innerHTML = rows(d.top);
  document.getElementById('recv').innerHTML = rows(d.received);
}).catch(function(){ document.getElementById('top').textContent='مش قادر أجيب الترتيب.'; });
</script></body></html>`;

const PAGE = String.raw`<!doctype html>
<html lang="ar" dir="rtl"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<title>غرف وصلة الصوتية</title>
<style>
:root{--bg:#0b0e13;--card:#141a25;--line:#222b3a;--text:#e9edf4;--muted:#8e9bb0;--accent:#5b8cff;--accent2:#8b5cf6;--danger:#e5484d;--ok:#3ecf8e}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font-family:system-ui,-apple-system,'Segoe UI',Tahoma,sans-serif;height:100vh;display:flex;flex-direction:column}
button{font:inherit;cursor:pointer;border:0}
.wrap{max-width:560px;width:100%;margin:0 auto;padding:16px}
header{display:flex;align-items:center;gap:10px;padding:14px 16px;border-bottom:1px solid var(--line)}
.mark{width:32px;height:32px;border-radius:10px;background:linear-gradient(135deg,var(--accent),var(--accent2));display:grid;place-items:center;font-weight:800}
h1{font-size:17px;margin:0}
.sub{color:var(--muted);font-size:12.5px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:10px}
input{width:100%;padding:12px;border-radius:11px;border:1px solid #2a3444;background:#0f141d;color:var(--text);font:inherit;margin-bottom:10px}
.btn{padding:12px 16px;border-radius:12px;background:linear-gradient(135deg,var(--accent),var(--accent2));color:#fff;font-weight:700;width:100%}
.btn.ghost{background:#1a2230;border:1px solid var(--line)}
.btn.mic{background:var(--ok);color:#06210f}
.btn.micoff{background:#1a2230;color:var(--text);border:1px solid var(--line)}
.btn.leave{background:var(--danger);color:#fff}
.room{display:flex;align-items:center;justify-content:space-between;gap:10px}
.room b{font-size:14.5px}
.room .meta{color:var(--muted);font-size:12px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin:14px 0}
.seat{background:#101724;border:1px solid var(--line);border-radius:14px;padding:10px 6px;text-align:center;min-height:76px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px}
.seat.on{border-color:#2b6b45;background:#0f1f18}
.seat.me{border-color:var(--accent)}
.avatar{width:34px;height:34px;border-radius:50%;background:#243049;display:grid;place-items:center;font-weight:700;font-size:13px}
.seat.on .avatar{background:linear-gradient(135deg,var(--accent),var(--accent2))}
.seat .nm{font-size:11.5px;color:var(--text);max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.seat .st{font-size:10.5px;color:var(--muted)}
.chat{flex:1;overflow-y:auto;border-top:1px solid var(--line);padding:10px 16px;display:flex;flex-direction:column;gap:8px}
.msg{font-size:13.5px;line-height:1.6}
.msg b{color:#9fb6e6;font-weight:600}
.msg .tm{color:#5f6b7d;font-size:10.5px;margin-inline-start:6px}
.composer{display:flex;gap:8px;padding:10px 16px 16px;border-top:1px solid var(--line)}
.composer input{margin:0}
.composer button{width:auto;padding:0 18px}
.controls{display:flex;gap:10px;padding:0 16px 12px}
.toolbar{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
.tb{background:#1a2230;border:1px solid var(--line);color:var(--text);padding:7px 10px;border-radius:10px;font-size:12px}
.tb.on{background:#2b6b45;border-color:#2b6b45}
.host{display:flex;flex-direction:column;gap:6px}
.modal{position:fixed;inset:0;background:rgba(0,0,0,.65);display:flex;align-items:center;justify-content:center;z-index:50}
.modalbox{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:16px;width:280px}
.modaltitle{font-size:14px;margin-bottom:10px;text-align:center}
.giftgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.giftbtn{background:#101724;border:1px solid var(--line);border-radius:12px;padding:8px 4px;color:var(--text);display:flex;flex-direction:column;align-items:center;gap:2px}
.giftbtn .ge{font-size:22px}
.giftbtn .gp{font-size:10.5px;color:var(--muted)}
.pkbar{display:flex;align-items:center;justify-content:space-between;gap:8px;background:linear-gradient(90deg,#1b2333,#2a1b33);border:1px solid var(--line);border-radius:12px;padding:8px 10px;margin:8px 0;font-size:12.5px}
.pkbar .s{font-weight:800;font-size:15px}
.pkbar .vs{color:#ff5d73;font-weight:800}
.pkbar .tm{font-size:11px;color:var(--muted)}
.vstrip{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin:10px 0}
.vtile{position:relative;background:#0f141d;border:1px solid var(--line);border-radius:12px;overflow:hidden;aspect-ratio:4/3}
.vtile video{width:100%;height:100%;object-fit:cover;background:#000}
.vtile .lbl{position:absolute;bottom:4px;inset-inline-start:6px;font-size:10.5px;background:rgba(0,0,0,.55);padding:1px 6px;border-radius:6px}
.vip{background:linear-gradient(135deg,#f5b942,#e58b2a);color:#2a1a00;font-size:9.5px;padding:1px 5px;border-radius:6px;font-weight:800}
.flygift{position:fixed;bottom:90px;font-size:34px;animation:fly 2.4s ease-out forwards;pointer-events:none;z-index:60}
@keyframes fly{0%{transform:translateY(0) scale(.7);opacity:0}20%{opacity:1}100%{transform:translateY(-320px) scale(1.3);opacity:0}}
.hostrow{background:#151d2b;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:12.5px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.hostrow button{background:#22303f;border:1px solid var(--line);color:var(--text);padding:5px 9px;border-radius:8px;font-size:11.5px}
.hidden{display:none!important}
#room:not(.hidden){display:flex;flex-direction:column;flex:1;min-height:0}
.notice{background:#1b2430;border:1px solid #26324a;border-radius:10px;padding:10px 12px;font-size:12.5px;color:#c8d4e6;margin:10px 16px}
audio{display:none}
</style></head><body>
<header><div class="mark">و</div><div><h1>غرف وصلة الصوتية</h1><div class="sub" id="sub">تجربة أولية</div></div></header>

<div id="lobby" class="wrap">
  <div class="card">
    <div class="sub" style="margin-bottom:8px">اسمك</div>
    <input id="name" placeholder="اكتب اسم مستعار" maxlength="24">
    <input id="title" placeholder="عنوان الغرفة (اختياري)" maxlength="40" style="margin-top:2px">
    <button class="btn" onclick="createRoom()">اعمل غرفة جديدة</button>
    <button class="btn" style="margin-top:8px;background:linear-gradient(135deg,#ff7a59,#ff4d6d)" onclick="quickMatch()">⚡ مطابقة سريعة — كلم حد دلوقتي</button>
  </div>
  <div id="rooms"></div>
</div>

<div id="room" class="hidden">
  <div class="wrap" style="padding-bottom:0">
    <div class="room" style="margin-bottom:6px">
      <div><b id="roomTitle">غرفة</b><div class="meta" id="roomMeta"></div></div>
      <button class="btn leave" style="width:auto;padding:9px 14px" onclick="leaveRoom()">خروج</button>
    </div>
    <div class="toolbar">
      <button class="tb" id="handBtn" onclick="toggleHand()">✋ ارفع إيدك</button>
      <button class="tb" onclick="openGiftPicker()">🎁 هدية</button>
      <span class="tb" id="giftCount" style="background:transparent;border:0">🎁 0</span>
      <button class="tb" onclick="reportUser()">🚩 بلاغ</button>
      <button class="tb" onclick="blockUser()">🚫 حظر</button>
      <button class="tb" id="coinBtn" onclick="claimDaily()">🪙 0</button>
      <a class="tb" href="/u" target="_blank" style="text-decoration:none">👤 بروفايلي</a>
      <button class="tb" id="notifBtn" onclick="showNotifs()">🔔 0</button>
    </div>
    <div class="host" id="hostPanel"></div>
    <div class="pkbar" id="pkbar" style="display:none"></div>
    <div class="vstrip" id="vstrip"></div>
    <div class="grid" id="seats"></div>
    <div class="controls">
      <button class="btn micoff" id="micBtn" onclick="toggleMic()">🎤 شغّل المايك</button>
      <button class="btn micoff" id="camBtn" onclick="toggleVideo()">📹 شغّل الكاميرا</button>
      <button class="btn micoff" id="pkBtn" onclick="pickOpponent()">⚔️ ابدأ PK</button>
    </div>
    <div class="notice" id="notice">لسه محدش شغّل المايك. اضغط «شغّل المايك» عشان تتكلم.</div>
  </div>
  <div class="chat" id="chat"></div>
  <div class="composer">
    <input id="msg" placeholder="اكتب رسالة..." maxlength="300" onkeydown="if(event.key==='Enter')sendMsg()">
    <button class="btn" onclick="sendMsg()">إرسال</button>
  </div>
</div>

<script>
const MAX_MIC = 6;
let ws=null, myId=null, myName='', roomId=null;
let peers=new Map();
let pcs=new Map();
let localStream=null, micOn=false, iceServers=[{urls:['stun:stun.l.google.com:19302']}];
let hands=new Set(), hostId=null, locked=false, coins=0, blocked=new Set();
let gifts=[], giftTotal=0, mods=[], lockedSeats=[], mySeat=null;
let videoOn=false, videoStream=null;
let pk=null, pkTimer=null;
let owner = localStorage.getItem('wisla_owner');
if(!owner){ owner = 'o'+Math.random().toString(36).slice(2,10); localStorage.setItem('wisla_owner', owner); }

const $=id=>document.getElementById(id);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function myNick(){ return ($('name').value||'').trim() || ('زائر'+Math.floor(Math.random()*900+100)); }

async function createRoom(){
  const title = ($('title').value||'').trim() || ('غرفة ' + myNick());
  const r = await fetch('/api/rooms',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title})});
  const d = await r.json();
  if(!d.id){ alert('مش قادر أعمل غرفة'); return; }
  localStorage.setItem('wisla_name', myNick());
  location.hash = '#/room/'+d.id;
}

async function loadRooms(){
  try{
    const r = await fetch('/api/rooms'); const d = await r.json();
    const list = d.rooms||[];
    $('rooms').innerHTML = list.length ? list.map(x=>
      '<div class="card room"><div><b>'+esc(x.title)+'</b><div class="meta">'+(x.peers||0)+' موجود · '+(x.mic||0)+' على المايك</div></div>'+
      '<button class="btn" style="width:auto;padding:9px 14px" onclick="joinRoom(\''+x.id+'\')">دخول</button></div>'
    ).join('') : '<div class="card sub">مفيش غرف لسه — اعمل أول غرفة.</div>';
  }catch(e){ $('rooms').innerHTML='<div class="card sub">مش قادر أجيب الغرف.</div>'; }
}

let matchWs = null;
function quickMatch(){
  if(matchWs){ try{matchWs.close()}catch(e){} matchWs=null; }
  const n = myNick(); localStorage.setItem('wisla_name', n);
  const proto = location.protocol==='https:'?'wss':'ws';
  matchWs = new WebSocket(proto+'://'+location.host+'/ws/match?name='+encodeURIComponent(n)+'&owner='+encodeURIComponent(owner));
  $('notice').textContent = 'بندور على حد يطابقك...';
  matchWs.onmessage = function(ev){
    const m = JSON.parse(ev.data);
    if(m.t==='queued'){ $('notice').textContent='مستنيين حد تاني... ('+m.waiting+' في الطابور)'; }
    if(m.t==='matched'){ $('notice').textContent='لقينا حد! بنفتح الغرفة...'; location.hash = '#/room/'+m.room; try{matchWs.close()}catch(e){} matchWs=null; }
  };
  matchWs.onclose = function(){ if($('notice')) $('notice').textContent=''; };
}

function joinRoom(id){
  const n = myNick();
  localStorage.setItem('wisla_name', n);
  location.hash = '#/room/'+id;
}

function route(){
  const m = location.hash.match(/^#\/room\/(.+)$/);
  if(m){ openRoom(m[1]); } else { closeSocket(); roomId=null; $('room').classList.add('hidden'); $('lobby').classList.remove('hidden'); loadRooms(); }
}
window.addEventListener('hashchange', route);

function openRoom(id){
  roomId = id;
  $('lobby').classList.add('hidden'); $('room').classList.remove('hidden');
  $('chat').innerHTML=''; peers.clear(); pcs.clear();
  myName = localStorage.getItem('wisla_name') || myNick();
  const proto = location.protocol==='https:'?'wss':'ws';
  ws = new WebSocket(proto+'://'+location.host+'/ws?room='+encodeURIComponent(id)+'&name='+encodeURIComponent(myName)+'&owner='+encodeURIComponent(owner));
  ws.onmessage = onMsg;
  ws.onclose = ()=>{ addMsg('النظام','انقطع الاتصال بالغرفة.'); };
}

function closeSocket(){ if(ws){ try{ws.close()}catch(e){} ws=null; } }

function onMsg(ev){
  const m = JSON.parse(ev.data);
  if(m.t==='pk'){ pk = m.pk; renderPk(); return; }
  if(m.t==='welcome'){
    pk = m.pk || null; renderPk();
    myId=m.you; iceServers=m.ice||iceServers;
    $('roomTitle').textContent=m.title;
    peers.clear(); pcs.clear();
    (m.peers||[]).forEach(p=>peers.set(p.id,p));
    hostId = m.hostId || null; locked = !!m.locked;
    gifts = m.gifts || []; giftTotal = m.giftTotal || 0; mods = m.mods || []; lockedSeats = m.lockedSeats || [];
    refreshCoins();
    fetch('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner:owner,name:myName})}).catch(function(){});
    refreshNotifs();
    render();
    addMsg('النظام','دخلت الغرفة. اضغط «شغّل المايك» لو عايز تتكلم.');
  } else if(m.t==='peer-join'){
    peers.set(m.peer.id,m.peer); render();
  } else if(m.t==='peer-leave'){
    peers.delete(m.id); closePeer(m.id); render();
  } else if(m.t==='mic'){
    const p = peers.get(m.id); if(p){ p.mic=m.on; p.seat=m.seat; }
    if(m.id===myId) mySeat = m.on ? m.seat : null;
    render();
  } else if(m.t==='seatlock'){
    lockedSeats = m.lockedSeats || [];
    render();
  } else if(m.t==='mods'){
    mods = m.mods || [];
    render();
  } else if(m.t==='chat'){
    addMsg(m.name, m.text, m.from);
  } else if(m.t==='hand'){
    if(m.on) hands.add(m.id); else hands.delete(m.id);
    render();
  } else if(m.t==='invited'){
    $('notice').textContent = (m.by||'المضيف') + ' دعاك للمايك.';
    if(!micOn) toggleMic();
  } else if(m.t==='force-mute'){
    $('notice').textContent = 'المضيف قفل المايك بتاعك.';
    if(micOn) stopMic();
  } else if(m.t==='kicked'){
    alert('المضيف طلعك من الغرفة.');
    leaveRoom();
  } else if(m.t==='locked'){
    locked = !!m.on;
    $('notice').textContent = locked ? 'الغرفة اتقفلت — مفيش حد جديد يدخل.' : 'الغرفة اتفتحت.';
  } else if(m.t==='gift'){
    giftTotal = m.giftTotal || giftTotal;
    updateGiftCount();
    addMsg(m.fromName, 'أهدى ' + m.gift + ' ' + (m.giftName||''));
    floatGift(m.gift);
  } else if(m.t==='signal'){
    onSignal(m.from, m.data);
  } else if(m.t==='error'){
    $('notice').textContent = m.message;
  }
}

function render(){
  const list = [{id:myId,name:myName+' (إنت)',mic:micOn,me:true}];
  peers.forEach(p=>list.push(p));
  const bySeat = {};
  list.forEach(function(p){ if(typeof p.seat === 'number') bySeat[p.seat] = p; });
  const seats = [];
  for(let i=0;i<MAX_MIC;i++){
    const p = bySeat[i];
    seats.push('<div class="seat '+(p?(p.mic?'on ':'')+(p.me?'me':''):'')+'">'+
      (p? '<div class="avatar">'+esc((p.name||'?').slice(0,2))+'</div><div class="nm">'+(p.vip?'<span class="vip">V'+p.vip+'</span> ':'')+esc(p.name)+'</div><div class="st">'+(p.mic?'بيتكلم':'ساكت')+'</div>'
        : '<div class="avatar" style="opacity:.35">'+(lockedSeats.indexOf(i)>=0?'🔒':'+')+'</div><div class="nm" style="color:#5f6b7d">'+(lockedSeats.indexOf(i)>=0?'مقعد مقفول':'مقعد فاضي')+'</div>')+
      '</div>');
  }
  $('seats').innerHTML = seats.join('');
  const micCount = list.filter(p=>p.mic).length;
  $('roomMeta').textContent = list.length+' في الغرفة · '+micCount+' على المايك';
  renderHost();
}

function addMsg(who, text, fromId){
  if(fromId && blocked.has(fromId)) return;
  const el=document.createElement('div'); el.className='msg';
  const t=new Date().toLocaleTimeString('ar-EG',{hour:'2-digit',minute:'2-digit'});
  el.innerHTML='<b>'+esc(who)+'</b> <span class="tm">'+t+'</span><br>'+esc(text);
  $('chat').appendChild(el); $('chat').scrollTop=$('chat').scrollHeight;
}

function sendMsg(){
  const v=($('msg').value||'').trim(); if(!v||!ws) return;
  ws.send(JSON.stringify({t:'chat',text:v})); $('msg').value='';
}

async function toggleMic(){
  if(!ws) return;
  if(micOn){ stopMic(); return; }
  try{
    localStream = await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
  }catch(e){
    $('notice').textContent='مش قادر أوصل للمايك: '+ ((e && e.message) || 'مرفوض');
    return;
  }
  micOn=true; ws.send(JSON.stringify({t:'mic',on:true}));
  $('micBtn').textContent='🔇 اقفل المايك'; $('micBtn').className='btn mic';
  render();
  for(const entry of peers.entries()) if(entry[1].mic) await offerTo(entry[0]);
}

function stopMic(){
  micOn=false;
  if(ws) ws.send(JSON.stringify({t:'mic',on:false}));
  for(const id of Array.from(pcs.keys())) closePeer(id);
  if(localStream){ localStream.getTracks().forEach(t=>t.stop()); localStream=null; }
  $('micBtn').textContent='🎤 شغّل المايك'; $('micBtn').className='btn micoff';
  render();
}

function newPc(id){
  const pc = new RTCPeerConnection({iceServers});
  pcs.set(id,pc);
  if(localStream) localStream.getTracks().forEach(t=>pc.addTrack(t,localStream));
  if(videoStream) videoStream.getTracks().forEach(t=>pc.addTrack(t,videoStream));
  pc.onicecandidate = e => { if(e.candidate && ws) ws.send(JSON.stringify({t:'signal',to:id,data:{kind:'ice',candidate:e.candidate}})); };
  pc.ontrack = e => {
    if(e.track.kind === 'video'){ addVideoTile(id, e.streams[0]); return; }
    let a=document.getElementById('audio-'+id);
    if(!a){ a=document.createElement('audio'); a.id='audio-'+id; a.autoplay=true; a.playsInline=true; document.body.appendChild(a); }
    a.srcObject = e.streams[0];
  };
  pc.onconnectionstatechange = ()=>{ if(pc.connectionState==='failed'||pc.connectionState==='closed') closePeer(id); };
  return pc;
}

async function offerTo(id){
  if(pcs.has(id)) return;
  const pc = newPc(id);
  const offer = await pc.createOffer({offerToReceiveAudio:true});
  await pc.setLocalDescription(offer);
  ws.send(JSON.stringify({t:'signal',to:id,data:{kind:'offer',sdp:pc.localDescription}}));
}

async function onSignal(from, data){
  if(!data) return;
  if(data.kind==='offer'){
    if(!micOn && !videoOn) return;
    let pc = pcs.get(from);
    if(pc && pc.signalingState!=='stable'){
      if(String(myId) < String(from)) return;
      closePeer(from); pc=null;
    }
    if(!pc) pc = newPc(from);
    await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
    const ans = await pc.createAnswer();
    await pc.setLocalDescription(ans);
    ws.send(JSON.stringify({t:'signal',to:from,data:{kind:'answer',sdp:pc.localDescription}}));
  } else if(data.kind==='answer'){
    const pc=pcs.get(from); if(pc && pc.signalingState==='have-local-offer') await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
  } else if(data.kind==='ice'){
    const pc=pcs.get(from); if(pc) { try{ await pc.addIceCandidate(new RTCIceCandidate(data.candidate)); }catch(e){} }
  }
}

function renderPk(){
  const bar = $('pkbar');
  if(!pk){ bar.style.display='none'; bar.innerHTML=''; return; }
  bar.style.display='flex';
  const left = pk.aScore||0, right = pk.bScore||0;
  const leftWin = left>right, rightWin = right>left;
  bar.innerHTML = '<div><div class="s">'+left+'</div><div style="font-size:10.5px;color:var(--muted)">'+esc(pk.aName||'')+'</div></div>'
    + '<div style="text-align:center"><div class="vs">PK</div><div class="tm" id="pktm"></div></div>'
    + '<div style="text-align:left"><div class="s">'+right+'</div><div style="font-size:10.5px;color:var(--muted)">'+esc(pk.bName||'')+'</div></div>';
  if(pkTimer) clearInterval(pkTimer);
  const tick = function(){
    const el = document.getElementById('pktm'); if(!el) return;
    const left2 = Math.max(0, Math.round((pk.endsAt - Date.now())/1000));
    el.textContent = left2>0 ? (Math.floor(left2/60)+':'+String(left2%60).padStart(2,'0')) : 'خلص الوقت';
    if(left2<=0){ clearInterval(pkTimer); pkTimer=null; }
  };
  tick(); pkTimer = setInterval(tick, 1000);
}

async function pickOpponent(){
  let rooms=[];
  try{ const r = await fetch('/api/rooms'); const d = await r.json(); rooms = (d.rooms||[]).filter(function(x){ return x.id !== roomId; }); }catch(e){}
  if(!rooms.length){ $('notice').textContent='مفيش غرف تانية مفتوحة دلوقتي.'; return; }
  const box = document.createElement('div');
  box.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:99;display:flex;align-items:center;justify-content:center;padding:18px';
  let inner = '<div style="background:#141a25;border:1px solid #222b3a;border-radius:14px;padding:14px;max-width:340px;width:100%;max-height:70vh;overflow:auto"><div style="font-weight:700;margin-bottom:8px">اختار غرفة للـPK</div>';
  rooms.forEach(function(r){
    inner += '<button data-id="'+esc(r.id)+'" data-title="'+esc(r.title||'')+'" style="display:block;width:100%;text-align:right;margin-bottom:6px;padding:10px;border-radius:10px;border:1px solid #222b3a;background:#0f141d;color:#e9edf4;font:inherit">'+esc(r.title||r.id)+' — '+(r.peers||0)+' مشارك</button>';
  });
  inner += '<button id="pkcancel" style="width:100%;margin-top:6px;padding:10px;border-radius:10px;border:0;background:#222b3a;color:#e9edf4;font:inherit">إلغاء</button></div>';
  box.innerHTML = inner;
  document.body.appendChild(box);
  box.querySelector('#pkcancel').onclick = function(){ box.remove(); };
  box.querySelectorAll('button[data-id]').forEach(function(b){
    b.onclick = function(){
      ws.send(JSON.stringify({t:'pk_start', opp:b.getAttribute('data-id'), oppName:b.getAttribute('data-title'), seconds:180}));
      box.remove();
    };
  });
}

function addVideoTile(id, stream){
  const strip = $('vstrip');
  let tile = document.getElementById('vt-'+id);
  if(!tile){
    tile = document.createElement('div'); tile.className='vtile'; tile.id='vt-'+id;
    const v = document.createElement('video'); v.autoplay = true; v.playsInline = true;
    const p = peers.get(id);
    const lbl = document.createElement('div'); lbl.className='lbl'; lbl.textContent = (id==='me') ? 'إنت' : (p ? p.name : id);
    tile.appendChild(v); tile.appendChild(lbl); strip.appendChild(tile);
  }
  const v = tile.querySelector('video');
  v.srcObject = stream;
  v.play().catch(function(){});
}

async function toggleVideo(){
  if(videoOn){ stopVideo(); return; }
  try{
    videoStream = await navigator.mediaDevices.getUserMedia({video:{width:{ideal:640},height:{ideal:480},facingMode:'user'}, audio:false});
  }catch(e){
    $('notice').textContent = 'مش قادر أوصل للكاميرا: ' + ((e && e.message) || 'مرفوض');
    return;
  }
  videoOn = true;
  $('camBtn').textContent = '📷 اقفل الكاميرا'; $('camBtn').className = 'btn mic';
  addVideoTile('me', videoStream);
  for(const id of Array.from(pcs.keys())) closePeer(id);
  for(const entry of peers.entries()) if(entry[1].mic || videoOn) await offerTo(entry[0]);
}

function stopVideo(){
  videoOn = false;
  $('camBtn').textContent = '📹 شغّل الكاميرا'; $('camBtn').className = 'btn micoff';
  const meTile = document.getElementById('vt-me'); if(meTile) meTile.remove();
  for(const id of Array.from(pcs.keys())) closePeer(id);
  if(videoStream){ videoStream.getTracks().forEach(function(t){ t.stop(); }); videoStream = null; }
  if(micOn) for(const entry of peers.entries()) if(entry[1].mic) offerTo(entry[0]);
}

function closePeer(id){
  const pc=pcs.get(id); if(pc){ try{pc.close()}catch(e){} pcs.delete(id); }
  const a=document.getElementById('audio-'+id); if(a){ a.srcObject=null; a.remove(); }
  const t=document.getElementById('vt-'+id); if(t) t.remove();
}

function toggleHand(){
  const on = !$('handBtn').classList.contains('on');
  $('handBtn').classList.toggle('on', on);
  if(ws) ws.send(JSON.stringify({t:'hand', on}));
}

function isHostOrMod(){ return myId && (myId === hostId || mods.indexOf(myId) >= 0); }

function renderHost(){
  const panel = $('hostPanel');
  if(!isHostOrMod()){ panel.innerHTML=''; return; }
  let html = '';
  hands.forEach(function(id){
    if(id===myId) return;
    const p = peers.get(id);
    html += '<div class="hostrow"><span>✋ ' + esc(p?p.name:id) + ' عايز يتكلم</span>' +
            '<span><button onclick="inviteToMic(\'' + id + '\')">دعوة للمايك</button></span></div>';
  });
  peers.forEach(function(p, id){
    if(!p.mic) return;
    html += '<div class="hostrow"><span>🎤 ' + esc(p.name) + '</span><span>' +
            '<button onclick="hostAction(\'mute\',\'' + id + '\')">كتم</button> ' +
            '<button onclick="hostAction(\'kick\',\'' + id + '\')">طرد</button></span></div>';
  });
  html += '<div class="hostrow"><span>🔒 ' + (locked?'الغرفة مقفولة':'قفل الغرفة') + '</span>' +
          '<button onclick="toggleLock()">' + (locked?'افتح':'اقفل') + '</button></div>';
  if(myId === hostId){
    html += '<div class="hostrow"><span>🛡️ مشرفين: ' + mods.length + '</span><span>' +
            '<button onclick="promoteMod()">عيّن مشرف</button></span></div>';
  }
  let seatBtns = '';
  for(let i=0;i<MAX_MIC;i++){
    const on = lockedSeats.indexOf(i) >= 0;
    seatBtns += '<button onclick="toggleSeat(' + i + ')">' + (on?'🔓 ':'🔒 ') + (i+1) + '</button>';
  }
  html += '<div class="hostrow"><span>مقاعد</span><span>' + seatBtns + '</span></div>';
  panel.innerHTML = html;
}

function inviteToMic(id){ if(ws) ws.send(JSON.stringify({t:'invite', to:id})); }
function hostAction(kind, id){ if(ws) ws.send(JSON.stringify({t:kind, id})); }
function toggleLock(){ if(ws) ws.send(JSON.stringify({t:'lock', on: !locked})); }

async function refreshCoins(){
  try{ const r = await fetch('/api/coins?owner=' + encodeURIComponent(owner)); const d = await r.json(); coins = d.coins||0; $('coinBtn').textContent = '🪙 ' + coins; }catch(e){}
}

async function claimDaily(){
  try{
    const r = await fetch('/api/coins/daily', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({owner})});
    const d = await r.json();
    coins = d.coins||0; $('coinBtn').textContent = '🪙 ' + coins;
    $('notice').textContent = d.granted ? 'خدت مكافأة اليوم 🎉' : 'خدت مكافأتك النهارده خلاص — ارجع بكرة.';
  }catch(e){ $('notice').textContent='مش قادر أجيب المكافأة.'; }
}

function pickPeer(question){
  const ids = Array.from(peers.keys());
  if(!ids.length){ $('notice').textContent='مفيش حد تاني في الغرفة.'; return null; }
  const list = ids.map(function(id,i){ return (i+1)+') '+((peers.get(id)||{}).name||''); }).join('  ');
  const raw = prompt(question + '\n' + list, '1');
  const idx = parseInt(raw||'0',10) - 1;
  if(isNaN(idx) || !ids[idx]) return null;
  return ids[idx];
}

async function refreshNotifs(){
  try{
    const d = await (await fetch('/api/notifications?owner='+encodeURIComponent(owner))).json();
    const list = d.notifications || [];
    window.__notifs = list;
    const b = $('notifBtn'); if(b) b.textContent = '🔔 ' + list.length;
  }catch(e){}
}

function showNotifs(){
  const list = window.__notifs || [];
  if(!list.length){ $('notice').textContent = 'مفيش إشعارات لسه.'; return; }
  $('notice').textContent = list.slice(0,3).map(function(n){ return '• ' + n.body + (n.from_owner ? ' (' + n.from_owner + ')' : ''); }).join('   ');
}

function updateGiftCount(){ const el=$('giftCount'); if(el) el.textContent='🎁 '+giftTotal; }

function floatGift(emoji){
  const el=document.createElement('div'); el.className='flygift'; el.textContent=emoji||'🌹';
  el.style.left=(15+Math.random()*70)+'%';
  document.body.appendChild(el);
  setTimeout(function(){ el.remove(); }, 2600);
}

function openGiftPicker(){
  const ids = Array.from(peers.keys());
  if(!ids.length){ $('notice').textContent='مفيش حد تاني في الغرفة.'; return; }
  const target = pickPeer('لمين الهدية؟');
  if(!target) return;
  const box = document.createElement('div'); box.className='modal';
  box.innerHTML = '<div class="modalbox"><div class="modaltitle">اختار هدية</div><div class="giftgrid">' +
    gifts.map(function(g){ return '<button class="giftbtn" onclick="doGift(\'' + target + '\',\'' + g.id + '\')"><span class="ge">' + g.e + '</span><span class="gp">' + g.p + ' 🪙</span></button>'; }).join('') +
    '</div><button class="tb" style="width:100%;margin-top:10px" onclick="this.closest(\'.modal\').remove()">إلغاء</button></div>';
  document.body.appendChild(box);
}

function doGift(to, giftId){
  const m = document.querySelector('.modal'); if(m) m.remove();
  if(ws) ws.send(JSON.stringify({t:'gift', to:to, gift:giftId, owner:owner}));
  setTimeout(refreshCoins, 900);
}

function toggleSeat(i){
  const on = lockedSeats.indexOf(i) < 0;
  if(ws) ws.send(JSON.stringify({t:'seatlock', seat:i, on:on}));
}

function promoteMod(){
  const id = pickPeer('مين يبقى مشرف؟');
  if(!id) return;
  if(ws) ws.send(JSON.stringify({t:'mod', id:id, on: mods.indexOf(id)<0}));
}

function sendGift(){
  const id = pickPeer('اكتب رقم اللي عايز تهديه:');
  if(!id) return;
  if(ws) ws.send(JSON.stringify({t:'gift', to:id, gift:'🌹', owner}));
  setTimeout(refreshCoins, 800);
}

function reportUser(){
  const id = pickPeer('اكتب رقم اللي عايز تبلّغ عنه:');
  if(!id) return;
  if(ws) ws.send(JSON.stringify({t:'report', target:id, name:(peers.get(id)||{}).name||''}));
}

function blockUser(){
  const id = pickPeer('اكتب رقم اللي عايز تحظره:');
  if(!id) return;
  blocked.add(id);
  $('notice').textContent = 'اتحظر — رسايله مش هتظهرلك.';
}

function leaveRoom(){ stopVideo(); stopMic(); closeSocket(); roomId=null; var vs=$('vstrip'); if(vs) vs.innerHTML=''; location.hash=''; }

$('name').value = localStorage.getItem('wisla_name')||'';
route();
setInterval(()=>{ if(!roomId) loadRooms(); }, 5000);
</script></body></html>`;

export default {
  async fetch(request, env) {
    try {
      return await handleRequest(request, env);
    } catch (e) {
      return json({ error: 'حصل خطأ مؤقت، جرّب تاني بعد لحظة.' }, 500);
    }
  },
};

async function handleRequest(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/admin/kick' && request.method === 'POST') {
      const key = request.headers.get('x-admin-key') || '';
      if (!env.ADMIN_KEY || key !== env.ADMIN_KEY) return json({ error: 'forbidden' }, 403);
      const body = await request.json().catch(() => ({}));
      const owner = String(body.owner || '').slice(0, 40);
      if (!owner) return json({ error: 'owner_required' }, 400);
      const minutes = Math.min(1440, Math.max(1, Number(body.minutes) || 15));
      let kicked = 0, roomCount = 0;
      try {
        const lobby = env.ROOM.get(env.ROOM.idFromName('lobby'));
        const data = await (await lobby.fetch('https://do/rooms', { method: 'GET' })).json();
        const list = (data.rooms || []).slice(0, 100);
        roomCount = list.length;
        for (const r of list) {
          try {
            const res = await env.ROOM.get(env.ROOM.idFromName('room:' + r.id)).fetch('https://do/kick', { method: 'POST', body: JSON.stringify({ owner: owner, minutes: minutes }) });
            const d = await res.json().catch(() => ({}));
            kicked += d.kicked || 0;
          } catch (e) {}
        }
      } catch (e) {}
      return json({ kicked: kicked, rooms: roomCount });
    }

    if (url.pathname === '/ws') {
      const roomId = url.searchParams.get('room') || '';
      if (!roomId) return json({ error: 'room_required' }, 400);
      return env.ROOM.get(env.ROOM.idFromName('room:' + roomId)).fetch(request);
    }

    if (url.pathname === '/ws/match') {
      return env.ROOM.get(env.ROOM.idFromName('match')).fetch(request);
    }

    if (url.pathname === '/ws/game') {
      const code = (url.searchParams.get('code') || 'main').replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'main';
      return env.ROOM.get(env.ROOM.idFromName('game:' + code)).fetch(request);
    }

    if (url.pathname === '/ws/pool') {
      const code = (url.searchParams.get('code') || 'main').replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'main';
      return env.ROOM.get(env.ROOM.idFromName('pool:' + code)).fetch(request);
    }

    if (url.pathname === '/ws/domino') {
      const code = (url.searchParams.get('code') || 'main').replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'main';
      return env.ROOM.get(env.ROOM.idFromName('domino:' + code)).fetch(request);
    }

    if (url.pathname === '/ws/ludo') {
      const code = (url.searchParams.get('code') || 'main').replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'main';
      return env.ROOM.get(env.ROOM.idFromName('ludo:' + code)).fetch(request);
    }

    if (url.pathname === '/ws/snake') {
      const code = (url.searchParams.get('code') || 'main').replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'main';
      return env.ROOM.get(env.ROOM.idFromName('snake:' + code)).fetch(request);
    }

    if (url.pathname === '/ws/candy') {
      const code = (url.searchParams.get('code') || 'main').replace(/[^a-z0-9]/gi, '').slice(0, 12) || 'main';
      return env.ROOM.get(env.ROOM.idFromName('candy:' + code)).fetch(request);
    }

    if (url.pathname === '/api/rooms' && request.method === 'GET') {
      const lobby = env.ROOM.get(env.ROOM.idFromName('lobby'));
      const res = await lobby.fetch('https://do/rooms', { method: 'GET' });
      const data = await res.json();
      const rooms = (data.rooms || []).slice(0, 30);
      const enriched = await Promise.all(rooms.map(async (r) => {
        try {
          const info = await env.ROOM.get(env.ROOM.idFromName('room:' + r.id)).fetch('https://do/info');
          const i = await info.json();
          return { id: r.id, title: r.title, peers: i.peers || 0, mic: i.mic || 0, createdAt: r.createdAt || 0 };
        } catch (e) { return { id: r.id, title: r.title, peers: 0, mic: 0, createdAt: r.createdAt || 0 }; }
      }));
      const now = Date.now();
      const live = enriched.filter(function (r) { return (r.peers || 0) > 0 || (now - (r.createdAt || 0)) < 60000; });
      return json({ rooms: live });
    }

    if (url.pathname === '/api/rooms' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const title = String(body.title || '').slice(0, 40).trim() || 'غرفة';
      const id = crypto.randomUUID().slice(0, 8);
      try {
        await env.ROOM.get(env.ROOM.idFromName('room:' + id)).fetch('https://do/title', { method: 'POST', body: JSON.stringify({ title }) });
      } catch (e) {}
      const lobby = env.ROOM.get(env.ROOM.idFromName('lobby'));
      await lobby.fetch('https://do/rooms', { method: 'POST', body: JSON.stringify({ id, title }) });
      return json({ id, title });
    }

    if (url.pathname === '/api/coins' && request.method === 'GET') {
      const owner = url.searchParams.get('owner') || '';
      const row = await env.DB.prepare('SELECT coins FROM room_wallets WHERE owner = ?').bind(owner).first();
      return json({ coins: row ? row.coins : 0 });
    }

    if (url.pathname === '/api/coins/daily' && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const owner = String(body.owner || '').slice(0, 40);
      if (!owner) return json({ error: 'owner_required' }, 400);
      const today = new Date().toISOString().slice(0, 10);
      const row = await env.DB.prepare('SELECT coins, last_daily FROM room_wallets WHERE owner = ?').bind(owner).first();
      if (row && row.last_daily === today) return json({ coins: row.coins, granted: false });
      const BONUS = 50;
      await env.DB.prepare('INSERT INTO room_wallets (owner, coins, last_daily) VALUES (?, ?, ?) ON CONFLICT(owner) DO UPDATE SET coins = coins + ?, last_daily = ?')
        .bind(owner, BONUS, today, BONUS, today).run();
      const fresh = await env.DB.prepare('SELECT coins FROM room_wallets WHERE owner = ?').bind(owner).first();
      return json({ coins: fresh ? fresh.coins : BONUS, granted: true });
    }

    if (url.pathname === '/api/ping2') return json({ ok: true, build: 'v6' });

    if (url.pathname === '/api/leaderboard') {
      const range = url.searchParams.get('range') || '24h';
      const since = range === '24h' ? new Date(Date.now() - 864e5).toISOString()
        : range === '7d' ? new Date(Date.now() - 7 * 864e5).toISOString() : '1970-01-01';
      const top = await env.DB.prepare('SELECT from_owner AS owner, SUM(amount) AS total, COUNT(*) AS gifts FROM coin_ledger WHERE created_at > ? GROUP BY from_owner ORDER BY total DESC LIMIT 10').bind(since).all();
      const recv = await env.DB.prepare('SELECT to_owner AS owner, SUM(amount) AS total, COUNT(*) AS gifts FROM coin_ledger WHERE created_at > ? GROUP BY to_owner ORDER BY total DESC LIMIT 10').bind(since).all();
      return json({ range, top: top.results || [], received: recv.results || [] });
    }

    if (url.pathname === '/api/vip') {
      const owner = url.searchParams.get('owner') || '';
      const spent = await env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM coin_ledger WHERE from_owner = ?').bind(owner).first();
      const spentTotal = (spent && spent.s) || 0;
      const lvl = vipLevel(spentTotal);
      return json({ spent: spentTotal, level: lvl, next: VIP_TIERS[Math.min(lvl + 1, VIP_TIERS.length - 1)], tiers: VIP_TIERS });
    }

    if (url.pathname === '/leaderboard') return html(LEADERBOARD);

    if (url.pathname === '/u') return html(PROFILE_PAGE);

    if (url.pathname === '/messages') return html(MESSAGES_PAGE);

    if (url.pathname === '/api/dms' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      const from = String(b.owner || '').slice(0, 40);
      const to = String(b.to || '').slice(0, 40);
      const body = String(b.body || '').slice(0, 500).trim();
      if (!from || !to || !body || from === to) return json({ error: 'invalid' }, 400);
      const blocked = await env.DB.prepare('SELECT 1 AS x FROM blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)').bind(from, to, to, from).first();
      if (blocked) return json({ error: 'blocked', message: 'مش ممكن تبعت رسالة للشخص ده.' }, 403);
      await env.DB.prepare('INSERT INTO dms (id, from_owner, to_owner, body, created_at) VALUES (?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), from, to, body, new Date().toISOString()).run();
      await env.DB.prepare('INSERT INTO notifications (id, owner, kind, body, from_owner, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), to, 'dm', body.slice(0, 60), from, new Date().toISOString()).run();
      return json({ ok: true });
    }

    if (url.pathname === '/api/dms' && request.method === 'GET') {
      const owner = url.searchParams.get('owner') || '';
      const peer = url.searchParams.get('with') || '';
      if (!owner) return json({ error: 'owner_required' }, 400);
      if (peer) {
        const rows = await env.DB.prepare('SELECT * FROM dms WHERE (from_owner = ? AND to_owner = ?) OR (from_owner = ? AND to_owner = ?) ORDER BY created_at ASC LIMIT 200')
          .bind(owner, peer, peer, owner).all();
        return json({ messages: rows.results || [] });
      }
      const rows = await env.DB.prepare('SELECT CASE WHEN from_owner = ? THEN to_owner ELSE from_owner END AS peer, body, created_at FROM dms WHERE from_owner = ? OR to_owner = ? ORDER BY created_at DESC LIMIT 100')
        .bind(owner, owner, owner).all();
      const seen = {};
      const threads = [];
      for (const r of (rows.results || [])) {
        if (seen[r.peer]) continue;
        seen[r.peer] = 1;
        threads.push(r);
      }
      return json({ threads: threads.slice(0, 30) });
    }

    if (url.pathname === '/api/profile' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      const owner = String(b.owner || '').slice(0, 40);
      if (!owner) return json({ error: 'owner_required' }, 400);
      await env.DB.prepare('INSERT INTO profiles (owner, name, avatar, bio, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(owner) DO UPDATE SET name = excluded.name, avatar = excluded.avatar, bio = excluded.bio')
        .bind(owner, String(b.name || '').slice(0, 24), String(b.avatar || '').slice(0, 4), String(b.bio || '').slice(0, 120), new Date().toISOString()).run();
      return json({ ok: true });
    }

    if (url.pathname === '/api/profile' && request.method === 'GET') {
      const owner = url.searchParams.get('owner') || '';
      const meOwner = url.searchParams.get('me') || '';
      const p = await env.DB.prepare('SELECT * FROM profiles WHERE owner = ?').bind(owner).first();
      const spent = await env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM coin_ledger WHERE from_owner = ?').bind(owner).first();
      const recv = await env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS s, COUNT(*) AS c FROM coin_ledger WHERE to_owner = ?').bind(owner).first();
      const followers = await env.DB.prepare('SELECT COUNT(*) AS c FROM follows WHERE followee_id = ?').bind(owner).first();
      const following = await env.DB.prepare('SELECT COUNT(*) AS c FROM follows WHERE follower_id = ?').bind(owner).first();
      const followingMe = meOwner ? await env.DB.prepare('SELECT 1 AS x FROM follows WHERE follower_id = ? AND followee_id = ?').bind(meOwner, owner).first() : null;
      const gifts = await env.DB.prepare('SELECT gift_id, amount, created_at FROM room_gifts WHERE to_owner = ? ORDER BY created_at DESC LIMIT 5').bind(owner).all();
      return json({
        profile: p || { owner: owner, name: 'مستخدم', avatar: '🙂', bio: '' },
        spent: (spent && spent.s) || 0,
        giftsReceived: (recv && recv.c) || 0,
        coinsReceived: (recv && recv.s) || 0,
        vip: vipLevel((spent && spent.s) || 0),
        next: VIP_TIERS[Math.min(vipLevel((spent && spent.s) || 0) + 1, VIP_TIERS.length - 1)],
        followers: (followers && followers.c) || 0,
        following: (following && following.c) || 0,
        followingMe: !!followingMe,
        recentGifts: gifts.results || [],
      });
    }

    if (url.pathname === '/api/follow' && request.method === 'POST') {
      const b = await request.json().catch(() => ({}));
      const owner = String(b.owner || '').slice(0, 40);
      const target = String(b.target || '').slice(0, 40);
      if (!owner || !target || owner === target) return json({ error: 'invalid' }, 400);
      if (b.on) {
        await env.DB.prepare('INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)').bind(owner, target, new Date().toISOString()).run();
        await env.DB.prepare('INSERT INTO notifications (id, owner, kind, body, from_owner, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), target, 'follow', 'بدأ يتابعك', owner, new Date().toISOString()).run();
      } else {
        await env.DB.prepare('DELETE FROM follows WHERE follower_id = ? AND followee_id = ?').bind(owner, target).run();
      }
      return json({ ok: true });
    }

    if (url.pathname === '/api/notifications' && request.method === 'GET') {
      const owner = url.searchParams.get('owner') || '';
      const rows = await env.DB.prepare('SELECT * FROM notifications WHERE owner = ? ORDER BY created_at DESC LIMIT 30').bind(owner).all();
      return json({ notifications: rows.results || [] });
    }

    if (url.pathname === '/' || url.pathname === '/room') return html(PAGE);

    return json({ error: 'not_found' }, 404);
}
