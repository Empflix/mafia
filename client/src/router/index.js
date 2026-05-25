import { createRouter, createWebHistory } from 'vue-router';
import { usePlayerStore } from '../stores/player';

const routes = [
  {
    path: '/',
    name: 'home',
    component: () => import('../pages/HomePage.vue'),
  },
  {
    path: '/lobby',
    name: 'lobby',
    component: () => import('../pages/LobbyPage.vue'),
    meta: { requiresNickname: true },
  },
  {
    path: '/room/:code',
    name: 'room',
    component: () => import('../pages/RoomPage.vue'),
    meta: { requiresNickname: true },
  },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
});

router.beforeEach((to) => {
  const player = usePlayerStore();
  if (to.meta.requiresNickname && !player.nickname) {
    return { name: 'home' };
  }
});

export default router;
