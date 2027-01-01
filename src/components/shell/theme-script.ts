// Runs before the page paints, so a light page never flashes dark.
export const THEME_KEY = "artist-os-theme"; // the same name Artist OS uses
export const THEME_SCRIPT = `try{if(localStorage.getItem("${THEME_KEY}")==="light")document.documentElement.dataset.theme="light"}catch{}`;
