"use client";
// Cloudflare Turnstile inside the calculator's contact step (AD-031 follow-up). The widget is rendered in place,
// in the form, as soon as the step opens, so a check Cloudflare asks for shows next to the fields the visitor is
// filling in, not as a panel at the bottom of the screen after Send. "interaction-only": most visitors never see it.
// Without a site key (the demo) nothing loads and the token is the one Cloudflare's test keys produce.
// Browser only, no secrets.
import type { Language } from "@agency/core/contracts";
import { useEffect, useRef, type RefObject } from "react";
import { TURNSTILE_DUMMY_TOKEN, TURNSTILE_SCRIPT, turnstileSiteKey } from "@/lib/intake/turnstile-client";

export interface TurnstileHandle {
  /** The current token, waiting for one if the check is still running; null if it failed or timed out. */
  token(): Promise<string | null>;
  /** Tokens are single use: call after each send so a retry gets a fresh one. */
  reset(): void;
}

interface Api {
  render(el: HTMLElement, opts: Record<string, unknown>): string;
  reset(id: string): void;
  remove(id: string): void;
}
type TurnstileWindow = Window & { turnstile?: Api };

const LOAD_TIMEOUT_MS = 15_000;
const TOKEN_TIMEOUT_MS = 60_000;

let loading: Promise<Api> | null = null;

function loadApi(): Promise<Api> {
  const w = window as TurnstileWindow;
  if (w.turnstile) return Promise.resolve(w.turnstile);
  loading ??= new Promise<Api>((ok, fail) => {
    const s = document.createElement("script");
    s.src = TURNSTILE_SCRIPT;
    s.async = true;
    const timer = setTimeout(() => fail(new Error("turnstile timeout")), LOAD_TIMEOUT_MS);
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

export function Turnstile({ language, handleRef }: { language: Language; handleRef: RefObject<TurnstileHandle | null> }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const siteKey = turnstileSiteKey();
    if (!siteKey) {
      handleRef.current = { token: async () => TURNSTILE_DUMMY_TOKEN, reset: () => {} };
      return () => { handleRef.current = null; };
    }
    let api: Api | null = null;
    let id: string | null = null;
    let current: string | null = null;
    let failed = false;
    let gone = false;
    const waiters = new Set<(t: string | null) => void>();
    const settle = (t: string | null) => {
      for (const w of waiters) w(t);
      waiters.clear();
    };

    const start = () => {
      failed = false;
      if (api && id) {
        try { api.reset(id); } catch { failed = true; settle(null); }
        return;
      }
      loadApi().then((a) => {
        if (gone || !box.current) return;
        api = a;
        try {
          id = a.render(box.current, {
            sitekey: siteKey,
            appearance: "interaction-only",
            language,
            callback: (t: string) => {
              current = typeof t === "string" && t ? t : null;
              if (current) settle(current);
            },
            "expired-callback": () => { current = null; },
            "error-callback": () => { failed = true; settle(null); },
            "timeout-callback": () => { failed = true; settle(null); },
          });
        } catch {
          failed = true;
          settle(null);
        }
      }, () => {
        failed = true;
        settle(null);
      });
    };
    start();

    handleRef.current = {
      token: () => {
        if (current) return Promise.resolve(current);
        if (failed) start();
        return new Promise((ok) => {
          const timer = setTimeout(() => { waiters.delete(done); ok(null); }, TOKEN_TIMEOUT_MS);
          const done = (t: string | null) => { clearTimeout(timer); ok(t); };
          waiters.add(done);
        });
      },
      reset: () => {
        current = null;
        start();
      },
    };

    return () => {
      gone = true;
      settle(null);
      if (api && id) {
        try { api.remove(id); } catch { /* already gone */ }
      }
      handleRef.current = null;
    };
  }, [language, handleRef]);

  return <div ref={box} data-turnstile="" className="sm:col-span-2 empty:hidden" />;
}
