// Puts words on the clipboard. Some browsers inside other apps refuse the
// modern way, so it falls back to the old one: select, then copy. Says whether
// it worked, so nobody pastes the wrong thing.
export async function copyText(words: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(words);
    return true;
  } catch {
    const before = document.activeElement as HTMLElement | null;
    const box = document.createElement("textarea");
    box.value = words;
    box.readOnly = true;
    box.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px"; // 16px: phones zoom in on less
    // Beside the button, because an open window takes focus back from anything outside it.
    (before?.parentElement ?? document.body).append(box);
    box.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    box.remove();
    before?.focus({ preventScroll: true });
    return ok;
  }
}
