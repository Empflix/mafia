<template>
  <div class="card-glass q-pa-md">
    <div class="text-subtitle2 q-mb-sm text-grey-5">Czat</div>
    <div ref="scrollerRef" class="chat-messages q-mb-md">
      <div v-if="!messages.length" class="text-grey-6 text-center q-py-md">
        Brak wiadomości
      </div>
      <div v-for="m in messages" :key="m.id" class="msg">
        <span class="nick">{{ m.nickname }}</span>
        <span>{{ m.text }}</span>
      </div>
    </div>
    <q-input
      v-model="draft"
      dense
      outlined
      :placeholder="disabled ? 'Czat wyłączony w tej fazie' : 'Napisz wiadomość…'"
      :disable="disabled"
      maxlength="500"
      @keyup.enter="send"
    >
      <template #append>
        <q-btn flat round dense icon="send" :disable="disabled || !draft.trim()" @click="send" />
      </template>
    </q-input>
  </div>
</template>

<script setup>
import { ref, watch, nextTick, onMounted } from 'vue';
import { useQuasar } from 'quasar';
import { useGameStore } from '../stores/game';

const props = defineProps({
  messages: { type: Array, default: () => [] },
  disabled: { type: Boolean, default: false },
});

const $q = useQuasar();
const game = useGameStore();
const draft = ref('');
const scrollerRef = ref(null);

function scrollToBottom() {
  nextTick(() => {
    const el = scrollerRef.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

watch(
  () => props.messages.length,
  () => scrollToBottom()
);

onMounted(scrollToBottom);

async function send() {
  const text = draft.value.trim();
  if (!text) return;
  const res = await game.emit('chat:send', { text });
  if (res.error) $q.notify({ type: 'negative', message: res.error });
  else draft.value = '';
}
</script>
