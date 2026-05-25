<template>
  <q-banner v-if="secondsLeft !== null" class="phase-countdown bg-grey-10 text-amber q-mb-md" rounded>
    <template #avatar>
      <q-icon name="timer" size="md" />
    </template>
    <span class="text-body1">{{ label }}</span>
    <strong class="q-ml-xs">{{ secondsLeft }} s</strong>
    <q-linear-progress
      :value="progress"
      color="amber"
      class="q-mt-sm"
      rounded
    />
  </q-banner>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';

const props = defineProps({
  phaseEndsAt: { type: Number, default: null },
  label: { type: String, required: true },
  totalMs: { type: Number, required: true },
});

const now = ref(Date.now());
let tickId = null;

const secondsLeft = computed(() => {
  if (!props.phaseEndsAt) return null;
  const left = Math.ceil((props.phaseEndsAt - now.value) / 1000);
  return Math.max(0, left);
});

const progress = computed(() => {
  if (!props.phaseEndsAt || !props.totalMs) return 0;
  const left = Math.max(0, props.phaseEndsAt - now.value);
  return Math.min(1, Math.max(0, 1 - left / props.totalMs));
});

function startTick() {
  stopTick();
  now.value = Date.now();
  tickId = setInterval(() => {
    now.value = Date.now();
  }, 250);
}

function stopTick() {
  if (tickId) clearInterval(tickId);
  tickId = null;
}

watch(
  () => props.phaseEndsAt,
  (v) => {
    if (v) startTick();
    else stopTick();
  },
  { immediate: true }
);

onUnmounted(stopTick);
</script>
