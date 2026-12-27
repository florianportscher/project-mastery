import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ChunkList } from "@/features/ingestion/components/chunk-list";
import type { MaterialChunks } from "@/features/ingestion/types";

const material: MaterialChunks = {
  courseId: "course",
  name: "Lecture 1",
  parseStatus: "parsed",
  chunks: [
    {
      id: "c1",
      pageFrom: 1,
      pageTo: 2,
      label: "exercise",
      markdown: "Solve $x^2 = 4$.",
    },
  ],
};

test("shows each chunk with its label and pages", () => {
  render(<ChunkList material={material} backHref="/materials" />);

  const chunk = screen.getByRole("article");
  expect(chunk.textContent).toContain("Solve");
  expect(chunk.textContent).toMatch(/exercise/i);
  expect(chunk.textContent).toMatch(/1.*2/);
});
