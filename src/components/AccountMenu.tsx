"use client";

import { useEffect, useRef, useState } from "react";
import type { SessionUser } from "./AuthGate";
import { isInternal } from "./user";

const PROVIDERS: Record<string, string> = { xai: "xAI", openai: "OpenAI", anthropic: "Claude" };

export function AccountMenu({ user }: { user: SessionUser }) {
  const [open, setOpen] = useState(false);
  const [engine, setEngine] = useState<{ mode: string; provider: string | null } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const internal = isInternal(user);

  useEffect(() => {
    if (!open) return;
    if (internal) {
      fetch("/api/engine")
        .then((response) => (response.ok ? response.json() : null))
        .then((data) => setEngine(data?.engine ?? null))
        .catch(() => undefined);
    }
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open, internal]);

  async function signOut() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <div className="account" ref={ref}>
      <button type="button" aria-label="Your account" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {user.name.charAt(0).toUpperCase()}
      </button>
      {open ? (
        <div className="menu">
          <div>
            <h3>{user.name}</h3>
            <p className="faint">{user.title || user.email || user.username}</p>
          </div>
          {internal && engine ? (
            <p className="faint">
              {engine.mode === "llm"
                ? `Prospects think live with ${PROVIDERS[engine.provider ?? ""] ?? engine.provider}.`
                : "Prospects are using built-in answers. Add an AI key on the server and they will think for themselves."}
            </p>
          ) : null}
          <button className="btn small" type="button" onClick={() => void signOut()}>
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
