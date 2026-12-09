// Loads YouTube's IFrame Player API once per page, so the video block can read
// real watching time (SPEC section 4). If it can't load (blocked, offline),
// the promise rejects and the player falls back to the first-tap timer.

export type YTPlayer = {
  getPlayerState?: () => number; // 1 = playing
  getCurrentTime?: () => number;
};

type YTNamespace = {
  Player: new (el: HTMLIFrameElement, opts: object) => YTPlayer;
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let loading: Promise<YTNamespace> | null = null;

export function loadYouTubeApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (loading) return loading;
  loading = new Promise<YTNamespace>((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady;
    const timer = setTimeout(() => {
      loading = null;
      reject(new Error("YouTube player API didn't load"));
    }, 10_000);
    window.onYouTubeIframeAPIReady = () => {
      previous?.();
      clearTimeout(timer);
      if (window.YT) resolve(window.YT);
    };
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.async = true;
    s.onerror = () => {
      clearTimeout(timer);
      loading = null;
      reject(new Error("YouTube player API didn't load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export const YT_PLAYING = 1;
