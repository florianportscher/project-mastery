"use client";

import { EyeIcon, EyeOffIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useUncovered } from "@/hooks/use-uncovered";

/** Takes every cover away (`Covered`) in this browser, until it is pressed again. */
export function UncoverSwitch() {
  const [uncovered, setUncovered] = useUncovered();
  return (
    <Button variant="outline" onClick={() => setUncovered(!uncovered)}>
      {uncovered ? (
        <EyeOffIcon data-icon="inline-start" />
      ) : (
        <EyeIcon data-icon="inline-start" />
      )}
      {uncovered ? "Cover solutions again" : "Uncover everything"}
    </Button>
  );
}
