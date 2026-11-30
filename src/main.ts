import { mount } from 'svelte';
import App from './App.svelte';

const target = document.getElementById('app');
if (!target) throw new Error('Missing #app mount target');

// The Svelte app owns the full shell; remove the static pre-mount placeholder
// so it cannot remain above the hydrated archive or contribute layout shift.
target.replaceChildren();
mount(App, { target });
performance.mark('cinema-app-mounted');
