<template>
  <q-layout view="hHh lpR fFf" class="page-mafia">
    <q-header elevated class="bg-dark">
      <q-toolbar>
        <q-toolbar-title>
          Mafia
          <span class="text-caption text-grey-5 q-ml-sm"
            >— {{ player.nickname }}</span
          >
        </q-toolbar-title>
        <q-btn
          v-if="canRename"
          flat
          round
          icon="edit"
          aria-label="Zmień pseudonim"
          @click="openRename"
        />
        <q-btn flat round icon="refresh" @click="refreshRooms" />
      </q-toolbar>
    </q-header>

    <q-page-container>
      <q-page class="q-pa-md" style="max-width: 720px; margin: 0 auto">
        <div v-if="resumeRoom" class="card-glass q-pa-md q-mb-lg">
          <div class="row items-center q-col-gutter-md">
            <div class="col">
              <div class="text-h6 text-amber">Wróć do aktywnej gry</div>
              <p class="text-body2 text-grey-4 q-mb-none q-mt-xs">
                <strong>{{ resumeRoom.name }}</strong>
                <span class="mono text-amber q-ml-sm">{{
                  resumeRoom.code
                }}</span>
                · {{ phaseLabel(resumeRoom.phase) }}
                <span
                  v-if="!resumeRoom.connected"
                  class="text-negative q-ml-sm"
                >
                  (jesteś offline w pokoju)
                </span>
              </p>
            </div>
            <div class="col-auto row q-gutter-sm">
              <q-btn
                color="primary"
                icon="login"
                label="Wróć do pokoju"
                :loading="rejoining"
                @click="returnToRoom"
              />
              <q-btn
                flat
                color="grey-5"
                label="Opuść"
                :disable="rejoining"
                @click="abandonRoom"
              />
            </div>
          </div>
        </div>

        <div class="row q-col-gutter-md q-mb-lg">
          <div class="col-12 col-md-6">
            <div class="card-glass q-pa-md">
              <div class="text-h6 q-mb-md">Utwórz pokój</div>
              <q-input
                v-model="newRoomName"
                label="Nazwa pokoju"
                outlined
                dense
                class="q-mb-md"
              />
              <q-checkbox
                v-model="isPrivate"
                label="Pokój prywatny (bez listy publicznej)"
              />
              <q-btn
                class="full-width q-mt-md"
                color="primary"
                label="Utwórz"
                :loading="creating"
                @click="createRoom"
              />
            </div>
          </div>
          <div class="col-12 col-md-6">
            <div class="card-glass q-pa-md">
              <div class="text-h6 q-mb-md">Dołącz po kodzie</div>
              <q-input
                v-model="joinCode"
                label="Kod pokoju"
                outlined
                dense
                maxlength="5"
                class="q-mb-md mono"
                @update:model-value="joinCode = ($event || '').toUpperCase()"
              />
              <q-btn
                class="full-width"
                color="amber"
                text-color="dark"
                label="Dołącz"
                :loading="joining"
                :disable="joinCode.length < 5"
                @click="joinByCode"
              />
            </div>
          </div>
        </div>

        <div class="card-glass q-pa-md">
          <div class="text-h6 q-mb-md">Publiczne pokoje</div>
          <q-list v-if="game.roomsList.length" separator>
            <q-item v-for="r in game.roomsList" :key="r.code">
              <q-item-section>
                <q-item-label>{{ r.name }}</q-item-label>
                <q-item-label caption>
                  Kod: <span class="mono text-amber">{{ r.code }}</span> ·
                  {{ r.playerCount }}/{{ r.maxPlayers }} · host:
                  {{ r.hostNickname }}
                </q-item-label>
              </q-item-section>
              <q-item-section side>
                <q-btn
                  flat
                  color="amber"
                  label="Dołącz"
                  :disable="r.playerCount >= r.maxPlayers"
                  @click="joinRoom(r.code)"
                />
              </q-item-section>
            </q-item>
          </q-list>
          <p v-else class="text-grey-6 text-center q-py-lg">
            Brak publicznych pokoi — utwórz własny!
          </p>
        </div>
      </q-page>
    </q-page-container>

    <NicknameRenameDialog v-model="renameOpen" />
  </q-layout>
</template>

<script setup>
import { ref, computed, onMounted } from "vue";
import { useRouter } from "vue-router";
import { useQuasar } from "quasar";
import { usePlayerStore } from "../stores/player";
import { useGameStore } from "../stores/game";
import { PHASE_LABELS } from "../composables/labels";
import NicknameRenameDialog from "../components/NicknameRenameDialog.vue";

const $q = useQuasar();
const router = useRouter();
const player = usePlayerStore();
const game = useGameStore();

const newRoomName = ref("");
const isPrivate = ref(false);
const joinCode = ref("");
const creating = ref(false);
const joining = ref(false);
const rejoining = ref(false);
const renameOpen = ref(false);

const resumeRoom = computed(() => game.activeRoom);

const canRename = computed(() => {
  if (game.roomState?.phase && game.roomState.phase !== "lobby") return false;
  if (resumeRoom.value?.phase && resumeRoom.value.phase !== "lobby")
    return false;
  return true;
});

function phaseLabel(phase) {
  return PHASE_LABELS[phase] || phase || "";
}

onMounted(async () => {
  game.connect(player.playerId, player.nickname);
  game.emit("rooms:list");
  await game.refreshActiveRoom();
});

function refreshRooms() {
  game.emit("rooms:list");
}

function openRename() {
  renameOpen.value = true;
}

async function createRoom() {
  creating.value = true;
  const res = await game.emit("room:create", {
    name: newRoomName.value.trim() || undefined,
    isPrivate: isPrivate.value,
  });
  creating.value = false;
  if (res.error) $q.notify({ type: "negative", message: res.error });
  else {
    applyAssignedNickname(res);
    player.setActiveRoom(res.code);
    router.push({ name: "room", params: { code: res.code } });
  }
}

function applyAssignedNickname(res) {
  if (res.nickname && res.nickname !== player.nickname) {
    player.setNickname(res.nickname);
    $q.notify({
      type: "info",
      message: `Pseudonim w pokoju: ${res.nickname}`,
      timeout: 2500,
    });
  }
}

async function joinRoom(code) {
  joining.value = true;
  const res = await game.emit("room:join", { code });
  joining.value = false;
  if (res.error) $q.notify({ type: "negative", message: res.error });
  else {
    applyAssignedNickname(res);
    player.setActiveRoom(res.code);
    router.push({ name: "room", params: { code: res.code } });
  }
}

async function returnToRoom() {
  rejoining.value = true;
  const res = await game.rejoinActiveRoom();
  rejoining.value = false;
  if (res.error) {
    $q.notify({ type: "negative", message: res.error });
    await game.refreshActiveRoom();
    return;
  }
  applyAssignedNickname(res);
  if (res.reconnected) {
    $q.notify({ type: "info", message: "Wracasz do gry…", timeout: 2000 });
  }
  router.push({
    name: "room",
    params: { code: res.code || player.activeRoomCode },
  });
}

async function abandonRoom() {
  const code = resumeRoom.value?.code || player.activeRoomCode;
  if (!code) return;
  const res = await game.emit("room:abandon", { code });
  if (res.error) $q.notify({ type: "negative", message: res.error });
  else {
    player.clearActiveRoom();
    $q.notify({ type: "info", message: "Opuszczono pokój." });
    await game.refreshActiveRoom();
  }
}

function joinByCode() {
  joinRoom(joinCode.value.trim().toUpperCase());
}
</script>
