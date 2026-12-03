<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router';
import { Book, Dice, MapPin, Notes } from './icons';

const destinations = [
  { to: '/ficha', label: 'Ficha', icon: Book },
  { to: '/dados', label: 'Dados', icon: Dice },
  { to: '/mapa', label: 'Mapa', icon: MapPin },
  { to: '/anotacoes', label: 'Anotações', icon: Notes },
];
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <main class="flex-1 pb-16">
      <RouterView />
    </main>
    <nav
      aria-label="Navegação principal"
      class="fixed inset-x-0 bottom-0 flex border-t border-gray-300 bg-white dark:border-gray-700 dark:bg-gray-900"
    >
      <RouterLink
        v-for="item in destinations"
        :key="item.to"
        :to="item.to"
        class="flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-1 py-2 text-xs"
      >
        <component :is="item.icon" aria-hidden="true" />
        <span>{{ item.label }}</span>
      </RouterLink>
    </nav>
  </div>
</template>
