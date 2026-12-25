import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
// These put the theme and the language on the page before it is shown.
import '$lib/language.svelte';
import '$lib/theme.svelte';

mount(App, { target: document.getElementById('app')! });
