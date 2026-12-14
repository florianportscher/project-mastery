import { fireEvent, render, screen, within } from "@testing-library/react";
import type { ComponentProps } from "react";
import { describe, expect, test, vi } from "vitest";

vi.mock("@/features/brief/server/actions", () => ({ setExam: vi.fn() }));
const { BriefPanel } = await import("./brief-panel");

type Props = ComponentProps<typeof BriefPanel>;

const brief: Props["brief"] = {
  fields: {
    examDate: null,
    goal: null,
    openBook: null,
    formulaSheet: null,
    calculator: null,
    similarity: null,
    goalShare: null,
    scopeConfirmed: false,
  },
  notes: null,
  notesUpdatedAt: null,
  excludedMaterials: [],
  courseId: "c",
  foundExams: [],
  examScopes: [],
  reservedExams: null,
};

const renderPanel = (overrides: { brief?: Partial<Props["brief"]> } = {}) =>
  render(<BriefPanel brief={{ ...brief, ...overrides.brief }} />);

test("shows the reserved exams as a row of the exam facts, marks the taken ones, or None once answered", () => {
  const { unmount } = renderPanel({
    brief: {
      reservedExams: [
        { name: "WS 23/24", taken: true },
        { name: "SS 24", taken: false },
      ],
    },
  });
  expect(
    screen.getByText("Reserved exams").nextElementSibling,
  ).toHaveTextContent("WS 23/24 (taken), SS 24");
  unmount();
  renderPanel({ brief: { reservedExams: "none" } });
  const label = screen.getByText("Reserved exams");
  expect(label.tagName).toBe("DT");
  expect(label.nextElementSibling).toHaveTextContent("None");
});

describe("BriefPanel", () => {
  test("shows Not set for unanswered facts and hides empty sections", () => {
    renderPanel();

    const exam = screen.getByRole("region", { name: "Exam" });
    expect(within(exam).getAllByText("Not set")).toHaveLength(3);
    for (const name of [
      "Excluded materials",
      "Old exams",
      "Exam scope",
      "Notes",
      "Progress",
    ]) {
      expect(screen.queryByRole("region", { name })).toBeNull();
    }
    expect(screen.queryByText("None")).toBeNull();
    expect(screen.queryByText("Scope confirmed")).toBeNull();
  });

  test("shows the values that are set, with the aids in one row", () => {
    renderPanel({
      brief: {
        fields: {
          examDate: "2026-12-03",
          goal: "good_grade",
          openBook: false,
          formulaSheet: true,
          calculator: true,
          similarity: "same",
          goalShare: 40,
          scopeConfirmed: true,
        },
      },
    });

    const exam = screen.getByRole("region", { name: "Exam" });
    const value = (label: string) =>
      within(exam).getByText(label).nextElementSibling?.textContent;
    expect(value("Date")).toBe("Dec 3, 2026");
    expect(value("Goal")).toBe("A good grade, about 40% of the exam");
    expect(value("Aids")).toBe("Formula sheet, Calculator");
    expect(within(exam).queryByText("Open book")).toBeNull();
    expect(within(exam).queryByText("Not set")).toBeNull();
  });

  test("says none allowed once all aids are answered no", () => {
    renderPanel({
      brief: {
        fields: {
          ...brief.fields,
          openBook: false,
          formulaSheet: false,
          calculator: false,
        },
      },
    });
    const exam = screen.getByRole("region", { name: "Exam" });
    expect(within(exam).getByText("Aids").nextElementSibling).toHaveTextContent(
      "none allowed",
    );
  });

  test("links an excluded Material and shows notes with their Updated time", () => {
    renderPanel({
      brief: {
        notes: "Skip chapter 4.",
        notesUpdatedAt: "2026-10-05T12:00:00Z",
        excludedMaterials: [
          { id: "m1", name: "Old exam 2024", href: "/courses/c/materials/m1" },
        ],
      },
    });

    expect(
      within(
        screen.getByRole("region", { name: "Excluded materials" }),
      ).getByRole("link", { name: "Old exam 2024" }),
    ).toHaveAttribute("href", "/courses/c/materials/m1");
    const notes = screen.getByRole("region", { name: "Notes" });
    expect(within(notes).getByText("Skip chapter 4.")).toBeVisible();
    expect(within(notes).getByText(/^Updated/)).toBeVisible();
    expect(notes.querySelector("time")).toHaveAttribute(
      "datetime",
      "2026-10-05T12:00:00Z",
    );
  });

  test("names the old exams and shows each exam scope with the Student's words", () => {
    renderPanel({
      brief: {
        foundExams: [
          {
            id: "x2",
            name: "Klausur 2024",
            old: true,
            reserved: false,
            taken: false,
          },
        ],
        examScopes: [
          {
            name: "Eigenvalues",
            scope: "excluded",
            words: "Chapter 7 is not examined",
          },
        ],
      },
    });

    expect(
      within(screen.getByRole("region", { name: "Old exams" })).getByText(
        "Klausur 2024",
      ),
    ).toBeTruthy();
    expect(
      screen.getByRole("region", { name: "Exam scope" }),
    ).toHaveTextContent("Excluded: Eigenvalues · “Chapter 7 is not examined”");
  });
});

test("the exam switches call the action, and Keep waits for Old exam", async () => {
  const { setExam } = await import("@/features/brief/server/actions");
  vi.mocked(setExam).mockResolvedValue({ ok: true, data: undefined });
  renderPanel({
    brief: {
      foundExams: [
        { id: "x1", name: "WS 23", old: false, reserved: false, taken: false },
        { id: "x2", name: "SS 24", old: true, reserved: false, taken: false },
      ],
    },
  });
  const [keepFirst, keepSecond] = screen.getAllByRole("switch", {
    name: "Keep for the Mock exam",
  });
  expect(keepFirst).toBeDisabled();
  fireEvent.click(keepSecond!);
  expect(setExam).toHaveBeenCalledWith({
    courseId: "c",
    examId: "x2",
    reserved: true,
  });
});
