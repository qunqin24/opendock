/** Where the reader's own choice of light or dark is kept (components/theme.tsx). */
export const THEME_KEY = 'od-theme';

/** Runs before the first paint, so a reader who picked a theme never sees the other one flash by. */
export const THEME_SCRIPT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}`;
