import { stepGave, storyCall } from "@/features/tutoring/domain/call-results";
import {
  momentsOf,
  storyMoments,
  waitedFor,
  type Happened,
  type TimedCall,
} from "@/features/tutoring/domain/moments";
import {
  topicStory,
  tutoringTaskText,
} from "@/features/tutoring/domain/topic-story";
import { counted, type RunStory, type StoryStep } from "@/lib/run-story";

/**
 * A conversation of the Student with the tutor, read from its record: the
 * planning of a Course, or what they ask about a topic.
 */

/** The AI task of each kind of conversation. */
export const CONVERSATION_TASKS = {
  session: "briefing",
  question: "answer_question",
} as const;

/** What a run of the tutoring tells; null for a kind that isn't one. */
export function tutoringStory(
  kind: string,
  events: readonly Happened[],
  calls: readonly TimedCall[],
): RunStory | null {
  if (kind === "topic") return topicStory(events, calls);
  if (kind === "session") return planningStory(events, calls);
  if (kind === "question") return questionStory(events, calls);
  return null;
}

/** Everything after the first call is appended, whatever task it had. */
function replyStep(
  kind: keyof typeof CONVERSATION_TASKS,
  events: readonly Happened[],
  calls: readonly TimedCall[],
  at: [number, number],
) {
  const text = tutoringTaskText(CONVERSATION_TASKS[kind])!;
  const moments = momentsOf(events, calls, () => ({
    id: "reply",
    title: text.title,
  }));
  const step: StoryStep = {
    ...text,
    id: "reply",
    at,
    by: "ai",
    gave: stepGave(calls),
    calls: calls.map(storyCall),
    waited: waitedFor(moments, "reply"),
  };
  return {
    step,
    moments: storyMoments(moments),
  };
}

const countOf = (events: readonly Happened[], ...types: string[]) =>
  events.filter(({ type }) => types.includes(type)).length;

function planningStory(
  events: readonly Happened[],
  calls: readonly TimedCall[],
): RunStory {
  const reply = replyStep("session", events, calls, [1, 1]);
  const written = countOf(events, "message_sent");
  const saved = countOf(events, "plan_saved");
  const isConfirmed = countOf(events, "plan_confirmed") > 0;
  return {
    about:
      "The student plans the course with the tutor. It is one conversation: each call is sent everything said before and adds one reply. Once the tutor knows enough it saves a plan with a tool, and the student confirms it. The plan decides which topics come, how deep they go, and which old exams stay closed until the end.",
    steps: [
      {
        id: "write",
        at: [0, 1],
        by: "student",
        title: "The student writes",
        does: "The student opens the planning and answers the tutor's questions.",
        gets: "The tutor's last message.",
        gives: "A message.",
        then: "It is added to the conversation.",
        gave: written > 0 ? counted(written, "message") : null,
        calls: [],
      },
      reply.step,
      {
        id: "save",
        at: [2, 1],
        by: "code",
        title: "Check and save the plan",
        does: "Checks that every topic and exam the tutor names exists, and stores the plan. If something is wrong, the tutor is told and calls the tool again.",
        gets: "What the tutor gave its tool.",
        gives: "The plan, or what is wrong with it.",
        then: "Stored as plan.json in course_files. The student sees it below the reply.",
        gave: saved > 0 ? `saved ${counted(saved, "time")}` : null,
        calls: [],
      },
      {
        id: "confirm",
        at: [3, 1],
        by: "student",
        title: "The student confirms",
        does: "The student confirms the plan, or writes what should be different.",
        gets: "The plan.",
        gives: "A yes.",
        then: "The topics open in the order of the plan.",
        gave: isConfirmed ? "confirmed" : null,
        calls: [],
      },
    ],
    places: [
      {
        id: "course",
        at: [1, 0],
        kind: "source",
        title: "The topics, and what the lectures say about the exam",
      },
      {
        id: "plan",
        at: [2, 2],
        kind: "stored",
        title: "Stored plan (plan.json)",
      },
    ],
    flows: [
      { from: "course", to: "reply", what: "one line per topic" },
      { from: "write", to: "reply", what: "all messages so far" },
      { from: "reply", to: "save", what: "the plan" },
      { from: "save", to: "confirm", what: "the plan to look at" },
      { from: "save", to: "plan", what: "the plan" },
    ],
    moments: reply.moments,
  };
}

function questionStory(
  events: readonly Happened[],
  calls: readonly TimedCall[],
): RunStory {
  const reply = replyStep("question", events, calls, [1, 1]);
  const asked = countOf(events, "message_sent");
  const looked = Map.groupBy(
    calls.flatMap(({ tools }) => tools),
    (tool) => tool,
  );
  return {
    about:
      "The student asks the tutor something on a topic's page, beside the work on the topic. Each call is sent the topic and everything said before. When something it was sent has changed, such as the task or the chapter, the next question starts a new conversation for the model, with the earlier messages as text.",
    steps: [
      {
        id: "ask",
        at: [0, 1],
        by: "student",
        title: "The student asks",
        does: "The student writes a question on the topic's page.",
        gets: "Whatever they are looking at.",
        gives: "A question.",
        then: "It is added to the conversation. While a task is open, asking counts as help.",
        gave: asked > 0 ? counted(asked, "question") : null,
        calls: [],
      },
      reply.step,
      {
        id: "look",
        at: [2, 1],
        by: "code",
        title: "Look up and calculate",
        does: "Runs the tools the tutor asks for: search and open the materials, calculate with Python. Pages of an exam kept for the end stay closed.",
        gets: "What the tutor wants to know.",
        gives: "Passages, or what Python printed.",
        then: "The result is added to the conversation, and the tutor is called again.",
        gave:
          looked.size > 0
            ? [...looked]
                .map(
                  ([tool, uses]) => `${tool}: ${counted(uses.length, "time")}`,
                )
                .join(", ")
            : calls.length > 0
              ? "the tutor asked for nothing"
              : null,
        calls: [],
      },
    ],
    places: [
      {
        id: "topic",
        at: [1, 0],
        kind: "source",
        title: "The topic, its pages, the chapter and the task",
      },
      {
        id: "chat",
        at: [1, 2],
        kind: "stored",
        title: "Stored conversation (sessions)",
      },
    ],
    flows: [
      { from: "topic", to: "reply", what: "what it may know" },
      { from: "ask", to: "reply", what: "all messages so far" },
      { from: "reply", to: "look", what: "asks for a tool" },
      { from: "reply", to: "chat", what: "the reply" },
    ],
    moments: reply.moments,
  };
}
