<template>
  <q-layout view="hHh lpR fFf" class="page-mafia">
    <q-header elevated class="bg-dark">
      <q-toolbar>
        <q-btn flat round icon="arrow_back" @click="leave" />
        <q-toolbar-title>
          {{ state?.name || "Pokój" }}
          <span class="mono text-caption text-amber q-ml-sm">{{ code }}</span>
        </q-toolbar-title>
        <q-btn
          v-if="canRenameNick"
          flat
          round
          icon="edit"
          aria-label="Zmień pseudonim"
          @click="renameOpen = true"
        />
        <q-chip
          v-if="!game.connected"
          color="negative"
          text-color="white"
          icon="wifi_off"
          dense
          clickable
          @click="reconnect"
        >
          Offline — kliknij, aby wrócić
        </q-chip>
      </q-toolbar>
    </q-header>

    <q-page-container>
      <q-page
        v-if="state"
        class="q-pa-md"
        style="max-width: 960px; margin: 0 auto"
      >
        <div class="phase-banner q-mb-md">
          {{ phaseLabel
          }}<span v-if="state.round"> — runda {{ state.round }}</span>
        </div>
        <p class="text-caption text-grey-5 q-mb-lg">{{ phaseHint }}</p>

        <!-- LOBBY -->
        <template v-if="state.phase === 'lobby'">
          <div class="row q-col-gutter-md">
            <div class="col-12 col-md-5">
              <PlayerList :players="state.players" :host-id="state.hostId" />
              <q-btn
                v-if="isHost"
                class="full-width q-mt-md"
                color="primary"
                size="lg"
                label="Rozpocznij grę"
                :disable="!state.canStart"
                @click="startGame"
              />
              <p
                v-if="!state.canStart"
                class="text-caption text-grey-6 q-mt-sm text-center"
              >
                Potrzeba min. {{ state.minPlayers }} graczy (obecnie
                {{ connectedCount }})
              </p>
              <q-banner class="q-mt-md bg-grey-9 text-grey-4" rounded>
                <div class="text-caption">
                  <strong>Skład ról dla {{ connectedCount }} graczy:</strong
                  ><br />
                  {{ rolePreview }}
                </div>
              </q-banner>

              <div v-if="isHost" class="card-glass q-pa-md q-mt-md">
                <div class="text-subtitle2 text-grey-4 q-mb-sm">
                  <q-icon name="smart_toy" class="q-mr-xs" />
                  Boty (demo)
                </div>
                <div class="row q-gutter-xs">
                  <q-btn
                    flat
                    dense
                    color="amber"
                    icon="add"
                    label="1 bot"
                    :disable="connectedCount >= state.maxPlayers"
                    @click="addBot"
                  />
                  <q-btn
                    flat
                    dense
                    color="amber"
                    icon="group_add"
                    label="Wypełnij do 5"
                    :disable="connectedCount >= 5"
                    @click="fillBots(5)"
                  />
                  <q-btn
                    flat
                    dense
                    color="amber"
                    icon="groups"
                    label="Do 7"
                    :disable="connectedCount >= 7"
                    @click="fillBots(7)"
                  />
                  <q-btn
                    v-if="hasBots"
                    flat
                    dense
                    color="negative"
                    icon="delete"
                    label="Usuń boty"
                    @click="removeBots"
                  />
                </div>
              </div>
            </div>
            <div class="col-12 col-md-7">
              <ChatPanel :messages="state.chat" />
            </div>
          </div>
        </template>

        <!-- ROLE REVEAL -->
        <template v-else-if="state.phase === 'role_reveal'">
          <div class="card-glass role-card q-mb-lg">
            <p class="role-reveal-hint text-grey-5">
              Najedź myszką, aby podejrzeć rolę (odejdź — zniknie)
            </p>
            <div class="role-reveal-secret">
              <div class="role-icon">{{ roleIcon(state.myRole) }}</div>
              <div class="role-name">{{ state.myRoleLabel }}</div>
              <p class="q-mt-md text-body1">{{ roleDesc(state.myRole) }}</p>
              <p v-if="state.mafiaTeammates?.length" class="text-amber q-mt-md">
                Twoi wspólnicy: {{ state.mafiaTeammates.join(", ") }}
              </p>
            </div>
          </div>
          <q-btn
            color="primary"
            size="lg"
            class="full-width"
            :label="
              state.roleRevealSeen
                ? 'Czekam na innych…'
                : 'Zapamiętałem — gotowy'
            "
            :disable="state.roleRevealSeen"
            @click="ready"
          />
        </template>

        <!-- DISCUSSION -->
        <template v-else-if="state.phase === 'discussion'">
          <div
            v-if="state.lastDay?.deaths?.length"
            class="death-card"
            :class="[
              `role-${state.lastDay.deaths[0].role}`,
              isKeyRole(state.lastDay.deaths[0].role) ? 'key-role-strike' : '',
            ]"
          >
            <div class="death-emoji">⚖️</div>
            <div class="death-name">{{ state.lastDay.deaths[0].nickname }}</div>
            <div class="death-role">
              {{ roleLabel(state.lastDay.deaths[0].role) }}
            </div>
            <div class="death-flavor">
              {{ lynchFlavor(state.lastDay.deaths[0]) }}
            </div>
          </div>
          <q-banner
            v-else-if="state.lastDay && !state.lastDay.deaths?.length"
            class="bg-dark q-mb-md text-grey-5"
            rounded
          >
            Głosowanie zakończyło się remisem — nikt nie został wylinczowany.
          </q-banner>

          <div class="row q-col-gutter-md">
            <div class="col-12 col-md-5">
              <PlayerList
                :players="state.players"
                :host-id="state.hostId"
                :ready-ids="state.readyIds"
              />
              <q-btn
                v-if="amAlive"
                class="full-width q-mt-md"
                :color="iAmReady ? 'grey' : 'primary'"
                :label="iAmReady ? 'Gotowy ✓' : 'Gotowy — przejdź do nocy'"
                :disable="iAmReady"
                @click="ready"
              />
              <p v-else class="text-caption text-center text-grey-6 q-mt-md">
                Jesteś poza grą — możesz tylko obserwować.
              </p>
            </div>
            <div class="col-12 col-md-7">
              <ChatPanel :messages="state.chat" :disabled="!amAlive" />
            </div>
          </div>
        </template>

        <!-- NIGHT -->
        <template v-else-if="state.phase === 'night'">
          <div class="row q-col-gutter-md">
            <div class="col-12 col-md-5">
              <PlayerList :players="state.players" :host-id="state.hostId" />
            </div>
            <div class="col-12 col-md-7">
              <NightActions
                v-if="amAlive"
                :players="state.players"
                :my-role="myPlayer?.role"
                :my-id="player.playerId"
                :phase="state.phase"
                :mafia-teammates="state.mafiaTeammates"
                :mafia-team-votes="state.mafiaTeamVotes"
                :detective-result="state.detectiveResult"
                :medic-target-nickname="state.myMedicTarget"
                :status="state.nightStatus"
              />
              <div v-else class="card-glass q-pa-md text-grey-5 text-center">
                Jesteś poza grą — czekaj na zakończenie nocy…
              </div>
            </div>
          </div>
        </template>

        <!-- DAY ANNOUNCE -->
        <template v-else-if="state.phase === 'day_announce'">
          <PhaseCountdown
            :phase-ends-at="state.phaseEndsAt"
            label="Głosowanie za"
            :total-ms="5000"
          />
          <div class="card-glass q-pa-lg q-mb-md">
            <div class="text-h4 q-mb-md text-center">☀️ Poranek</div>
            <template v-if="state.lastNight?.deaths?.length">
              <div
                v-for="d in state.lastNight.deaths"
                :key="d.id"
                class="death-card"
                :class="[
                  `role-${d.role}`,
                  isKeyRole(d.role) ? 'key-role-strike' : '',
                ]"
              >
                <div class="death-emoji">{{ deathEmoji(d.role) }}</div>
                <div class="death-name">{{ d.nickname }}</div>
                <div class="death-role">{{ roleLabel(d.role) }}</div>
                <div class="death-flavor">{{ deathFlavor(d) }}</div>
              </div>
            </template>
            <q-banner
              v-else-if="state.lastNight?.medicIntervened"
              class="bg-positive text-white q-mb-md"
              rounded
            >
              <q-icon name="medical_services" class="q-mr-sm" />
              Medyk uratował ofiarę ataku mafii — nikt nie zginął w nocy.
            </q-banner>
            <p v-else class="text-grey-5 text-h6 text-center">
              Spokojna noc — nikt nie zginął.
            </p>
          </div>
          <p
            v-if="amAlive"
            class="text-caption text-center text-grey-6 q-mt-md"
          >
            Za chwilę automatycznie przejdziecie do głosowania. Możesz też
            przyspieszyć:
          </p>
          <q-btn
            v-if="amAlive"
            color="primary"
            size="lg"
            class="full-width q-mt-sm"
            outline
            :label="
              iAmReady ? 'Czekam na innych…' : 'Przejdź do głosowania teraz'
            "
            :disable="iAmReady"
            @click="ready"
          />
          <p v-else class="text-caption text-center text-grey-6 q-mt-md">
            Jesteś poza grą — czekaj na pozostałych.
          </p>
        </template>

        <!-- DAY VOTE -->
        <template v-else-if="state.phase === 'day_vote'">
          <PhaseCountdown
            :phase-ends-at="state.phaseEndsAt"
            label="Koniec głosowania za"
            :total-ms="40000"
          />
          <div class="row q-col-gutter-md">
            <div class="col-12 col-md-5">
              <PlayerList
                :players="state.players"
                :host-id="state.hostId"
                :selectable="amAlive && !state.myDayVote"
                :selected-id="dayVoteTarget || state.myDayVote"
                :vote-tally="state.dayVoteTally"
                @select="dayVoteTarget = $event"
              />
              <q-btn
                v-if="amAlive"
                class="full-width q-mt-md"
                color="negative"
                :label="state.myDayVote ? 'Głos oddany ✓' : 'Oddaj głos'"
                :disable="!dayVoteTarget || !!state.myDayVote"
                @click="castDayVote"
              />
              <p v-else class="text-caption text-center text-grey-6 q-mt-md">
                Jesteś poza grą — nie głosujesz.
              </p>
            </div>
            <div class="col-12 col-md-7">
              <ChatPanel :messages="state.chat" :disabled="!amAlive" />
            </div>
          </div>
        </template>

        <!-- GAME OVER -->
        <template v-else-if="state.phase === 'game_over'">
          <div class="card-glass q-pa-xl text-center">
            <div style="font-size: 3rem">
              {{ state.winner?.winner === "mafia" ? "🔫" : "🏆" }}
            </div>
            <h2 class="text-h4 q-mt-md text-amber">
              {{ state.winner?.message }}
            </h2>
            <PlayerList class="q-mt-lg" :players="state.players" show-role />
            <div class="row q-gutter-sm justify-center q-mt-lg">
              <q-btn
                v-if="isHost"
                color="primary"
                size="lg"
                icon="replay"
                label="Zagraj jeszcze raz"
                @click="restart"
              />
              <q-btn flat color="amber" label="Wróć do lobby" @click="leave" />
            </div>
            <p v-if="!isHost" class="text-caption text-grey-6 q-mt-md">
              Czekamy na hosta na restart…
            </p>
          </div>
        </template>
      </q-page>

      <q-page v-else class="flex flex-center column q-pa-md text-center">
        <template v-if="player.activeRoomCode || game.rejoining">
          <q-icon
            name="wifi_off"
            color="negative"
            size="56px"
            class="q-mb-md"
          />
          <p class="text-h6">Utracono połączenie</p>
          <p class="text-grey-5 q-mb-lg">
            Pokój
            <span class="mono text-amber">{{
              code || player.activeRoomCode
            }}</span>
            nadal czeka — możesz wrócić do gry.
          </p>
          <q-btn
            color="primary"
            size="lg"
            icon="refresh"
            label="Wróć do pokoju"
            class="q-mb-sm full-width"
            style="max-width: 280px"
            :loading="game.rejoining"
            @click="reconnect"
          />
          <q-btn flat color="grey-5" label="Lista pokoi" @click="goLobby" />
        </template>
        <q-spinner-dots v-else color="amber" size="48px" />
      </q-page>
    </q-page-container>

    <NicknameRenameDialog v-model="renameOpen" />
  </q-layout>
</template>

<script setup>
import { ref, computed, onMounted, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useQuasar } from "quasar";
import { usePlayerStore } from "../stores/player";
import { useGameStore } from "../stores/game";
import {
  PHASE_LABELS,
  PHASE_HINTS,
  ROLE_ICONS,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
} from "../composables/labels";
import { roleSetupSummary } from "../composables/roleSetup";
import ChatPanel from "../components/ChatPanel.vue";
import PlayerList from "../components/PlayerList.vue";
import NightActions from "../components/NightActions.vue";
import PhaseCountdown from "../components/PhaseCountdown.vue";
import NicknameRenameDialog from "../components/NicknameRenameDialog.vue";
import { trackEvent } from "../services/firebase";

const $q = useQuasar();
const route = useRoute();
const router = useRouter();
const player = usePlayerStore();
const game = useGameStore();

const code = computed(() => route.params.code?.toUpperCase());
const state = computed(() => game.roomState);
const dayVoteTarget = ref(null);
const renameOpen = ref(false);

const canRenameNick = computed(() => state.value?.phase === "lobby");

const myPlayer = computed(() =>
  state.value?.players?.find((p) => p.id === player.playerId),
);
const isHost = computed(() => state.value?.hostId === player.playerId);
const amAlive = computed(() => myPlayer.value?.alive !== false);
const iAmReady = computed(() =>
  state.value?.readyIds?.includes(player.playerId),
);
const connectedCount = computed(
  () => state.value?.players?.filter((p) => p.connected).length || 0,
);
const hasBots = computed(() => state.value?.players?.some((p) => p.isBot));
const phaseLabel = computed(() => PHASE_LABELS[state.value?.phase] || "");
const phaseHint = computed(() => PHASE_HINTS[state.value?.phase] || "");

const rolePreview = computed(() => {
  const n = connectedCount.value;
  const min = state.value?.minPlayers ?? 5;
  return roleSetupSummary(n, min);
});

onMounted(async () => {
  game.connect(player.playerId, player.nickname);
  player.setActiveRoom(code.value);
  const res = await game.emit("room:join", { code: code.value });
  if (res.error) {
    $q.notify({ type: "negative", message: res.error });
    player.clearActiveRoom();
    router.push({ name: "lobby" });
  } else {
    if (res.nickname && res.nickname !== player.nickname) {
      player.setNickname(res.nickname);
      $q.notify({
        type: "info",
        message: `Pseudonim w pokoju: ${res.nickname}`,
        timeout: 2500,
      });
    }
    player.setActiveRoom(res.code || code.value);
    if (res.reconnected) {
      $q.notify({ type: "info", message: "Wracasz do gry…", timeout: 1500 });
    }
  }
});

watch(
  () => game.connected,
  (isConnected) => {
    if (isConnected && !state.value && player.activeRoomCode) {
      reconnect();
    }
  },
);

watch(
  () => game.detectiveFlash,
  (v) => {
    if (v) {
      $q.notify({
        type: v.isMafia ? "negative" : "positive",
        message: `${v.nickname}: ${v.isMafia ? "MAFIA!" : "nie mafia"}`,
        timeout: 8000,
        icon: v.isMafia ? "gpp_bad" : "verified_user",
      });
    }
  },
  { deep: true },
);

watch(
  () => state.value?.phase,
  (newPhase, oldPhase) => {
    if (newPhase !== oldPhase) {
      dayVoteTarget.value = null;
    }
    if (newPhase === "game_over" && oldPhase) {
      trackEvent("game_ended", {
        winner: state.value?.winner?.winner || "unknown",
        round: state.value?.round || 0,
      });
    }
    if (newPhase === "day_announce") {
      const deaths = state.value?.lastNight?.deaths || [];
      for (const d of deaths) {
        if (isKeyRole(d.role)) {
          $q.notify({
            type: "warning",
            icon: "priority_high",
            message: `${d.nickname} (${roleLabel(d.role)}) zginął w nocy!`,
            timeout: 6000,
            color: "amber-9",
            textColor: "white",
          });
        }
      }
    }
    if (newPhase === "discussion" && oldPhase === "day_vote") {
      const d = state.value?.lastDay?.deaths?.[0];
      if (d && isKeyRole(d.role)) {
        $q.notify({
          type: "warning",
          icon: "gavel",
          message: `Zlinczowano ${d.nickname} — to był ${roleLabel(d.role).toLowerCase()}!`,
          timeout: 6000,
          color: "amber-9",
          textColor: "white",
        });
      }
    }
  },
);

function roleIcon(role) {
  return ROLE_ICONS[role] || "🎭";
}
function roleDesc(role) {
  return ROLE_DESCRIPTIONS[role] || "";
}
function roleLabel(role) {
  return ROLE_LABELS[role] || role || "?";
}

const KEY_ROLES = new Set(["mafia", "detective", "medic", "harakiri"]);
function isKeyRole(role) {
  return KEY_ROLES.has(role);
}

const DEATH_EMOJI = {
  mafia: "🔫",
  detective: "🔍",
  medic: "💊",
  harakiri: "⚔️",
  civilian: "🕴️",
};
function deathEmoji(role) {
  return DEATH_EMOJI[role] || "💀";
}

function deathFlavor(d) {
  if (d.cause === "harakiri") {
    return d.role === "harakiri"
      ? "Poświęcił się i pociągnął kogoś za sobą."
      : "Zginął wciągnięty w harakiri.";
  }
  if (d.role === "detective")
    return "Mafia uciszyła detektywa — koniec sprawdzeń.";
  if (d.role === "medic")
    return "Medyk nie żyje — nikt już nikogo nie uratuje.";
  if (d.role === "mafia") return "Mafia traci wspólnika.";
  return "Mieszkańcy stracili jednego ze swoich.";
}

function lynchFlavor(d) {
  if (d.role === "mafia") return "Miasto trafiło! Jedna mafia mniej.";
  if (d.role === "detective")
    return "Lincz pochłonął detektywa — kiepski strzał.";
  if (d.role === "medic") return "Wylinczowano medyka — mafia się cieszy.";
  if (d.role === "harakiri")
    return "Harakiri zostało zlinczowane bez wykorzystania mocy.";
  return "Niewinny obywatel zlinczowany. Tragedia.";
}

async function startGame() {
  const res = await game.emit("game:start");
  if (res.error) $q.notify({ type: "negative", message: res.error });
  else trackEvent("game_started", { players: connectedCount.value });
}

async function ready() {
  const res = await game.emit("game:ready");
  if (res.error) $q.notify({ type: "negative", message: res.error });
}

async function castDayVote() {
  const res = await game.emit("day:vote", { targetId: dayVoteTarget.value });
  if (res.error) $q.notify({ type: "negative", message: res.error });
  else $q.notify({ type: "positive", message: "Głos oddany.", timeout: 1500 });
}

async function restart() {
  const res = await game.emit("game:restart");
  if (res.error) $q.notify({ type: "negative", message: res.error });
  else {
    game.clearAfterGame();
    $q.notify({
      type: "positive",
      message: "Nowa rozgrywka — wracamy do poczekalni.",
    });
  }
}

async function reconnect() {
  const res = await game.rejoinActiveRoom();
  if (res.error) {
    $q.notify({ type: "negative", message: res.error });
    return;
  }
  if (res.reconnected) {
    $q.notify({
      type: "positive",
      message: "Połączono ponownie.",
      timeout: 1500,
    });
  }
}

function goLobby() {
  game.leaveRoomOnly();
  router.push({ name: "lobby" });
}

async function leave() {
  await game.emit("room:leave");
  game.leaveRoomOnly();
  await game.refreshActiveRoom();
  router.push({ name: "lobby" });
}

async function addBot() {
  const res = await game.emit("bots:add");
  if (res.error) $q.notify({ type: "negative", message: res.error });
}

async function fillBots(target) {
  const res = await game.emit("bots:fill", { target });
  if (res.error) $q.notify({ type: "negative", message: res.error });
  else if (res.added > 0) {
    $q.notify({
      type: "positive",
      message: `Dodano ${res.added} botów.`,
      timeout: 1500,
    });
  }
}

async function removeBots() {
  const res = await game.emit("bots:remove");
  if (res.error) $q.notify({ type: "negative", message: res.error });
}
</script>
