import { mount } from 'svelte';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app mount target');

// Keep the complete pre-rendered archive visible while Svelte builds the live
// shell. Remove only that static copy after the live shell has been mounted;
// never clear #app first, which caused every control/year/category to disappear.
const bootView = target.querySelector('.boot-first-paint');
mount(App, { target });
bootView?.remove();
performance.mark('cinema-app-mounted');
