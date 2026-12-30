"use client";

import { useEffect, useState } from "react";
import { openMaterial } from "@/features/courses/server/actions";

type Opened =
  | { status: "loading" }
  | { status: "open"; url: string; mediaType: string }
  | { status: "failed"; message: string };

/** The short-lived link to a Material's file, signed on mounting. */
export function useOpenedMaterial(
  materialId: string,
  { asPicture = false } = {},
): Opened {
  const [opened, setOpened] = useState<Opened>({ status: "loading" });

  useEffect(() => {
    let current = true;
    void openMaterial({ materialId, asPicture }).then(
      (result) => {
        if (!current) return;
        setOpened(
          result.ok
            ? { status: "open", ...result.data }
            : { status: "failed", message: result.message },
        );
      },
      () =>
        current &&
        setOpened({
          status: "failed",
          message: "The material could not be opened. Please try again.",
        }),
    );
    return () => {
      current = false;
    };
  }, [materialId, asPicture]);

  return opened;
}
