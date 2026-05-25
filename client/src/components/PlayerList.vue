<template>
  <div class="card-glass q-pa-md">
    <div class="text-subtitle2 q-mb-md text-grey-5">
      Gracze ({{ aliveCount }}/{{ players.length }})
    </div>
    <q-list dense>
      <q-item v-for="p in players" :key="p.id" class="player-chip" :class="{ dead: !p.alive }">
        <q-item-section avatar>
          <q-icon
            :name="botOrPersonIcon(p)"
            :color="p.alive ? (p.isBot ? 'amber-4' : 'amber') : 'grey'"
          />
        </q-item-section>
        <q-item-section>
          <q-item-label>
            {{ p.nickname }}
            <q-badge v-if="p.isBot" color="amber" outline class="q-ml-xs">bot</q-badge>
            <q-badge v-if="p.id === hostId" color="amber" outline class="q-ml-xs">host</q-badge>
            <q-badge v-if="!p.connected" color="grey" class="q-ml-xs">offline</q-badge>
            <q-badge
              v-if="voteTally?.[p.id]"
              color="negative"
              class="q-ml-xs"
              :title="`${voteTally[p.id]} ${voteTally[p.id] === 1 ? 'głos' : 'głosy/-ów'}`"
            >
              🗳 {{ voteTally[p.id] }}
            </q-badge>
          </q-item-label>
          <q-item-label v-if="showRole && p.role" caption class="text-amber">
            {{ roleLabel(p.role) }}
          </q-item-label>
        </q-item-section>
        <q-item-section v-if="selectable && p.alive" side>
          <q-radio
            :model-value="selectedId"
            :val="p.id"
            color="amber"
            @update:model-value="$emit('select', p.id)"
          />
        </q-item-section>
        <q-item-section v-else-if="readyIds?.includes(p.id)" side>
          <q-icon name="check_circle" color="positive" />
        </q-item-section>
      </q-item>
    </q-list>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  players: { type: Array, default: () => [] },
  hostId: String,
  readyIds: Array,
  selectable: Boolean,
  selectedId: String,
  showRole: Boolean,
  voteTally: { type: Object, default: () => ({}) },
});

defineEmits(['select']);

const aliveCount = computed(() => props.players.filter((p) => p.alive).length);

function roleLabel(role) {
  const map = {
    mafia: 'Mafia',
    detective: 'Detektyw',
    medic: 'Medyk',
    harakiri: 'Harakiri',
    civilian: 'Obywatel',
  };
  return map[role] || role;
}

function botOrPersonIcon(p) {
  if (!p.alive) return 'person_off';
  if (p.isBot) return 'smart_toy';
  return 'person';
}
</script>
