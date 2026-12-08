import { mount } from 'svelte';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app mount target');

// Keep the complete pre-rendered archive visible while Svelte builds the live
// shell beside it. Hide the static copy only after the interactive shell exists;
// never clear #app first, which caused every control/year/category to disappear.
mount(App, { target });
target.classList.add('cinema-app-ready');
performance.mark('cinema-app-mounted');
