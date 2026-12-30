import { Markdown } from "@/components/markdown";
import {
  promptBlocks,
  readable,
} from "@/features/developer/domain/prompt-text";
import { title } from "@/features/developer/domain/event-text";

/** Longer parts start folded, so that the answer isn't far below. */
const OPEN_CHARS = 1_500;

/** A prompt a person can read: its parts under their headings, each folded. */
export function SentText({ children }: { children: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-2 text-sm">
      {promptBlocks(children).map((block, index) => {
        const text = block.text && (
          <Markdown className="min-w-0 [&_h1]:text-lg [&_h2]:text-base [&_h3]:text-base">
            {readable(block.text)}
          </Markdown>
        );
        if (block.title === null && block.text.length <= OPEN_CHARS) {
          return <div key={index}>{text}</div>;
        }
        if (!text) {
          return (
            <p key={index} className="font-medium">
              {title(block.title ?? "")}
            </p>
          );
        }
        return (
          <details
            key={index}
            open={block.text.length <= OPEN_CHARS}
            className="min-w-0 rounded-lg border"
          >
            <summary className="cursor-pointer px-3 py-2 font-medium">
              {block.title === null
                ? `${block.text.split("\n")[0]!.slice(0, 100)} …`
                : title(block.title)}
            </summary>
            <div className="border-t p-3">{text}</div>
          </details>
        );
      })}
    </div>
  );
}
