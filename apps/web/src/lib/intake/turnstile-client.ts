// Cloudflare Turnstile in the browser (AD-031): one fresh token per quote request, asked for when the visitor sends
// the contact step. The widget is "interaction-only": most visitors never see it; when Cloudflare wants a check it
// shows in a small panel at the bottom of the screen until it is done.
// Site key: NEXT_PUBLIC_TURNSTILE_SITE_KEY. Without one (the demo) no script is loaded and the token is the one
// Cloudflare's test site keys produce, which only a demo server accepts.
// Browser only, no secrets. Nothing here reaches the database package.

export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_DUMMY_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
export const TURNSTILE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

interface TurnstileApi {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  remove(id: string): void;
}
type TurnstileWindow = Window & { turnstile?: TurnstileApi };

let loading: Promise<TurnstileApi> | null = null;

function loadScript(timeoutMs: number): Promise<TurnstileApi> {
  const w = window as TurnstileWindow;
  if (w.turnstile) return Promise.resolve(w.turnstile);
  loading ??= new Promise<TurnstileApi>((ok, fail) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SCRIPT;
    s.async = true;
    const timer = setTimeout(() => fail(new Error("turnstile timeout")), timeoutMs);
    s.onload = () => {
      clearTimeout(timer);
      if (w.turnstile) ok(w.turnstile);
      else fail(new Error("turnstile missing"));
    };
    s.onerror = () => {
      clearTimeout(timer);
      fail(new Error("turnstile load failed"));
    };
    document.head.appendChild(s);
  }).catch((e) => {
    loading = null;
    throw e;
  });
  return loading;
}

/** The site key built into the page, or null (demo). */
export const turnstileSiteKey = (): string | null => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;

/** A fresh Turnstile token, or null when the check failed, timed out or could not load. */
export async function getTurnstileToken(opts: { language?: "en" | "es"; timeoutMs?: number } = {}): Promise<string | null> {
  const siteKey = turnstileSiteKey();
  if (!siteKey) return TURNSTILE_DUMMY_TOKEN;
  if (typeof window === "undefined") return null;
  const timeoutMs = opts.timeoutMs ?? 60_000;
  let api: TurnstileApi;
  try {
    api = await loadScript(15_000);
  } catch {
    return null;
  }
  const box = document.createElement("div");
  box.setAttribute("data-turnstile", "");
  box.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483000;max-width:calc(100vw - 32px)";
  document.body.appendChild(box);
  let id: string | null = null;
  try {
    return await new Promise<string | null>((ok) => {
      const timer = setTimeout(() => ok(null), timeoutMs);
      const done = (v: string | null) => {
        clearTimeout(timer);
        ok(v);
      };
      try {
        id = api.render(box, {
          sitekey: siteKey,
          appearance: "interaction-only",
          language: opts.language ?? "auto",
          callback: (token: string) => done(typeof token === "string" && token ? token : null),
          "error-callback": () => done(null),
          "expired-callback": () => done(null),
          "timeout-callback": () => done(null),
        });
      } catch {
        done(null);
      }
    });
  } finally {
    if (id) {
      try { api.remove(id); } catch { /* already gone */ }
    }
    box.remove();
  }
}
