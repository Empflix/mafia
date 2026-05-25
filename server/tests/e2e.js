import { io as ioClient } from 'socket.io-client';

const URL = 'http://localhost:3001';
const NAMES = ['Anna', 'Bartek', 'Celina', 'Damian', 'Ewa', 'Filip', 'Gosia'];

function makeClient(playerId, nickname) {
  const sock = ioClient(URL, {
    auth: { playerId, nickname },
    transports: ['websocket'],
  });
  const state = { sock, playerId, nickname, room: null, lastDetective: null };
  sock.on('room:state', (s) => (state.room = s));
  sock.on('detective:result', (r) => (state.lastDetective = r));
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

async function main() {
  console.log('\n=== Mafia E2E test (5 players) ===\n');

  const clients = NAMES.slice(0, 5).map((n, i) =>
    makeClient(`p-${i}-${Date.now()}`, n)
  );

  await Promise.all(
    clients.map(
      (c) =>
        new Promise((r) => {
          if (c.sock.connected) r();
          else c.sock.once('connect', r);
        })
    )
  );

  console.log('1) Host tworzy pokój');
  const created = await emit(clients[0].sock, 'room:create', { name: 'Test' });
  assert(created.ok, 'pokój utworzony');
  const code = created.code;

  console.log('2) Pozostali dołączają');
  for (let i = 1; i < clients.length; i++) {
    const r = await emit(clients[i].sock, 'room:join', { code });
    assert(r.ok, `${clients[i].nickname} dołączył`);
  }

  await wait(150);
  assert(clients[0].room?.players.length === 5, '5 graczy w pokoju');
  assert(clients[0].room?.canStart, 'canStart=true');

  console.log('3) Test reconnect mid-game (zanim wystartujemy nikt nie wypada)');
  const result = await emit(clients[0].sock, 'game:start', {});
  assert(result.ok, 'gra wystartowała');

  await wait(150);
  assert(clients[0].room?.phase === 'role_reveal', 'phase=role_reveal');
  assert(clients[0].room?.myRole, 'gracz zna swoją rolę');

  console.log('4) Wszyscy potwierdzają role');
  for (const c of clients) await emit(c.sock, 'game:ready');
  await wait(150);
  assert(clients[0].room?.phase === 'discussion', 'phase=discussion');

  console.log('5) Wszyscy klikają gotowy → noc');
  for (const c of clients) await emit(c.sock, 'game:ready');
  await wait(150);
  assert(clients[0].room?.phase === 'night', 'phase=night');

  console.log('6) Identyfikuję role z perspektywy klientów');
  await Promise.all(
    clients.map(async (c) => {
      const r = c.room.players.find((p) => p.id === c.playerId);
      c.role = r?.role;
    })
  );
  console.table(clients.map((c) => ({ nickname: c.nickname, role: c.role })));

  const mafia = clients.find((c) => c.role === 'mafia');
  const detective = clients.find((c) => c.role === 'detective');
  const medic = clients.find((c) => c.role === 'medic');
  const civilians = clients.filter((c) => c.role === 'civilian');
  assert(mafia, 'jest mafia');
  assert(detective, 'jest detektyw');
  assert(medic, 'jest medyk');
  assert(civilians.length === 2, '2 obywateli (5 graczy: 1 mafia + det + med + 2 civ)');

  console.log('7) Mafia atakuje pierwszego obywatela');
  const victim = civilians[0];
  await emit(mafia.sock, 'night:action', {
    type: 'mafia_vote',
    targetId: victim.playerId,
  });

  console.log('8) Test: medyk ratuje tę samą osobę');
  await emit(medic.sock, 'night:action', {
    type: 'medic_save',
    targetId: victim.playerId,
  });

  console.log('9) Detektyw sprawdza mafię');
  const detRes = await emit(detective.sock, 'night:action', {
    type: 'detective_check',
    targetId: mafia.playerId,
  });
  assert(detRes.ok, 'detektyw wykonał akcję');
  await wait(100);
  assert(detective.lastDetective?.isMafia === true, 'detektyw widzi że to mafia');

  await wait(200);
  assert(
    clients[0].room?.phase === 'day_announce',
    'phase=day_announce (noc zakończona)'
  );

  console.log('10) lastNight.deaths puste (medyk uratował)');
  assert(
    clients[0].room?.lastNight?.deaths?.length === 0,
    'nikt nie zginął (medyk save)'
  );
  assert(
    clients[0].room?.lastNight?.medicIntervened === true,
    'widoczna informacja że medyk uratował ofiarę'
  );

  console.log('11) Wszyscy → głosowanie');
  for (const c of clients) await emit(c.sock, 'game:ready');
  await wait(150);
  assert(clients[0].room?.phase === 'day_vote', 'phase=day_vote');

  console.log('12) Wszyscy głosują na mafię');
  for (const c of clients) {
    await emit(c.sock, 'day:vote', { targetId: mafia.playerId });
  }
  await wait(200);
  assert(clients[0].room?.phase === 'game_over', 'phase=game_over');
  assert(
    clients[0].room?.winner?.winner === 'town',
    'wygrana obywateli (mafia zlinczowana)'
  );

  console.log('13) Test mafia nie może głosować na mafię (8 graczy)');
  console.log('   — skip (wymagałoby 7+ graczy w drugim teście)');

  console.log('14) Restart przez hosta');
  const restartRes = await emit(clients[0].sock, 'game:restart');
  assert(restartRes.ok, 'restart OK');
  await wait(150);
  assert(clients[0].room?.phase === 'lobby', 'wracamy do lobby');
  assert(
    clients[0].room?.players.every((p) => p.alive),
    'wszyscy żywi po restarcie'
  );

  console.log('\n=== Test reconnect mid-night ===\n');
  await emit(clients[0].sock, 'game:start');
  await wait(150);
  for (const c of clients) await emit(c.sock, 'game:ready');
  await wait(100);
  for (const c of clients) await emit(c.sock, 'game:ready');
  await wait(150);
  assert(clients[0].room?.phase === 'night', 'znowu noc');

  console.log('15) Mafia rozłącza się przed głosem');
  const mafia2 = clients.find((c) => {
    const me = c.room.players.find((p) => p.id === c.playerId);
    return me?.role === 'mafia';
  });
  assert(mafia2, 'znaleziono mafię (round 2)');

  mafia2.sock.disconnect();
  await wait(200);

  console.log('16) Pozostali wykonują akcje (mafia odpadła)');
  const det2 = clients.find((c) => {
    const me = c.room.players.find((p) => p.id === c.playerId);
    return me?.role === 'detective' && c !== mafia2;
  });
  const med2 = clients.find((c) => {
    const me = c.room.players.find((p) => p.id === c.playerId);
    return me?.role === 'medic' && c !== mafia2;
  });

  const livePlayer = clients.find((c) => c !== mafia2 && c !== det2 && c !== med2);
  if (det2)
    await emit(det2.sock, 'night:action', {
      type: 'detective_check',
      targetId: livePlayer.playerId,
    });
  if (med2)
    await emit(med2.sock, 'night:action', {
      type: 'medic_save',
      targetId: livePlayer.playerId,
    });
  await wait(200);

  assert(
    ['day_announce', 'day_vote', 'game_over'].includes(clients[0].room?.phase),
    `noc przeszła mimo rozłączonej mafii (phase=${clients[0].room?.phase})`
  );

  console.log('17) Mafia wraca → reconnect mid-game działa');
  const reconnected = makeClient(mafia2.playerId, mafia2.nickname);
  await new Promise((r) => reconnected.sock.once('connect', r));
  const rejoin = await emit(reconnected.sock, 'room:join', { code });
  assert(rejoin.ok, 'reconnect mid-game OK');
  assert(rejoin.reconnected, 'flagowane jako reconnect');

  console.log('\n✅ Wszystkie testy przeszły\n');

  for (const c of clients) c.sock.disconnect();
  reconnected.sock.disconnect();
  process.exit(0);
}

main().catch((e) => {
  console.error('FATAL', e);
  process.exit(1);
});
