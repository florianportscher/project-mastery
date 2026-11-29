import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { topicMessageFor } from "@/features/study/domain/today-messages";
import { StudyTopicButton } from "./start-buttons";

const renderButton = (lastMinutes: number | null = null) =>
  render(
    <StudyTopicButton
      topicId="t1"
      chatHref="/courses/c1/chat"
      lastMinutes={lastMinutes}
    />,
  );

test("links to a new Chat for the Topic with the chosen length", () => {
  renderButton();
  const link = screen.getByRole("link", { name: "Study this Topic" });
  expect(link.getAttribute("href")).toBe(
    "/courses/c1/chat?topic=t1&minutes=30",
  );
  fireEvent.click(screen.getByRole("radio", { name: "15 min" }));
  expect(link.getAttribute("href")).toBe(
    "/courses/c1/chat?topic=t1&minutes=15",
  );
  fireEvent.click(screen.getByRole("radio", { name: "Open" }));
  expect(link.getAttribute("href")).toBe("/courses/c1/chat?topic=t1");
});

test("the message comes from a stored Topic of the Course only", () => {
  const topics = [{ id: "t1", name: "Nozzles" }];
  expect(topicMessageFor(topics, "t1")).toBe("Let's study Nozzles.");
  expect(topicMessageFor(topics, "other-course-topic")).toBeUndefined();
  expect(topicMessageFor([], "t1")).toBeUndefined();
  expect(topicMessageFor(topics, undefined)).toBeUndefined();
});
