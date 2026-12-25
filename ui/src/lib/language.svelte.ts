// English or Persian. The choice of the user is remembered; before there is
// one, the window follows the system.

import { leaveField } from './files.svelte';
import { still } from './motion.svelte';
import { texts, useTexts, type LanguageCode } from './texts';

const KEY = 'language';

class Language {
  /** The window is shown anew when this changes: see `App.svelte`. */
  code = $state<LanguageCode>('en');

  constructor() {
    const chosen = localStorage.getItem(KEY) ?? navigator.language;
    this.#show(chosen.startsWith('fa') ? 'fa' : 'en');
  }

  toggle() {
    leaveField();
    this.#show(this.code === 'fa' ? 'en' : 'fa');
    localStorage.setItem(KEY, this.code);
    if (!still()) document.body.animate({ opacity: [0, 1] }, { duration: 300, easing: 'ease-out' });
  }

  #show(code: LanguageCode) {
    useTexts(code);
    document.documentElement.lang = code;
    document.documentElement.dir = texts.direction;
    this.code = code;
  }
}

export const language = new Language();
