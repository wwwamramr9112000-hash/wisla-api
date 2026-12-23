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
    for (const c of this.conns.values()) peers.push({ id: c.id, name: c.name, mic: c.mic, vip: c.vip || 0 });

    let vip = 0;
    if (owner) {
      try {
        const spent = await this.env.DB.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM coin_ledger WHERE from_owner = ?').bind(owner).first();
        vip = vipLevel((spent && spent.s) || 0);
      } catch (e) {}
    }
    this.conns.set(server, { id, name, mic: false, owner, vip });

    const send = (ws, obj) => { try { ws.send(JSON.stringify(obj)); } catch (e) {} };
    const mods = (await this.state.storage.get('mods')) || [];
    const lockedSeats = (await this.state.storage.get('lockedSeats')) || [];
    const giftTotal = (await this.state.storage.get('giftTotal')) || 0;
    send(server, { t: 'welcome', you: id, title, peers, micSeats: MAX_MIC, micUsed: micCount, ice: STUN, hostId, locked, mods, lockedSeats, giftTotal, gifts: GIFTS });
    this.broadcast({ t: 'peer-join', peer: { id, name, mic: false, vip } }, server);

    server.addEventListener('message', async (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      const me = this.conns.get(server);
      if (!me) return;

      if (msg.t === 'chat') {
        const text = String(msg.text || '').slice(0, 500).trim();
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
    };
    server.addEventListener('close', drop);
    server.addEventListener('error', drop);

    return new Response(null, { status: 101, webSocket: client });
  }

  broadcast(obj, except) {
    const data = JSON.stringify(obj);
    for (const ws of this.conns.keys()) {
      if (ws === except) continue;
      try { ws.send(data); } catch (e) {}
    }
  }
}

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
.vip{background:linear-gradient(135deg,#f5b942,#e58b2a);color:#2a1a00;font-size:9.5px;padding:1px 5px;border-radius:6px;font-weight:800}
.flygift{position:fixed;bottom:90px;font-size:34px;animation:fly 2.4s ease-out forwards;pointer-events:none;z-index:60}
@keyframes fly{0%{transform:translateY(0) scale(.7);opacity:0}20%{opacity:1}100%{transform:translateY(-320px) scale(1.3);opacity:0}}
.hostrow{background:#151d2b;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:12.5px;display:flex;justify-content:space-between;align-items:center;gap:8px}
.hostrow button{background:#22303f;border:1px solid var(--line);color:var(--text);padding:5px 9px;border-radius:8px;font-size:11.5px}
.hidden{display:none}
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
  </div>
  <div id="rooms"></div>
</div>

<div id="room" class="hidden" style="display:flex;flex-direction:column;flex:1;min-height:0">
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
    </div>
    <div class="host" id="hostPanel"></div>
    <div class="grid" id="seats"></div>
    <div class="controls">
      <button class="btn micoff" id="micBtn" onclick="toggleMic()">🎤 شغّل المايك</button>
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
  if(m.t==='welcome'){
    myId=m.you; iceServers=m.ice||iceServers;
    $('roomTitle').textContent=m.title;
    peers.clear(); pcs.clear();
    (m.peers||[]).forEach(p=>peers.set(p.id,p));
    hostId = m.hostId || null; locked = !!m.locked;
    gifts = m.gifts || []; giftTotal = m.giftTotal || 0; mods = m.mods || []; lockedSeats = m.lockedSeats || [];
    refreshCoins();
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
  pc.onicecandidate = e => { if(e.candidate && ws) ws.send(JSON.stringify({t:'signal',to:id,data:{kind:'ice',candidate:e.candidate}})); };
  pc.ontrack = e => {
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
    if(!micOn) return;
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

function closePeer(id){
  const pc=pcs.get(id); if(pc){ try{pc.close()}catch(e){} pcs.delete(id); }
  const a=document.getElementById('audio-'+id); if(a){ a.srcObject=null; a.remove(); }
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

function leaveRoom(){ stopMic(); closeSocket(); roomId=null; location.hash=''; }

$('name').value = localStorage.getItem('wisla_name')||'';
route();
setInterval(()=>{ if(!roomId) loadRooms(); }, 5000);
</script></body></html>`;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/ws') {
      const roomId = url.searchParams.get('room') || '';
      if (!roomId) return json({ error: 'room_required' }, 400);
      return env.ROOM.get(env.ROOM.idFromName('room:' + roomId)).fetch(request);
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
          return { id: r.id, title: r.title, peers: i.peers || 0, mic: i.mic || 0 };
        } catch (e) { return { id: r.id, title: r.title, peers: 0, mic: 0 }; }
      }));
      return json({ rooms: enriched });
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

    if (url.pathname === '/' || url.pathname === '/room') return html(PAGE);

    return json({ error: 'not_found' }, 404);
  },
};
