import { act, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test } from "vitest";
import type { ActionResult } from "@/lib/validation/action";
import { ConfirmDeleteDialog } from "./confirm-delete-dialog";

test("stays open while the deletion runs, so its failure is shown", async () => {
  let settle: (result: ActionResult<unknown>) => void = () => {};
  function Row() {
    const [open, setOpen] = useState(true);
    return (
      <ConfirmDeleteDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete course?"
        description="It will be deleted for good."
        onConfirm={() => new Promise((resolve) => (settle = resolve))}
      />
    );
  }
  render(<Row />);

  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
  await act(async () => settle({ ok: false, message: "Could not delete." }));

  expect(screen.getByRole("alert")).toHaveTextContent("Could not delete.");
});
