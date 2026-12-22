import { createApp } from 'vue';
import { Notify, Quasar } from 'quasar';
import 'quasar/dist/quasar.css';
import '@quasar/extras/material-symbols-outlined/material-symbols-outlined.css';
import iconSet from 'quasar/icon-set/material-symbols-outlined';
import EditorPrototype from './EditorPrototype.vue';
import './prototype.css';

performance.mark('editor-prototype-start');
createApp(EditorPrototype)
	.use(Quasar, { iconSet, plugins: { Notify } })
	.mount('#app');
