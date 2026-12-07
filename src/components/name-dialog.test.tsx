import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import type { ActionResult } from "@/lib/validation/action";
import { NameDialog } from "./name-dialog";

test("stays open while it saves, so a failure is shown under the field", async () => {
  let settle: (result: ActionResult<unknown>) => void = () => {};
  function Row() {
    const [open, setOpen] = useState(true);
    return (
      <NameDialog
        open={open}
        onOpenChange={setOpen}
        title="Rename course"
        submitLabel="Save"
        initialValue="Algebra"
        maxLength={100}
        onSave={() => new Promise((resolve) => (settle = resolve))}
      />
    );
  }
  render(<Row />);

  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  await act(async () => settle({ ok: false, message: "Could not rename." }));

  expect(screen.getByRole("dialog")).toHaveTextContent("Could not rename.");
});
