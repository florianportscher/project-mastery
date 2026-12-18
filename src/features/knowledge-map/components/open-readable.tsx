"use client";

import { useReactFlow } from "@xyflow/react";
import { useEffect, useRef } from "react";

/**
 * Opens a map no smaller than `zoom`: when fitting the whole map would make
 * its text smaller, it shows the first boxes from the top at `zoom` instead,
 * and the Student moves or zooms out to see the rest. Runs once per map,
 * as soon as the boxes are measured.
 */
export function OpenReadable({ zoom }: { zoom: number }) {
  const flow = useReactFlow();
  const marker = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let frame = 0;
    const open = () => {
      const height = marker.current?.closest(".react-flow")?.clientHeight ?? 0;
      const top = flow.getNodes().filter((node) => !node.parentId);
      if (
        height === 0 ||
        top.some((node) => !(node.measured?.height ?? node.height))
      ) {
        frame = requestAnimationFrame(open);
        return;
      }
      const start = Math.min(...top.map((node) => node.position.y));
      const fits = top.filter(
        (node) =>
          node.position.y + (node.measured?.height ?? node.height)! - start <=
          (height - 48) / zoom,
      );
      const some = fits.length > 0 && fits.length < top.length;
      void flow.fitView({
        nodes: some ? fits : undefined,
        minZoom: zoom,
        maxZoom: some ? zoom : 1,
        padding: 0.05,
      });
    };
    frame = requestAnimationFrame(open);
    return () => cancelAnimationFrame(frame);
  }, [flow, zoom]);

  return <span ref={marker} hidden />;
}
