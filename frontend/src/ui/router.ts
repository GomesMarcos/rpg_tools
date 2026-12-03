import { createRouter, createWebHistory } from 'vue-router';
import PlaceholderScreen from './screens/PlaceholderScreen.vue';

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', redirect: '/ficha' },
    { path: '/ficha', name: 'sheet', component: PlaceholderScreen, props: { title: 'Ficha' } },
    { path: '/dados', name: 'dice', component: PlaceholderScreen, props: { title: 'Dados d6 / Oráculo' } },
    { path: '/mapa', name: 'map', component: PlaceholderScreen, props: { title: 'Mapa / Grid' } },
    { path: '/anotacoes', name: 'notes', component: PlaceholderScreen, props: { title: 'Anotações da Sessão' } },
  ],
});
