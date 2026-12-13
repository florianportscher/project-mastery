"use client";

import { ChevronRightIcon, ExternalLinkIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { Badge } from "@/components/ui/badge";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  checkFlags,
  ORIGIN_NAMES,
} from "@/features/knowledge-map/domain/kc-labels";
import type { KcView, KnowledgeMapView } from "@/features/knowledge-map/types";
import { Fact, NodeButton, None, Section } from "./panel-parts";

function KcButton({
  kc,
  onSelect,
}: {
  kc: KcView | undefined;
  onSelect: (kcId: string) => void;
}) {
  return <NodeButton node={kc} onSelect={onSelect} />;
}

/**
 * One KC: what it is. With `details` (outside
 * production), every other stat too: its origin, its links, the chunks that teach it, the
 * Exercises that test it and what the checks say about it. Clicking a
 * linked KC or an Exercise calls `onSelect` with its id.
 */
export function KcPanel({
  kc,
  map,
  details,
  level,
  onSelect,
}: {
  kc: KcView;
  map: KnowledgeMapView;
  details: boolean;
  /** The KC's level and when it comes back, when it has results. */
  level?: string;
  onSelect: (kcId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-6 p-4">
      <Section title="Overview">
        <div className="text-lg font-semibold">
          <Markdown>{kc.name}</Markdown>
        </div>
        <div className="text-sm text-muted-foreground">
          <Markdown>{kc.description}</Markdown>
        </div>
        {level && (
          <dl className="flex flex-col gap-1">
            <Fact label="Level">{level}</Fact>
          </dl>
        )}
        {details && (
          <dl className="flex flex-col gap-1">
            <Fact label="Origin">{ORIGIN_NAMES[kc.origin]}</Fact>
          </dl>
        )}
      </Section>

      {details && <OtherStats kc={kc} map={map} onSelect={onSelect} />}
    </div>
  );
}

function OtherStats({
  kc,
  map,
  onSelect,
}: Omit<Parameters<typeof KcPanel>[0], "details" | "level">) {
  const kcs = new Map(map.kcs.map((k) => [k.id, k]));
  const needs = map.prerequisites.filter((link) => link.to === kc.id);
  const neededBy = map.prerequisites.filter((link) => link.from === kc.id);
  const exercises = map.exercises.filter((e) => e.kcs.includes(kc.id));
  const flags = checkFlags(map.checkReport, kc.name);

  return (
    <>
      <Section title="Links">
        <LinkList title="Needs" empty="No Prerequisites.">
          {needs.map((link) => (
            <li key={link.from}>
              <KcButton kc={kcs.get(link.from)} onSelect={onSelect} />
            </li>
          ))}
        </LinkList>
        <LinkList title="Needed by" empty="Nothing builds on it.">
          {neededBy.map((link) => (
            <li key={link.to}>
              <KcButton kc={kcs.get(link.to)} onSelect={onSelect} />
            </li>
          ))}
        </LinkList>
      </Section>

      <Section title="Sources">
        {kc.sources.length === 0 ? (
          <None>No sources.</None>
        ) : (
          <ul className="flex flex-col gap-1">
            {kc.sources.map((source) => (
              <li key={source.chunkId}>
                <Collapsible className="rounded-md border text-sm">
                  <div className="flex items-center gap-2 px-3 py-2">
                    <CollapsibleTrigger className="group flex min-w-0 flex-1 items-center gap-2 text-left">
                      <ChevronRightIcon className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-90" />
                      <span className="truncate">
                        {source.material} {source.pages}
                      </span>
                    </CollapsibleTrigger>
                    <a
                      href={source.link}
                      aria-label={`Open ${source.material} ${source.pages}`}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLinkIcon className="size-4" />
                    </a>
                  </div>
                  <CollapsibleContent className="border-t px-3 py-2">
                    <Markdown>{source.markdown}</Markdown>
                  </CollapsibleContent>
                </Collapsible>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Exercises">
        {exercises.length === 0 ? (
          <None>No Exercise tests it.</None>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {exercises.map((exercise) => (
              <li key={exercise.id}>
                <NodeButton node={exercise} onSelect={onSelect} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Flags">
        {flags.length > 0 ? (
          <ul aria-label="Check flags" className="flex flex-wrap gap-1.5">
            {flags.map((flag) => (
              <li key={flag}>
                <Badge variant="outline">{flag}</Badge>
              </li>
            ))}
          </ul>
        ) : (
          <None>The checks flag nothing.</None>
        )}
      </Section>
    </>
  );
}

function LinkList({
  title,
  empty,
  children,
}: {
  title: string;
  empty: string;
  children: ReactNode[];
}) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <h4 className="font-medium">{title}</h4>
      {children.length === 0 ? (
        <None>{empty}</None>
      ) : (
        <ul className="flex flex-col gap-1">{children}</ul>
      )}
    </div>
  );
}
