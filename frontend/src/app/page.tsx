"use client";
import { useCallback, useEffect, useState } from "react";
import VersionBar, { type UiVersion } from "@/components/VersionBar";
import Pr2App from "@/components/pr2/App";
import RevisiApp from "@/components/revisi/App";

const VERSION_KEY = "rt-ui-version";

export default function Page() {
  const [version, setVersion] = useState<UiVersion | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const savedTheme = localStorage.getItem("rt-theme");
    const nextTheme = savedTheme === "dark" ? "dark" : "light";
    document.documentElement.dataset.theme = nextTheme;
    setTheme(nextTheme);

    const param = new URLSearchParams(window.location.search).get("v");
    const nextVersion: UiVersion =
      param === "pr2" || param === "revisi"
        ? param
        : localStorage.getItem(VERSION_KEY) === "pr2"
          ? "pr2"
          : "revisi";
    document.documentElement.dataset.ui = nextVersion;
    setVersion(nextVersion);
  }, []);

  const changeVersion = useCallback((next: UiVersion) => {
    document.documentElement.dataset.ui = next;
    try { localStorage.setItem(VERSION_KEY, next); } catch { /* abaikan */ }
    const url = new URL(window.location.href);
    url.searchParams.set("v", next);
    window.history.replaceState({}, "", url.toString());
    setVersion(next);
    window.scrollTo(0, 0);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(prev => {
      const next = prev === "dark" ? "light" : "dark";
      document.documentElement.dataset.theme = next;
      try { localStorage.setItem("rt-theme", next); } catch { /* abaikan */ }
      return next;
    });
  }, []);

  if (!version) return null;

  return (
    <>
      <VersionBar version={version} onChange={changeVersion} />
      {version === "pr2" ? (
        <Pr2App key="pr2" theme={theme} onToggleTheme={toggleTheme} />
      ) : (
        <RevisiApp key="revisi" theme={theme} onToggleTheme={toggleTheme} />
      )}
    </>
  );
}
