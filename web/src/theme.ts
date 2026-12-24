const KEY = 'theme'

/** Day, night, or empty to follow the device. Remembered on this device when storage allows it. */
export function setTheme(theme:string) {
  document.documentElement.dataset.theme = theme
  try {localStorage.setItem(KEY, theme)} catch { /* private window */ }
}

export function loadTheme() {
  try {document.documentElement.dataset.theme = localStorage.getItem(KEY) ?? ''} catch { /* private window */ }
}
