"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { AuthGate, type SessionUser } from "./AuthGate";
import { SettingsDrawer } from "./SettingsDrawer";

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const onUser = useCallback((next: SessionUser | null) => setUser(next), []);

  const links = [
    { href: "/", label: "Syndicate" },
    { href: "/audit", label: "Audit Call" },
    { href: "/spar", label: "Sparring Room" },
    { href: "/history", label: user?.role === "client" ? "Progress" : "My Progress" },
    ...(user && user.role !== "client" ? [{ href: "/coach", label: "Coach Dashboard" }] : []),
  ];

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <Link href={user ? "/" : "/login"} className="brand">
            <strong>HTSYNDICATE</strong>
            <span>Suraj More · God of Sales</span>
          </Link>
          <nav className="nav">
            {user
              ? links.map((link) => (
                  <Link key={link.href} href={link.href} className={pathname === link.href ? "active" : ""}>
                    {link.label}
                  </Link>
                ))
              : null}
            {user ? (
              <button className="ghost" type="button" onClick={() => setOpen(true)}>
                Engine
              </button>
            ) : null}
            {user ? (
              <button className="ghost" type="button" onClick={() => void logout()}>
                Sign out
              </button>
            ) : null}
          </nav>
        </div>
      </header>
      <AuthGate onUser={onUser}>{children}</AuthGate>
      <footer className="shell footer-note">
        C3 Certainty Selling · Control the Frame · Control the Questions · Control the Close
      </footer>
      {open ? <SettingsDrawer onClose={() => setOpen(false)} /> : null}
    </>
  );
}
