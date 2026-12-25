// Light or dark. The choice of the user is remembered; before there is one,
// the window follows the system.

const KEY = 'theme';

class Theme {
  dark = $state(false);

  constructor() {
    const chosen = localStorage.getItem(KEY);
    this.#show(chosen ? chosen === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
  }

  toggle() {
    this.#show(!this.dark);
    localStorage.setItem(KEY, this.dark ? 'dark' : 'light');
  }

  #show(dark: boolean) {
    this.dark = dark;
    document.documentElement.classList.toggle('dark', dark);
  }
}

export const theme = new Theme();
