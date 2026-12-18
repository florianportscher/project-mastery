"use client";

import { useNodesInitialized, useReactFlow } from "@xyflow/react";
import { useEffect, useRef } from "react";

/**
 * Opens a map no smaller than `zoom`: when fitting the whole map would make
 * its text smaller, it shows the first boxes from the top at `zoom` instead,
 * and the Student moves or zooms out to see the rest. Runs once per map.
 */
export function OpenReadable({ zoom }: { zoom: number }) {
  const flow = useReactFlow();
  const initialized = useNodesInitialized();
  const marker = useRef<HTMLSpanElement>(null);
  const done = useRef(false);

  useEffect(() => {
    const height = marker.current?.closest(".react-flow")?.clientHeight ?? 0;
    if (!initialized || height === 0 || done.current) return;
    done.current = true;
    const top = flow.getNodes().filter((node) => !node.parentId);
    const start = Math.min(...top.map((node) => node.position.y));
    const fits = top.filter(
      (node) =>
        node.position.y + (node.measured?.height ?? 0) - start <=
        (height - 48) / zoom,
    );
    void flow.fitView({
      nodes: fits.length > 0 && fits.length < top.length ? fits : undefined,
      minZoom: zoom,
      maxZoom: fits.length > 0 && fits.length < top.length ? zoom : 1,
      padding: 0.05,
    });
  }, [initialized, flow, zoom]);

  return <span ref={marker} hidden />;
}
