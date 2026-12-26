"use client";

import { createContext, useContext } from "react";
import type { SessionUser } from "./AuthGate";

export const UserContext = createContext<SessionUser | null>(null);

export function useUser(): SessionUser | null {
  return useContext(UserContext);
}

export function isInternal(user: { role: string } | null | undefined): boolean {
  return user?.role === "admin" || user?.role === "coach" || user?.role === "team";
}
