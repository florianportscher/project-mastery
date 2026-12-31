import type { StepText } from "@/lib/run-story";

/** What the developer view says about writing down a dictation. */
export const DICTATION_TASK_TEXT: StepText = {
  title: "Write down what the student said",
  does: "Turns a recording from a text field into text.",
  gets: "The recording, which is stored nowhere, only its length and size.",
  gives: "The text of it.",
  then: "It is written into the text field, where the student can correct it. Nothing is sent by itself.",
};
