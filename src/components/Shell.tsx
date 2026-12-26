"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { AccountMenu } from "./AccountMenu";
import { AuthGate, type SessionUser } from "./AuthGate";
import { isInternal, UserContext } from "./user";

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null>(null);
  const onUser = useCallback((next: SessionUser | null) => setUser(next), []);

  const links = [
    { href: "/", label: "Practice" },
    { href: "/audit", label: "Review" },
    { href: "/history", label: "Progress" },
    ...(isInternal(user) ? [{ href: "/coach", label: "Team" }] : []),
  ].map((link) => (
    <Link key={link.href} href={link.href} aria-current={pathname === link.href ? "page" : undefined}>
      {link.label}
    </Link>
  ));

  return (
    <UserContext.Provider value={user}>
      {user ? (
        <>
          <header className="topbar">
            <div className="wrap topbar-inner">
              <Link href="/" className="brand">
                <i aria-hidden="true" />
                HTSyndicate
              </Link>
              <nav className="nav" aria-label="Main">{links}</nav>
              <AccountMenu user={user} />
            </div>
          </header>
          <nav className="tabbar" aria-label="Main">{links}</nav>
        </>
      ) : null}
      <AuthGate onUser={onUser}>{children}</AuthGate>
    </UserContext.Provider>
  );
}
