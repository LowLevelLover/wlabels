import tailwindcss from '@tailwindcss/vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [svelte({ configFile: false }), tailwindcss()],
  resolve: {
    alias: { $lib: '/src/lib' },
  },
  // Keep the messages of cargo on the screen, and fail if the port that the app
  // loads is taken.
  clearScreen: false,
  server: { port: 5173, strictPort: true },
});
