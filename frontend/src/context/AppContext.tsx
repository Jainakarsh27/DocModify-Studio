"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { authMe, checkHealth, setAuthToken } from "@/lib/api";
import type { UserProfile } from "@/types/doc";

interface AppContextValue {
  user: UserProfile | null;
  authLoaded: boolean;
  setUser: (u: UserProfile | null, token?: string) => void;
  logout: () => void;
  theme: "light" | "dark";
  toggleTheme: () => void;
  backendOnline: boolean | null;
}

const AppContext = createContext<AppContextValue>({
  user: null,
  authLoaded: false,
  setUser: () => {},
  logout: () => {},
  theme: "light",
  toggleTheme: () => {},
  backendOnline: null,
});

const LS_THEME = "docmodify_theme";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<UserProfile | null>(null);
  const [authLoaded, setAuthLoaded] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedTheme = localStorage.getItem(LS_THEME);
      if (savedTheme === "dark" || savedTheme === "light") {
        setTheme(savedTheme);
        document.documentElement.classList.toggle("dark", savedTheme === "dark");
      }
    }

    let alive = true;
    const init = async () => {
      try {
        let ok = await checkHealth(12000);
        // Retry gracefully while cloud backend wakes up from cold start (up to ~60s)
        for (let attempt = 0; !ok && attempt < 4 && alive; attempt++) {
          await new Promise((r) => setTimeout(r, 3000));
          if (!alive) return;
          ok = await checkHealth(15000);
        }
        if (!alive) return;
        setBackendOnline(ok);
        if (ok) {
          try {
            const me = await authMe();
            if (alive) {
              if (me.user) {
                setUserState(me.user);
              } else {
                setAuthToken("");
                setUserState(null);
              }
            }
          } catch {
            // ignore
          }
        }
      } finally {
        if (alive) setAuthLoaded(true);
      }
    };
    init();
    const timer = setInterval(async () => {
      const ok = await checkHealth(12000);
      if (alive) setBackendOnline(ok);
    }, 15000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const setUser = (u: UserProfile | null, token?: string) => {
    if (token !== undefined) setAuthToken(token);
    setUserState(u);
  };

  const logout = () => {
    setAuthToken("");
    setUserState(null);
  };

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === "light" ? "dark" : "light";
      if (typeof window !== "undefined") {
        localStorage.setItem(LS_THEME, next);
        document.documentElement.classList.toggle("dark", next === "dark");
      }
      return next;
    });
  };

  return (
    <AppContext.Provider
      value={{ user, authLoaded, setUser, logout, theme, toggleTheme, backendOnline }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  return useContext(AppContext);
}
