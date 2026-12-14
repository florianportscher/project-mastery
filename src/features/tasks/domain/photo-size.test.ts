import { describe, expect, test } from "vitest";
import { fitPhoto } from "@/features/tasks/domain/photo-size";

describe("fitPhoto", () => {
  test("scales a large photo so its longest side is 2000 px", () => {
    expect(fitPhoto(4000, 3000)).toEqual({ width: 2000, height: 1500 });
    expect(fitPhoto(3000, 6000)).toEqual({ width: 1000, height: 2000 });
  });

  test("keeps a small photo as it is", () => {
    expect(fitPhoto(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
