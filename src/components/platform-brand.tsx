"use client";

import { createContext, useContext, type ReactNode } from "react";

const PlatformBrandContext = createContext<string | null>(null);

export function PlatformBrandProvider({ version, children }: { version: string | null; children: ReactNode }) {
  return <PlatformBrandContext.Provider value={version}>{children}</PlatformBrandContext.Provider>;
}

export const usePlatformLogoVersion = () => useContext(PlatformBrandContext);
