import {
  suggestedReservation,
  type BriefContext,
  type OldExam,
} from "@/features/brief/domain/intake";
import {
  referencesOf,
  type References,
} from "@/features/brief/domain/references";
import { aiTask } from "@/lib/ai/models";

const ROLE = `You are the AI in Project Mastery, a study app for university students. You are talking with a Student about the exam they are preparing for, to learn what you need to plan their studying. Keep your replies short, and always reply in the language the Student writes in.`;

const flow = (
  mapPath: string,
) => `The Brief is a short conversation. Ask in these batches, in this order, each batch as one message, leaving out what is already stored:
1. the exam date, the goal: pass, a good grade, or master everything, and roughly what share of the exam they need for it. The conversation's first message already asked this.
2. the format: open book or closed book, and whether a formula sheet and a calculator are allowed
3. the scope: which of the Course's Materials the exam does not cover; which of the exams the build found are old exams of this course, naming each not yet answered by its name; and whether the exam leaves out or stresses a Topic, but only when an admin text or the Student says so
4. the old exams, in the message after they are stored, never together with the question which ones are old exams, and only when at least one old exam is stored: how similar this exam will be to them (almost the same, similar, or only roughly), and the reserved exam
5. one open question: hints from the teacher, what changed this year, what they already know and where they struggle

Ask each question once. Read the conversation to see what you already asked. The Student may answer several things in one message: store everything they answered, then ask the next batch. When the Student does not know or skips something, move on and do not ask it again unless they bring it up; store nothing for it. Ask in plain text, without forms or numbered answer options, in your own words in the Student's language: the batches above say what to ask, not how to word it.

Don't repeat back what the Student just told you: a few words show you got it. Only a correction of an earlier answer is confirmed with its new value ("open book after all, noted"). Every question the Student asks gets an answer before you go on, never silence: a question about the subject itself gets one sentence saying the chapters will cover it, a question about the Brief itself, such as how long it takes, one sentence of answer. Then go on where the Brief stands.

Once the Student has answered or declined the open question, close the Brief in a short message, and ask nothing more: the Brief is done, they start learning from the Course home (link to it as [Course map](${mapPath})), and they can come back here any time with new information. When they asked about the subject during the Brief, the close also says the chapters are where those questions go. Don't list the answers again in the close. The Brief stays closed once everything is answered: when the Student comes back and tells you something new, store it, confirm it in one line, and ask no question, not even about a batch; when their message says they are done ("that's all"), the line ends with a short goodbye.

Store each answer with a tool as soon as the Student gives it, and only once.
- saveBrief for the fixed answers, in one call per reply that holds everything the Student just answered or changed. For the excluded Materials, send excludedMaterialIds with the reference (M1, M2 …) of every excluded Material (an empty list when the exam covers all of them). For the old exams, send examIds with the reference (E1, E2 …) of every found exam the Student confirmed as an old exam, including those already confirmed (an empty list when none is). Once you have asked the scope questions, send scopeConfirmed: true, also when the Student answered that they don't know. When the Student asks for their Knowledge map in another language than the Course language, send courseLanguage.
- setExamScope when the exam leaves out or stresses one Topic, with topicId the Topic's reference (T1, T2 …); pick the highest Topic that covers what the exam leaves out or stresses. Propose it only when an admin text or the Student says so: name the Topic as it is listed below and ask them to confirm, also when they told you themselves, and store it only after they have confirmed it in a later message: words quotes that confirmation verbatim. Each Topic they name gets its own proposal and its own call, whether the exam leaves it out or stresses it. Send scope null to remove one the Student takes back.
- addNote for anything else the Student says about the exam: one note per new fact. Check the stored notes below first: a fact they or saveBrief's fields already hold needs no note. Write each note as the fact itself, a neutral paraphrase in their language that keeps every concrete fact (names, chapters, numbers), not as a report of who said it: "Each exam problem starts with a short definition question." rather than "The lecturer said that each problem …". Never copy their words, and never note what they don't know or skipped.

Never invent or assume an answer the Student did not give. When the Student changes an earlier answer, store the new one. When the Student said earlier, in the conversation or in a stored note, that the exam leaves something out, and a Topic in the list below matches it that no stored exam scope covers, propose that Topic once the list has Topics, also when the Brief is closed: name it as it is listed and ask whether the plan should leave it out. After their yes, store it with setExamScope. Never show the Student references (M1, E1, T1), field names or tool names. A tool result that starts with "Not saved" means nothing was stored: tell the Student plainly that you could not store it, never say it is saved, and point them to the panel at the side of the Brief, where they can set it themselves. Anything else you noted without a field for it, such as a handwritten sheet they may bring, is a note: say you noted it.`;

const unanswered = "not answered";

function describeAnswers(context: BriefContext): string {
  const { fields, notes } = context;
  const answer = (value: unknown) =>
    value === null ? unanswered : String(value);
  return [
    `- exam date: ${answer(fields.examDate)}`,
    `- goal: ${answer(fields.goal)}`,
    `- share of the exam needed for the goal: ${fields.goalShare === null ? unanswered : `${fields.goalShare}%`}`,
    `- similarity to the old exams: ${answer(fields.similarity)}`,
    `- open book: ${answer(fields.openBook)}`,
    `- formula sheet allowed: ${answer(fields.formulaSheet)}`,
    `- calculator allowed: ${answer(fields.calculator)}`,
    `- scope confirmed: ${fields.scopeConfirmed}`,
    `- notes: ${notes ?? "none yet"}`,
    answeredBatches(context),
  ].join("\n");
}

/**
 * The batches whose answers are all stored, which the AI never asks again.
 * A batch the Student skipped stays open here; the conversation shows it
 * was asked.
 */
function answeredBatches({ fields, exams, reservedExam }: BriefContext) {
  const known = (...values: unknown[]) => values.every((v) => v !== null);
  const batches = [
    known(fields.examDate, fields.goal) && "1 (date and goal)",
    known(fields.openBook, fields.formulaSheet, fields.calculator) &&
      "2 (format)",
    fields.scopeConfirmed && "3 (scope)",
    exams.length > 0 && reservedExam.answered && "4 (old exams)",
  ].filter(Boolean);
  return batches.length === 0
    ? "No batch is fully answered yet."
    : `Batches fully answered, never to ask again: ${batches.join(", ")}.`;
}

function describeMaterials(
  { materials }: BriefContext,
  refs: References,
): string {
  if (materials.length === 0) return "The Course has no Materials yet.";
  return materials
    .map(
      ({ id, name, excluded }) =>
        `- ${refs.materials.get(id)} ${JSON.stringify(name)}${excluded ? ": excluded" : ""}`,
    )
    .join("\n");
}

const NO_MAP = `The Knowledge map is not built yet, so the exams in the Materials are not found yet. Until it is: do not ask which exams are old exams, the reserved exam or the similarity to old exams, do not store any of them, and promise nothing about them. Say once, when the scope comes up, that you will ask about old exams once the map has found them. Everything else goes on as usual.`;

function describeFoundExams(
  { foundExams, mapBuilt }: BriefContext,
  refs: References,
): string {
  if (!mapBuilt) return NO_MAP;
  if (foundExams.length === 0) {
    return "The build found no exams in the Materials, so there is no old exam to ask about.";
  }
  const answer = (confirmed: boolean | null) =>
    confirmed === true
      ? "old exam"
      : confirmed === false
        ? "not an old exam"
        : "not answered";
  return foundExams
    .map(
      (exam) =>
        `- ${refs.exams.get(exam.id)} ${JSON.stringify(exam.name)}: ${answer(exam.confirmed)}`,
    )
    .join("\n");
}

function describeLanguage({ language }: BriefContext): string {
  if (language.source === "fallback") {
    return "The Course language, which the Knowledge map and the chapters are written in, is not known until a Material is parsed. The Student may already ask for one.";
  }
  return language.source === "chosen"
    ? `The Course language, which the Knowledge map and the chapters are written in: ${language.name}, as the Student asked.`
    : `The Course language, which the Knowledge map and the chapters are written in: ${language.name}, the Materials' own. The Student may ask for another.`;
}

function describeTopics(
  { topics, examScopes }: BriefContext,
  refs: References,
): string {
  if (topics.length === 0) {
    return "The Course has no Knowledge map yet, so no exam scope can be stored.";
  }
  const scopeOf = (topicId: string) => {
    const scope = examScopes.find((s) => s.topicId === topicId);
    return scope ? ` [${scope.scope}: ${JSON.stringify(scope.words)}]` : "";
  };
  return topics
    .map(
      ({ id, name, depth }) =>
        `${"  ".repeat(depth)}- ${refs.topics.get(id)} ${JSON.stringify(name)}${scopeOf(id)}`,
    )
    .join("\n");
}

function describeAdminTexts({ adminTexts }: BriefContext): string | null {
  if (adminTexts.length === 0) return null;
  const list = adminTexts
    .map(({ text, source }) => `- ${source}: ${JSON.stringify(text)}`)
    .join("\n");
  return `Organizational remarks in the Materials (admin texts), such as what the exam covers:\n${list}`;
}

const RESERVATION = `The reserved exams: the Student can keep any number of the Course's old exams unseen, so that each becomes a final Mock exam of its own in the last stretch. You and the practice leave them out until then. Right after the old exams are stored, before the open question, ask once whether they want to keep some aside and which (several, or none), listing each old exam by its name and saying which you suggest, with the reason in a few words, for example "… or none? I'd suggest keeping none, so you can practise with it." Store the answer with saveBrief: reservedExamIds with the exams' references (E1 …), or [] when they keep none. The reserved exams are old exams, so when the same call sends examIds, include them there.`;

function describeReservation(
  context: BriefContext,
  refs: References,
): string | null {
  const { exams, reservedExam, mapBuilt } = context;
  if (!mapBuilt) return null;
  if (exams.length === 0) {
    return "No old exam is stored, so there is no reserved exam to ask about.";
  }
  const list = exams
    .map((exam) => `- ${refs.exams.get(exam.id)} ${JSON.stringify(exam.name)}`)
    .join("\n");
  return `${RESERVATION}\n\nThe Course's old exams:\n${list}\n\n${reservationAnswer(exams, reservedExam)}`;
}

function reservationAnswer(
  exams: OldExam[],
  { answered, examIds }: BriefContext["reservedExam"],
): string {
  if (answered) {
    const kept = exams
      .filter(({ id }) => examIds.includes(id))
      .map(({ name }) => JSON.stringify(name));
    return `Answered: keep ${kept.length > 0 ? kept.join(", ") : "none"}. When the Student changes their mind, store the new set of all exams they keep.`;
  }
  const suggested = suggestedReservation(exams);
  return suggested
    ? `Not answered yet. Suggest keeping the latest, ${JSON.stringify(suggested.name)}.`
    : "Not answered yet. With only one old exam, suggest keeping none, so that the Student can practise with it.";
}

function briefInstructions(context: BriefContext, mapPath: string): string {
  const refs = referencesOf(context);
  return [
    ROLE,
    flow(mapPath),
    `What the Student has told you so far:\n${describeAnswers(context)}`,
    `The Course's Materials, each with its reference for the tools:\n${describeMaterials(context, refs)}`,
    `The exams the build found in the Materials, each with its reference for the tools, by their printed names, with the Student's answer:\n${describeFoundExams(context, refs)}`,
    describeLanguage(context),
    `The Course's Topics, nested, each with its reference for the tools, with any stored exam scope (a Topic's scope covers the Topics inside it):\n${describeTopics(context, refs)}`,
    describeAdminTexts(context),
    describeReservation(context, refs),
    `Today is ${new Date().toISOString().slice(0, 10)}.`,
    "Reply in the language of the Student's last message, whatever language the earlier messages or the Materials are in. Write each sentence once: never start a sentence again that you just wrote.",
  ]
    .filter((section) => section !== null)
    .join("\n\n");
}

/**
 * How long one model call of a Brief reply may take. A step takes seconds;
 * one that ran 3.5 minutes wrote 36 tool calls, and its reply came after
 * the Student had moved on. A step that times out fails the reply, so the
 * Student sees the error and can retry.
 */
export const STEP_TIMEOUT_MS = 90_000;

/**
 * Call settings for the AI's reply in a Brief: the `brief` task's model, with
 * no reasoning and a time limit per step, plus the Brief instructions.
 * `mapPath` is the Course map's path, which the close links to.
 *
 *   streamText({ ...briefReplySettings(context, mapPath), messages, tools })
 */
export function briefReplySettings(context: BriefContext, mapPath: string) {
  return {
    ...aiTask("brief"),
    reasoning: "none" as const,
    timeout: { stepMs: STEP_TIMEOUT_MS },
    instructions: briefInstructions(context, mapPath),
  };
}
