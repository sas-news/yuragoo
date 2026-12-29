// A page opened before a deploy still names the old lazy chunks, which are
// gone from the server: without this the route stays blank. One reload
// fetches the new build; a second failure in a row is a real error.
const KEY = "yuragoo:stale-reload";
const QUIET_MS = 30_000;

export const reloadOnStaleBuild = (): void => {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      if (Date.now() - Number(sessionStorage.getItem(KEY) ?? 0) < QUIET_MS) return;
      sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return; // no storage, no loop guard — let the error surface
    }
    event.preventDefault();
    window.location.reload();
  });
};
