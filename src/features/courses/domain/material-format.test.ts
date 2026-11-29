import { describe, expect, test } from "vitest";
import { materialTypeLabel } from "./material-format";

describe("materialTypeLabel", () => {
  test.each([
    ["application/pdf", "PDF"],
    ["image/png", "PNG"],
    ["image/jpeg", "JPEG"],
    ["image/webp", "WebP"],
    ["text/plain", "text/plain"],
  ])("labels %s as %s", (mediaType, label) => {
    expect(materialTypeLabel(mediaType)).toBe(label);
  });
});
