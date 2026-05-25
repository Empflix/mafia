<template>
  <div class="card-glass q-pa-md night-panel">
    <div class="text-h6 q-mb-md">🌙 Akcje nocne</div>

    <template v-if="myRole === 'mafia'">
      <p class="text-body2 q-mb-sm">Głosuj, kogo z miasta wyeliminować:</p>
      <p v-if="mafiaTeammates?.length" class="text-caption text-amber q-mb-sm">
        Wspólnicy: {{ mafiaTeammates.join(', ') }}
        <span v-if="mafiaTeammates.length >= 1">
          — przy remisie głosów cel wybierany jest losowo.
        </span>
      </p>
      <q-list
        v-if="mafiaTeamVotes?.length > 1"
        dense
        bordered
        class="rounded-borders q-mb-md bg-grey-10"
      >
        <q-item-label header class="text-grey-5 text-caption">Głosy mafii</q-item-label>
        <q-item v-for="v in mafiaTeamVotes" :key="v.voterId" dense>
          <q-item-section>
            <q-item-label :class="{ 'text-amber': v.isSelf }">
              {{ v.voterNickname }}{{ v.isSelf ? ' (Ty)' : '' }}
            </q-item-label>
            <q-item-label caption :class="v.targetNickname ? 'text-negative' : 'text-grey-6'">
              {{
                v.targetNickname
                  ? `Cel: ${v.targetNickname}`
                  : 'Jeszcze nie głosował'
              }}
            </q-item-label>
          </q-item-section>
          <q-item-section v-if="v.targetNickname" side>
            <q-icon name="gps_fixed" color="negative" size="sm" />
          </q-item-section>
        </q-item>
      </q-list>
      <q-select
        v-model="target"
        :options="mafiaTargets"
        label="Cel mafii"
        emit-value
        map-options
        outlined
        dense
        class="q-mb-md"
        :disable="status?.mafiaVoted"
      />
      <q-btn
        color="negative"
        :label="status?.mafiaVoted ? 'Głos oddany ✓' : 'Zagłosuj'"
        :disable="!target || status?.mafiaVoted"
        @click="vote('mafia_vote')"
      />
    </template>

    <template v-else-if="myRole === 'detective'">
      <p class="text-body2 q-mb-sm">Sprawdź jedną osobę:</p>
      <q-select
        v-model="target"
        :options="otherTargets"
        label="Podejrzany"
        emit-value
        map-options
        outlined
        dense
        class="q-mb-md"
        :disable="status?.detectiveDone"
      />
      <q-btn
        color="info"
        :label="status?.detectiveDone ? 'Sprawdzono ✓' : 'Sprawdź'"
        :disable="!target || status?.detectiveDone"
        @click="vote('detective_check')"
      />
      <q-banner v-if="detectiveResult" class="q-mt-md bg-dark text-white" rounded>
        <q-icon
          :name="detectiveResult.isMafia ? 'gpp_bad' : 'verified_user'"
          :color="detectiveResult.isMafia ? 'negative' : 'positive'"
          class="q-mr-sm"
        />
        <strong>{{ detectiveResult.nickname }}</strong> —
        <span :class="detectiveResult.isMafia ? 'text-negative' : 'text-positive'">
          {{ detectiveResult.isMafia ? 'to MAFIA!' : 'nie jest mafią' }}
        </span>
      </q-banner>
    </template>

    <template v-else-if="myRole === 'medic'">
      <p class="text-body2 q-mb-sm">Uratuj jedną osobę przed mafią (możesz też siebie):</p>
      <q-select
        v-model="target"
        :options="aliveOptions"
        label="Pacjent"
        emit-value
        map-options
        outlined
        dense
        class="q-mb-md"
        :disable="status?.medicDone"
      />
      <q-btn
        color="positive"
        :label="status?.medicDone ? 'Zmień ratunek' : 'Uratuj'"
        :disable="!target"
        @click="vote('medic_save')"
      />
      <q-banner
        v-if="medicTargetNickname || status?.medicDone"
        class="q-mt-md bg-positive text-white"
        rounded
        dense
      >
        Chronisz: <strong>{{ medicTargetNickname || '—' }}</strong>
        <span class="text-caption q-ml-sm">(możesz zmienić cel do końca nocy)</span>
      </q-banner>
    </template>

    <template v-else-if="myRole === 'harakiri'">
      <p class="text-body2 q-mb-sm">
        Możesz się poświęcić i zabrać ze sobą jedną osobę (jednorazowo):
      </p>
      <q-select
        v-model="target"
        :options="otherTargets"
        label="Ofiara"
        emit-value
        map-options
        outlined
        dense
        class="q-mb-md"
        :disable="status?.harakiriDone"
      />
      <div class="row q-gutter-sm">
        <q-btn
          color="negative"
          :label="status?.harakiriDone ? 'Wybrano ✓' : 'Harakiri!'"
          :disable="!target || status?.harakiriDone"
          @click="vote('harakiri')"
        />
        <q-btn
          flat
          label="Pomiń tej nocy"
          :disable="status?.harakiriDone"
          @click="skipHarakiri"
        />
      </div>
    </template>

    <template v-else>
      <p class="text-grey-5">Czekaj w ciszy na zakończenie nocy…</p>
      <q-linear-progress indeterminate color="amber" class="q-mt-md" />
    </template>
  </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue';
import { useQuasar } from 'quasar';
import { useGameStore } from '../stores/game';

const props = defineProps({
  players: { type: Array, default: () => [] },
  myRole: String,
  myId: String,
  phase: String,
  mafiaTeammates: Array,
  mafiaTeamVotes: { type: Array, default: () => [] },
  detectiveResult: Object,
  medicTargetNickname: String,
  status: Object,
});

const $q = useQuasar();
const game = useGameStore();
const target = ref(null);

const alivePlayers = computed(() =>
  props.players.filter((p) => p.alive)
);

const aliveOptions = computed(() =>
  alivePlayers.value.map((p) => ({ label: p.nickname, value: p.id }))
);

const otherTargets = computed(() =>
  aliveOptions.value.filter((o) => o.value !== props.myId)
);

const mafiaTargets = computed(() => {
  const mates = new Set(props.mafiaTeammates || []);
  return aliveOptions.value.filter(
    (o) => o.value !== props.myId && !mates.has(o.label)
  );
});

watch(
  () => props.phase,
  (phase, prev) => {
    if (phase === 'night' && prev !== 'night') {
      target.value = null;
    }
  }
);

watch(
  () => props.medicTargetNickname,
  (nick) => {
    if (nick && props.myRole === 'medic') {
      const match = aliveOptions.value.find((o) => o.label === nick);
      if (match) target.value = match.value;
    }
  }
);

async function vote(type) {
  const res = await game.emit('night:action', { type, targetId: target.value });
  if (res.error) $q.notify({ type: 'negative', message: res.error });
  else if (res.savedNickname) {
    $q.notify({
      type: 'positive',
      message: `Chronisz: ${res.savedNickname}`,
      timeout: 2500,
    });
  } else {
    $q.notify({ type: 'positive', message: 'Akcja zapisana.', timeout: 1500 });
  }
}

async function skipHarakiri() {
  const res = await game.emit('night:action', { type: 'harakiri_skip' });
  if (res.error) $q.notify({ type: 'negative', message: res.error });
  else $q.notify({ type: 'info', message: 'Pominięto.', timeout: 1500 });
}
</script>
