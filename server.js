// 브르주 할리팔리 멀티플레이 서버
// 방 코드마다 건물(유리창 24,348장)이 하나씩 있고, 같은 코드로 들어온 사람끼리 같이 닦는다.
const express = require('express');
const http = require('http');
const path = require('path');
const fs = require('fs');
const { Server } = require('socket.io');

const TOTAL = 24348;                 // 게임의 유리창 수와 같아야 한다
const NB = Math.ceil(TOTAL / 8);     // 창 1장 = 1비트
const LAST_MASK = (1 << (TOTAL - 8 * (NB - 1))) - 1;
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const CODE_RE = /^[A-Z0-9]{3,6}$/;

// ---- 방 상태 ----
const rooms = new Map();             // code -> { bits, dirty, players: Map }
function getRoom(code) {
  let r = rooms.get(code);
  if (!r) {
    r = { bits: Buffer.alloc(NB), dirty: false, players: new Map() };
    try { fs.readFileSync(path.join(DATA_DIR, code + '.bin')).copy(r.bits, 0, 0, NB); } catch { /* 새 방 */ }
    rooms.set(code, r);
  }
  return r;
}
function saveRoom(code, r) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); fs.writeFileSync(path.join(DATA_DIR, code + '.bin'), r.bits); r.dirty = false; }
  catch (e) { console.error('저장 실패', code, e.message); }
}
function saveAll() { for (const [code, r] of rooms) if (r.dirty) saveRoom(code, r); }
setInterval(saveAll, 5000);
const cleanCount = b => { let n = 0; for (const x of b) { let v = x; while (v) { n += v & 1; v >>= 1; } } return n; };

// ---- 웹 서버 ----
const app = express();
app.use(express.static(path.join(__dirname, 'public')));
app.get('/healthz', (_q, r) => r.send('ok'));
app.get('/stats', (_q, r) => r.json([...rooms].map(([code, x]) => ({ code, cleaned: cleanCount(x.bits), total: TOTAL, players: x.players.size }))));
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 64 * 1024 });
const clamp = (v, a, b, d) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);

io.on('connection', socket => {
  let code = null, me = null;
  let budget = 40;                                   // 초당 닦기 보고 한도 (조작 방지용 최소한)
  const refill = setInterval(() => { budget = Math.min(40, budget + 20); }, 1000);
  const leave = () => { if (!code) return; const r = rooms.get(code); if (r) r.players.delete(socket.id); socket.leave(code); code = null; };

  // 방 입장: 브라우저에 남은 그 방 기록을 합치고, 건물 전체 상태를 받는다.
  // 서버가 재시작돼 기록이 날아가도, 친구들이 다시 들어오면 각자 기록으로 복구된다.
  socket.on('join', d => {
    const c = d && typeof d.code === 'string' ? d.code.toUpperCase() : '';
    if (!CODE_RE.test(c)) return;
    leave();
    code = c; socket.join(c);
    const r = getRoom(c);
    me = { id: socket.id, nick: '익명', k: 0, lx: 0, fy: 0, w: 1, h: 1, n: 0, wp: false };
    r.players.set(socket.id, me);
    if (typeof d.bits === 'string' && d.bits.length < 8000) {
      const b = Buffer.from(d.bits, 'base64');
      let changed = false;
      for (let i = 0; i < Math.min(NB, b.length); i++) {
        const v = i === NB - 1 ? b[i] & LAST_MASK : b[i];
        if (v & ~r.bits[i]) { r.bits[i] |= v; changed = true; }
      }
      if (changed) { r.dirty = true; socket.to(c).emit('init', { code: c, bits: r.bits.toString('base64') }); }
    }
    socket.emit('init', { code: c, bits: r.bits.toString('base64') });
  });

  socket.on('pos', d => {
    if (!me || !d) return;
    me.nick = String(d.nick || '익명').slice(0, 12);
    me.k = clamp(d.k, 0, 3, 0) | 0;
    me.lx = clamp(d.lx, -40, 40, 0);
    me.fy = clamp(d.fy, 0, 162, 0);
    me.w = clamp(d.w, 1, 4, 1) | 0;
    me.h = clamp(d.h, 1, 2, 1) | 0;
    me.n = clamp(d.n, 0, TOTAL, 0) | 0;
    me.wp = !!d.wp;
    me.tr = clamp(d.tr, 0, 99, 0) | 0;
    me.ha = !!d.ha;
    if (Array.isArray(d.lk)) me.lk = d.lk.slice(0, 6).map(v => (Number.isInteger(v) && v >= 0 && v < 10 ? v : 0));
  });

  socket.on('clean', id => {
    if (!code || budget <= 0) return;
    budget--;
    if (!Number.isInteger(id) || id < 0 || id >= TOTAL) return;
    const r = rooms.get(code), i = id >> 3, m = 1 << (id & 7);
    if (r.bits[i] & m) return;
    r.bits[i] |= m; r.dirty = true;
    socket.to(code).emit('cleaned', id);
  });

  socket.on('disconnect', () => { clearInterval(refill); leave(); });
});

// 리프트 위치는 방마다 초당 10번 뿌린다.
setInterval(() => { for (const [c, r] of rooms) if (r.players.size) io.to(c).emit('players', [...r.players.values()]); }, 100);

process.on('SIGTERM', () => { saveAll(); process.exit(0); });
process.on('SIGINT', () => { saveAll(); process.exit(0); });

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`브르주 할리팔리 서버 실행 중: http://localhost:${PORT}`));
