// Builds the window and the app once before the app tests, so they never test
// an old build.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));

export default function build() {
  // Vitest sets NODE_ENV=test, which makes vite build the slow development
  // version of the window. The tests must build what the user gets.
  const options = { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } } as const;
  // Builds the window too, and puts its files into the program. A plain
  // `cargo build` would load them from the development server instead.
  execFileSync('cargo', ['tauri', 'build', '--no-bundle'], options);
  // The `wlabels` command, to compare what the app prints with what it prints.
  execFileSync('cargo', ['build', '--release'], options);
}
