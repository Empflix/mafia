<template>
  <q-layout view="hHh lpR fFf" class="page-mafia">
    <q-page-container>
      <q-page class="flex flex-center q-pa-md">
        <div class="card-glass q-pa-xl" style="max-width: 420px; width: 100%">
          <div class="text-center q-mb-lg">
            <div style="font-size: 3rem">🎭</div>
            <h1 class="text-h4 q-mt-sm" style="color: #c9a227; font-weight: 700">Mafia</h1>
            <p class="text-grey-5 q-mt-sm">Gra towarzyska na żywo — znajdź mafię zanim będzie za późno</p>
          </div>

          <q-input
            v-model="nameInput"
            label="Twój pseudonim"
            outlined
            dense
            maxlength="24"
            counter
            :rules="[(v) => (v && v.trim().length >= 2) || 'Min. 2 znaki']"
            @keyup.enter="enter"
          />

          <q-btn
            class="full-width q-mt-lg"
            color="primary"
            size="lg"
            label="Wejdź do gry"
            :disable="!canEnter"
            @click="enter"
          />

          <div class="row items-center q-my-md">
            <div class="col"><q-separator color="grey-8" /></div>
            <div class="col-auto q-px-sm text-grey-6 text-caption">albo</div>
            <div class="col"><q-separator color="grey-8" /></div>
          </div>

          <q-btn
            class="full-width"
            color="amber"
            text-color="dark"
            outline
            icon="smart_toy"
            label="Tryb demo — graj z botami"
            :disable="!canEnter"
            :loading="demoLoading"
            @click="startDemo"
          />
          <p class="text-caption text-grey-6 text-center q-mt-sm">
            Stworzy prywatny pokój z 4 botami — od razu możesz testować rozgrywkę
          </p>
        </div>
      </q-page>
    </q-page-container>
  </q-layout>
</template>

<script setup>
import { ref, computed } from 'vue';
import { useRouter } from 'vue-router';
import { useQuasar } from 'quasar';
import { usePlayerStore } from '../stores/player';
import { useGameStore } from '../stores/game';
import { trackEvent } from '../services/firebase';

const $q = useQuasar();
const router = useRouter();
const player = usePlayerStore();
const game = useGameStore();
const nameInput = ref(player.nickname || '');
const demoLoading = ref(false);

const canEnter = computed(() => nameInput.value.trim().length >= 2);

function ensureConnected() {
  player.setNickname(nameInput.value.trim());
  game.connect(player.playerId, player.nickname);
}

function enter() {
  if (!canEnter.value) return;
  ensureConnected();
  trackEvent('login', { method: 'nickname' });
  router.push({ name: 'lobby' });
}

async function startDemo() {
  if (!canEnter.value) return;
  ensureConnected();
  demoLoading.value = true;
  trackEvent('demo_started');
  await new Promise((r) => setTimeout(r, 250));
  const res = await game.emit('demo:create');
  demoLoading.value = false;
  if (res.error) {
    $q.notify({ type: 'negative', message: res.error });
    return;
  }
  player.setActiveRoom(res.code);
  router.push({ name: 'room', params: { code: res.code } });
}
</script>
