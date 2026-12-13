"use client";

import { createContext, useContext } from "react";
import type { SourceRequest } from "@/features/courses/types";

type SourcePaneContextValue = {
  /** The Course whose Materials the pane shows. */
  courseId: string;
  openSource: (request: SourceRequest) => void;
};

/** The source pane, for a page on its layout to open. */
export const SourcePaneContext = createContext<SourcePaneContextValue | null>(
  null,
);

export function useSourcePane() {
  return useContext(SourcePaneContext);
}
