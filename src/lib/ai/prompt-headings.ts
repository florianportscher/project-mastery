/**
 * The headings that our own prompts set over what they send, also those of
 * earlier versions, which old runs still hold. Only these may stand outside a
 * cover: any other line in capitals can be one of an exam.
 */
const PROMPT_HEADINGS = new Set([
  // A topic and its chapter.
  "THE COURSE, IN THE ORDER IT IS TAUGHT",
  "THE TOPIC",
  "THE STUDENT",
  "PAGES",
  "PASSAGES",
  "PASSAGES THAT THE MAP NAMES",
  "FROM EARLIER TOPICS",
  "EXERCISES",
  "EXERCISES THAT TEST IT",
  "EXERCISES THAT TEST IT, NOT TO BE USED UP",
  "SOLUTIONS THAT THE MATERIAL PRINTS",
  "WHAT ELSE THE MATERIAL CONTAINS",
  "WHAT THEY LEAVE OPEN",
  "THE CASE OF THE CHAPTER",
  "THE WRONG THOUGHT",
  "PLAN",
  "WHAT THEY SHOULD BE ABLE TO DO",
  "WHAT THE CHAPTER IS MEANT TO TEACH",
  "CHAPTER",
  "THE READER'S FINDINGS",
  "WHAT THE READER COULD DO WITHOUT",
  "PROBLEMS",
  "THE MARKED PASSAGE",
  "THE MARK",
  "THEIR NOTE",
  // Tasks and explanations.
  "TASK",
  "PREPARED SOLUTION",
  "THEIR EARLIER ANSWERS TO THIS TASK",
  "THE STUDENT'S ANSWER",
  "THE CHAPTER THEY READ",
  "WHAT THEY DID IN THIS TOPIC SO FAR, IN ORDER",
  "THEY EXPLAINED THE TOPIC FROM MEMORY",
  "THEY SKIPPED EXPLAINING THE TOPIC FROM MEMORY",
  "AN EARLIER TASK COULD NOT BE USED",
  "THE QUESTIONS BESIDE THEIR PAGE",
  "WHAT WAS SAID BEFORE",
  "WHAT THE STUDENT SAYS NOW",
  // Questions to the tutor.
  "THE TASK",
  "THE TASK, STILL OPEN",
  "THE TASK, NO LONGER OPEN",
  "WHAT THEY ANSWERED TO IT SO FAR",
  "THEIR ANSWER TO IT",
  "HOW IT WAS JUDGED",
  "ITS PREPARED SOLUTION, WHICH THE STUDENT MAY NOT HAVE SEEN",
  "EXAMS THAT ARE CLOSED TO YOU",
  "EARLIER IN THIS CONVERSATION",
  "THE STUDENT ASKS",
  // The preparation of a Course.
  "TOPICS",
  "WHAT THE OLD EXAMS ASK",
  "TOPICS SO FAR",
  "WHAT THE STUDENT WANTS CHANGED",
  "ANNOUNCED, NO MATERIAL YET",
  "QUESTIONS",
  "DOCUMENT WITH SOLUTIONS",
  "GROUPS SO FAR",
  "EXAM, SHEET OR SELF-TEST",
]);

/** What a prompt consists of, by our headings in it: "the topic". */
export function sentHeadings(sent: string): string[] {
  const lines = sent.split("\n");
  const found = lines.filter(
    (line, at) =>
      PROMPT_HEADINGS.has(line) && (lines[at - 1] ?? "").trim() === "",
  );
  return [...new Set(found)].map((line) => line.toLowerCase());
}
