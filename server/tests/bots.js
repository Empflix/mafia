import { io as ioClient } from 'socket.io-client';

const URL = 'http://localhost:3001';

function makeClient(playerId, nickname) {
  const sock = ioClient(URL, {
    auth: { playerId, nickname },
    transports: ['websocket'],
  });
  const state = { sock, playerId, nickname, room: null };
  sock.on('room:state', (s) => (state.room = s));
  return state;
}

function emit(sock, event, data = {}) {
  return new Promise((resolve) => sock.emit(event, data, resolve));
}

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function assert(cond, msg) {
  if (!cond) {
    console.error('  ✗', msg);
    process.exit(1);
  }
  console.log('  ✓', msg);
}

async function waitFor(predicate, label, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await wait(250);
  }
  console.error('  ✗ timeout:', label);
  process.exit(1);
}

async function main() {
  console.log('\n=== Mafia bot demo test ===\n');

  const me = makeClient(`human-${Date.now()}`, 'Człowiek');
  await new Promise((r) => me.sock.once('connect', r));

  console.log('1) Tworzę pokój demo (auto-dodaje 4 boty)');
  const demo = await emit(me.sock, 'demo:create');
  assert(demo.ok, 'demo:create OK');
  await wait(150);
  assert(me.room?.players?.length === 5, '5 graczy w pokoju (1 człowiek + 4 boty)');
  assert(
    me.room?.players?.filter((p) => p.isBot).length === 4,
    '4 boty oznaczone isBot'
  );
  assert(me.room?.canStart, 'canStart=true');

  console.log('2) Dodaję 2 dodatkowe boty (bots:add x2)');
  await emit(me.sock, 'bots:add');
  await emit(me.sock, 'bots:add');
  await wait(150);
  assert(me.room?.players?.length === 7, '7 graczy łącznie (z 2 mafiami + harakiri)');

  console.log('3) bots:remove czyści boty');
  const r1 = await emit(me.sock, 'bots:remove');
  assert(r1.ok && r1.removed === 6, 'usunięto 6 botów');
  await wait(150);
  assert(me.room?.players?.length === 1, 'zostaję sam');

  console.log('4) bots:fill do 5');
  const r2 = await emit(me.sock, 'bots:fill', { target: 5 });
  assert(r2.ok && r2.added === 4, 'dodano 4 boty');
  await wait(150);
  assert(me.room?.players?.length === 5, '5 graczy');

  console.log('5) Startuję grę i pozwalam botom prowadzić');
  await emit(me.sock, 'game:start');
  await wait(150);
  assert(me.room?.phase === 'role_reveal', 'phase=role_reveal');

  console.log('6) Klikam ready jako jedyny człowiek; boty same się gotują na ticku');
  await emit(me.sock, 'game:ready');

  await waitFor(
    () => me.room?.phase !== 'role_reveal',
    'wyjście z role_reveal',
    25000
  );
  console.log('   → phase=' + me.room.phase);

  console.log('6b) W trakcie discussion boty piszą na czacie');
  if (me.room.phase === 'discussion') {
    const chatBefore = me.room.chat?.length || 0;
    await wait(8000);
    const chatAfter = me.room.chat?.length || 0;
    const botMsgs = (me.room.chat || []).filter((m) => m.playerId.startsWith('bot-'));
    console.log(`   chat: ${chatBefore} → ${chatAfter}, w tym botów: ${botMsgs.length}`);
    assert(botMsgs.length > 0, 'boty pisały w czacie');
    if (botMsgs.length) console.log(`   przykład: "${botMsgs[botMsgs.length - 1].text}"`);
  }

  console.log('7) Klikam ready w discussion, czekam aż boty też');
  if (me.room.phase === 'discussion') {
    await emit(me.sock, 'game:ready');
    await waitFor(() => me.room?.phase !== 'discussion', 'wyjście z discussion');
    console.log('   → phase=' + me.room.phase);
  }

  console.log('8) W nocy boty same wykonują akcje');
  if (me.room.phase === 'night') {
    const myRole = me.room.players.find((p) => p.id === me.playerId)?.role;
    console.log('   moja rola:', myRole);
    if (myRole === 'mafia') {
      const target = me.room.players.find((p) => p.alive && p.role !== 'mafia');
      await emit(me.sock, 'night:action', {
        type: 'mafia_vote',
        targetId: target.id,
      });
    } else if (myRole === 'detective') {
      const target = me.room.players.find((p) => p.alive && p.id !== me.playerId);
      await emit(me.sock, 'night:action', {
        type: 'detective_check',
        targetId: target.id,
      });
    } else if (myRole === 'medic') {
      await emit(me.sock, 'night:action', {
        type: 'medic_save',
        targetId: me.playerId,
      });
    }
    await waitFor(() => me.room?.phase !== 'night', 'wyjście z night', 15000);
    console.log('   → phase=' + me.room.phase);
  }

  console.log('9) Pełen cykl do końca gry');
  let iterations = 0;
  while (me.room?.phase !== 'game_over' && iterations < 30) {
    iterations++;
    const me2 = me.room.players.find((p) => p.id === me.playerId);

    if (me.room.phase === 'day_announce') {
      if (me2?.alive) await emit(me.sock, 'game:ready');
      await waitFor(
        () => me.room?.phase !== 'day_announce',
        'wyjście z day_announce'
      );
    } else if (me.room.phase === 'day_vote') {
      if (me2?.alive) {
        const target = me.room.players.find((p) => p.alive && p.id !== me.playerId);
        if (target) await emit(me.sock, 'day:vote', { targetId: target.id });
      }
      await waitFor(() => me.room?.phase !== 'day_vote', 'wyjście z day_vote');
    } else if (me.room.phase === 'discussion') {
      if (me2?.alive) await emit(me.sock, 'game:ready');
      await waitFor(
        () => me.room?.phase !== 'discussion',
        'wyjście z discussion'
      );
    } else if (me.room.phase === 'night') {
      if (me2?.alive) {
        const role = me2.role;
        const alive = me.room.players.filter((p) => p.alive);
        if (role === 'mafia') {
          const t = alive.find((p) => p.role !== 'mafia');
          if (t)
            await emit(me.sock, 'night:action', {
              type: 'mafia_vote',
              targetId: t.id,
            });
        } else if (role === 'detective') {
          const t = alive.find((p) => p.id !== me.playerId);
          if (t)
            await emit(me.sock, 'night:action', {
              type: 'detective_check',
              targetId: t.id,
            });
        } else if (role === 'medic') {
          await emit(me.sock, 'night:action', {
            type: 'medic_save',
            targetId: me.playerId,
          });
        } else if (role === 'harakiri') {
          await emit(me.sock, 'night:action', { type: 'harakiri_skip' });
        }
      }
      await waitFor(() => me.room?.phase !== 'night', 'wyjście z night');
    } else {
      await wait(200);
    }
  }

  assert(me.room?.phase === 'game_over', `gra zakończona po ${iterations} iteracji`);
  console.log('   Wynik:', me.room?.winner?.message);

  console.log('10) Restart przez hosta resetuje wszystkich (boty zostają)');
  await emit(me.sock, 'game:restart');
  await wait(150);
  assert(me.room?.phase === 'lobby', 'wracamy do lobby');
  assert(
    me.room?.players?.every((p) => p.alive && !p.role),
    'wszyscy żywi i bez ról'
  );
  assert(
    me.room?.players?.filter((p) => p.isBot).length === 4,
    'boty zostały po restarcie'
  );

  console.log('\n✅ Boty działają zgodnie z założeniami\n');
  me.sock.disconnect();
  process.exit(0);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
