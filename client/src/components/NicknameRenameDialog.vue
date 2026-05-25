<template>
  <q-dialog :model-value="modelValue" persistent @update:model-value="$emit('update:modelValue', $event)">
    <q-card class="card-glass" style="min-width: 300px">
      <q-card-section>
        <div class="text-h6">Zmień pseudonim</div>
        <p class="text-caption text-grey-5 q-mt-xs q-mb-none">
          Dostępne tylko poza trwającą rozgrywką.
        </p>
      </q-card-section>
      <q-card-section>
        <q-input
          v-model="input"
          label="Nowy pseudonim"
          outlined
          dense
          maxlength="24"
          counter
          autofocus
          :rules="[(v) => (v && v.trim().length >= 2) || 'Min. 2 znaki']"
          @keyup.enter="save"
        />
      </q-card-section>
      <q-card-actions align="right">
        <q-btn flat label="Anuluj" :disable="loading" @click="$emit('update:modelValue', false)" />
        <q-btn
          color="primary"
          label="Zapisz"
          :loading="loading"
          :disable="input.trim().length < 2"
          @click="save"
        />
      </q-card-actions>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useQuasar } from 'quasar';
import { usePlayerStore } from '../stores/player';
import { useGameStore } from '../stores/game';

const props = defineProps({
  modelValue: Boolean,
});

const emit = defineEmits(['update:modelValue', 'saved']);

const $q = useQuasar();
const player = usePlayerStore();
const game = useGameStore();

const input = ref('');
const loading = ref(false);

watch(
  () => props.modelValue,
  (open) => {
    if (open) input.value = player.nickname;
  }
);

async function save() {
  const name = input.value.trim();
  if (name.length < 2) return;
  loading.value = true;
  const res = await game.renameNickname(name);
  loading.value = false;
  if (res.error) {
    $q.notify({ type: 'negative', message: res.error });
    return;
  }
  emit('update:modelValue', false);
  emit('saved', player.nickname);
  const msg =
    res.nickname && input.value.trim() !== res.nickname
      ? `Pseudonim w pokoju: ${player.nickname}`
      : `Pseudonim: ${player.nickname}`;
  $q.notify({ type: 'positive', message: msg, timeout: 2500 });
}
</script>
