"use client";

import { createContext, useContext, useState } from "react";
import type { ReactNode } from "react";
import { SettingsDialog } from "@/features/auth/components/settings-dialog";

type Account = {
  email: string | undefined;
  displayName: string | null;
  /** Whether to offer the developer view. */
  developer: boolean;
};

type SettingsContextValue = Account & { openSettings: () => void };

const SettingsContext = createContext<SettingsContextValue | null>(null);

/**
 * The signed-in Student's account and a function that opens the Settings
 * dialog. Only valid under `SettingsProvider`.
 */
export function useSettings() {
  const settings = useContext(SettingsContext);
  if (!settings) throw new Error("useSettings needs a SettingsProvider");
  return settings;
}

/**
 * Holds the Settings dialog above the sidebar. The sidebar swaps its children
 * between the desktop layout and the phone slide-over when the window crosses
 * 768 px, which would reset the dialog if it lived in the account menu.
 */
export function SettingsProvider({
  email,
  displayName,
  developer,
  children,
}: Account & { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const settings = {
    email,
    displayName,
    developer,
    openSettings: () => setOpen(true),
  };

  return (
    <SettingsContext.Provider value={settings}>
      {children}
      <SettingsDialog
        open={open}
        onOpenChange={setOpen}
        displayName={displayName}
        email={email}
      />
    </SettingsContext.Provider>
  );
}
