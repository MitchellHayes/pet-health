import { read, write } from './storage'

export type Theme = 'auto' | 'light' | 'dark'

function known(value: string | null | undefined): Theme | undefined {
  return value === 'auto' || value === 'light' || value === 'dark' ? value : undefined
}

export const theme = {
  /** The theme in use, or the saved one before any is. `auto` follows the phone. */
  get(): Theme {
    return known(document.documentElement.dataset.theme) ?? known(read('theme')) ?? 'auto'
  },
  /** Applies the theme and remembers it. A script in index.html applies it on the next start. */
  set(choice: Theme): void {
    document.documentElement.dataset.theme = choice
    write('theme', choice)
  },
}
