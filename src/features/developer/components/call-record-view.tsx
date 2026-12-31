import { Covered } from "@/components/covered";
import { LocalTime } from "@/components/local-time";
import { PageFrame } from "@/components/page-frame";
import { UncoverSwitch } from "@/components/uncover-switch";
import { BackLink } from "@/features/developer/components/back-link";
import { CallFacts } from "@/features/developer/components/call-facts";
import { Exact } from "@/features/developer/components/folded";
import { Section } from "@/features/developer/components/section";
import type { CallDetail } from "@/features/developer/types";
import { callPath } from "@/lib/developer-paths";

/** One AI call exactly as it was stored, with all that was sent again. */
export function CallRecordView({
  detail: { call, contents },
}: {
  detail: CallDetail;
}) {
  return (
    <PageFrame
      variant="wide"
      eyebrow={<BackLink href={callPath(call.id)} label="Conversation" />}
      title="The raw record of a call"
      actions={<UncoverSwitch />}
      description={
        <>
          AI call {call.task} · <LocalTime at={call.startedAt} />
        </>
      }
    >
      {call.failure && (
        <p role="alert" className="text-sm break-words text-destructive">
          {call.failure}
        </p>
      )}
      <CallFacts calls={[call]} />
      <Section
        title="As it was stored"
        description="Everything this one call was sent and answered. Of a file only its size is kept."
      >
        {contents ? (
          <Covered what="The raw record, which can hold solutions,">
            <Exact>{JSON.stringify(contents, null, 2)}</Exact>
          </Covered>
        ) : (
          <p className="text-sm text-muted-foreground">
            It is gone: its material or course was deleted, or it could not be
            stored.
          </p>
        )}
      </Section>
    </PageFrame>
  );
}
