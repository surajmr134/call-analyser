"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export type SessionUser = {
  role: "admin" | "coach" | "team" | "client";
  name: string;
  email: string;
  username?: string;
  title?: string;
  trackerConnected: boolean;
};

function isInternalRole(role: string | undefined): boolean {
  return role === "admin" || role === "coach" || role === "team";
}

export function AuthGate({
  children,
  onUser,
}: {
  children: React.ReactNode;
  onUser: (user: SessionUser | null) => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(pathname === "/login");
  const [signedIn, setSignedIn] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function check(attempt = 0) {
      try {
        const response = await fetch("/api/auth/me");
        const data = (await response.json().catch(() => ({}))) as SessionUser & {
          signedIn?: boolean;
          error?: string;
          revoked?: boolean;
          transient?: boolean;
        };
        if (cancelled) return;
        if (response.status >= 500 || data.transient) {
          if (attempt < 2) {
            window.setTimeout(() => void check(attempt + 1), 700);
            return;
          }
          setReady(true);
          return;
        }
        if (response.ok && data.signedIn) {
          onUser(data);
          setSignedIn(true);
          setMessage("");
          if (pathname === "/login") router.replace(isInternalRole(data.role) ? "/coach" : "/");
          setReady(true);
          return;
        }
        onUser(null);
        setSignedIn(false);
        if (data.revoked) {
          setMessage(data.error || "Your HTSyndicate client access is currently inactive — please reach out to your coach or team.");
        }
        if (pathname !== "/login") router.replace("/login");
        setReady(true);
      } catch {
        if (cancelled) return;
        if (attempt < 2) {
          window.setTimeout(() => void check(attempt + 1), 700);
          return;
        }
        setReady(true);
      }
    }
    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [onUser, pathname, router]);

  if (!ready) return <main className="wrap waiting"><p className="soft">Opening your room…</p></main>;
  if (!signedIn && pathname !== "/login") {
    return <main className="wrap waiting"><p className="soft">Opening your room…</p></main>;
  }
  if (message && pathname === "/login") {
    return (
      <>
        <p className="wrap error" style={{ paddingTop: 24, textAlign: "center" }}>{message}</p>
        {children}
      </>
    );
  }
  return <>{children}</>;
}
