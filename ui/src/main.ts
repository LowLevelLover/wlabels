import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
// Puts the light or dark theme on the page before it is shown.
import '$lib/theme.svelte';

mount(App, { target: document.getElementById('app')! });
