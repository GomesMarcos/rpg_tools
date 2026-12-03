import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './ui/App.vue';
import { router } from './ui/router';
import './style.css';
import { LocalStore, DiagnosticLogger, requestPersistentStorage } from './data';

createApp(App).use(createPinia()).use(router).mount('#app');

void requestPersistentStorage(new DiagnosticLogger(new LocalStore()));
