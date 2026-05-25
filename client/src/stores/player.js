import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { uuid } from '../utils/uuid';

const STORAGE_KEY = 'mafia_player';

function loadStored() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {
    return null;
  }
}

export const usePlayerStore = defineStore('player', () => {
  const stored = loadStored();
  const playerId = ref(stored?.playerId || uuid());
  const nickname = ref(stored?.nickname || '');
  const activeRoomCode = ref(stored?.activeRoomCode || null);

  const isLoggedIn = computed(() => nickname.value.trim().length >= 2);

  function setNickname(name) {
    nickname.value = name.trim().slice(0, 24);
    persist();
  }

  function setActiveRoom(code) {
    activeRoomCode.value = code ? String(code).toUpperCase() : null;
    persist();
  }

  function clearActiveRoom() {
    setActiveRoom(null);
  }

  function persist() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        playerId: playerId.value,
        nickname: nickname.value,
        activeRoomCode: activeRoomCode.value,
      })
    );
  }

  return {
    playerId,
    nickname,
    activeRoomCode,
    isLoggedIn,
    setNickname,
    setActiveRoom,
    clearActiveRoom,
    persist,
  };
});
