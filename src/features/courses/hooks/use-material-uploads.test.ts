// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { silenceLogs } from "@/lib/log-testing";
import type { UploadOutcome } from "@/lib/supabase/upload";

const OWNER = "11111111-1111-1111-1111-111111111111";
const COURSE = "aaaaaaaa-0000-0000-0000-000000000001";

const storage = vi.hoisted(() => ({
  outcome: "uploaded" as UploadOutcome,
  uploaded: [] as string[],
  removed: [] as string[],
}));
const registered = vi.hoisted(() => ({
  calls: 0,
  ids: [] as string[],
  answerLost: false,
  refused: false,
}));
const router = vi.hoisted(() => ({ refresh: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => router }));

vi.mock("@/lib/supabase/upload", () => ({
  uploadFile: async ({ path }: { path: string }) => {
    storage.uploaded.push(path);
    return storage.outcome;
  },
  removeUploadedFile: async (_bucket: string, path: string) => {
    storage.removed.push(path);
  },
}));
vi.mock("@/features/courses/server/actions", () => ({
  registerMaterial: async ({ materialId }: { materialId: string }) => {
    registered.calls++;
    registered.ids.push(materialId);
    if (registered.answerLost) throw new TypeError("Failed to fetch");
    if (registered.refused) return { ok: false, message: "Did not finish." };
    return { ok: true, data: { id: materialId } };
  },
}));

const { useMaterialUploads } = await import("./use-material-uploads");

const pdf = () =>
  new File(["%PDF-1.7"], "Lecture 1.pdf", { type: "application/pdf" });

function renderUploads() {
  return renderHook(() =>
    useMaterialUploads({ ownerId: OWNER, courseId: COURSE }),
  );
}

beforeEach(() => {
  storage.outcome = "uploaded";
  storage.uploaded = [];
  storage.removed = [];
  registered.calls = 0;
  registered.ids = [];
  registered.answerLost = false;
  registered.refused = false;
  router.refresh.mockClear();
});

describe("useMaterialUploads", () => {
  test.each(["failed", "cancelled"] as const)(
    "removes the stored file when the upload %s, since it may have reached Storage",
    async (outcome) => {
      storage.outcome = outcome;
      const { result } = renderUploads();

      act(() => result.current.add([pdf()]));

      await waitFor(() => expect(storage.removed).toEqual(storage.uploaded));
      expect(storage.uploaded).toEqual([
        expect.stringMatching(new RegExp(`^${OWNER}/${COURSE}/`)),
      ]);
      expect(registered.calls).toBe(0);
    },
  );

  test("refuses a file over 20 MB before uploading it", async () => {
    const big = pdf();
    Object.defineProperty(big, "size", { value: 20 * 1024 * 1024 + 1 });
    const { result } = renderUploads();

    act(() => result.current.add([big]));

    await waitFor(() =>
      expect(result.current.uploads).toEqual([
        expect.objectContaining({
          status: "failed",
          message: "Keep each file to 20 MB or smaller.",
          canRetry: false,
        }),
      ]),
    );
    expect(storage.uploaded).toEqual([]);
    expect(registered.calls).toBe(0);
  });

  test("keeps the file of a registered upload", async () => {
    const { result } = renderUploads();

    act(() => result.current.add([pdf()]));

    await waitFor(() => expect(registered.calls).toBe(1));
    await waitFor(() => expect(result.current.uploads).toEqual([]));
    expect(storage.removed).toEqual([]);
  });

  test("keeps the file when the registration's answer is lost, since the Material may be stored", async () => {
    registered.answerLost = true;
    silenceLogs("error");
    const { result } = renderUploads();

    act(() => result.current.add([pdf()]));

    await waitFor(() =>
      expect(result.current.uploads[0]?.status).toBe("failed"),
    );
    expect(storage.removed).toEqual([]);
  });

  test("retries a registration whose answer was lost under the same id, without uploading again", async () => {
    registered.answerLost = true;
    silenceLogs("error");
    const { result } = renderUploads();
    act(() => result.current.add([pdf()]));
    await waitFor(() =>
      expect(result.current.uploads[0]?.status).toBe("failed"),
    );

    registered.answerLost = false;
    act(() => result.current.retry(result.current.uploads[0]!.key));

    await waitFor(() => expect(result.current.uploads).toEqual([]));
    expect(registered.ids).toHaveLength(2);
    expect(registered.ids[1]).toBe(registered.ids[0]);
    expect(storage.uploaded).toHaveLength(1);
  });

  test("uploads the file again when the server refused the registration and removed it", async () => {
    registered.refused = true;
    const { result } = renderUploads();
    act(() => result.current.add([pdf()]));
    await waitFor(() =>
      expect(result.current.uploads[0]?.status).toBe("failed"),
    );

    registered.refused = false;
    act(() => result.current.retry(result.current.uploads[0]!.key));

    await waitFor(() => expect(result.current.uploads).toEqual([]));
    expect(storage.uploaded).toHaveLength(2);
    expect(registered.ids[1]).toBe(registered.ids[0]);
  });

  test("retries an upload that never arrived under the same id and registers it once", async () => {
    storage.outcome = "failed";
    const { result } = renderUploads();
    act(() => result.current.add([pdf()]));
    await waitFor(() =>
      expect(result.current.uploads[0]?.status).toBe("failed"),
    );

    storage.outcome = "uploaded";
    act(() => result.current.retry(result.current.uploads[0]!.key));

    await waitFor(() => expect(result.current.uploads).toEqual([]));
    expect(storage.uploaded).toHaveLength(2);
    expect(storage.uploaded[1]).toBe(storage.uploaded[0]);
    expect(registered.calls).toBe(1);
  });

  test("reports the registered Material with its id, name and type", async () => {
    const onRegistered = vi.fn();
    const { result } = renderHook(() =>
      useMaterialUploads({ ownerId: OWNER, courseId: COURSE, onRegistered }),
    );

    act(() => result.current.add([pdf()]));

    await waitFor(() => expect(onRegistered).toHaveBeenCalledTimes(1));
    expect(onRegistered).toHaveBeenCalledWith({
      materialId: storage.uploaded[0]?.split("/")[2],
      name: "Lecture 1",
      mediaType: "application/pdf",
    });
  });

  test("does not report an upload that failed", async () => {
    storage.outcome = "failed";
    const onRegistered = vi.fn();
    const { result } = renderHook(() =>
      useMaterialUploads({ ownerId: OWNER, courseId: COURSE, onRegistered }),
    );

    act(() => result.current.add([pdf()]));

    await waitFor(() =>
      expect(result.current.uploads[0]?.status).toBe("failed"),
    );
    expect(onRegistered).not.toHaveBeenCalled();
  });

  describe("refreshing the page", () => {
    test("refreshes once a Material is registered by default", async () => {
      const { result } = renderUploads();

      act(() => result.current.add([pdf()]));

      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1));
    });

    test("with refresh on leave, waits until the page unmounts", async () => {
      const { result, unmount } = renderHook(() =>
        useMaterialUploads({
          ownerId: OWNER,
          courseId: COURSE,
          refresh: "on-leave",
        }),
      );

      act(() => result.current.add([pdf()]));
      await waitFor(() => expect(registered.calls).toBe(1));
      await waitFor(() => expect(result.current.uploads).toEqual([]));
      expect(router.refresh).not.toHaveBeenCalled();

      unmount();
      expect(router.refresh).toHaveBeenCalledTimes(1);
    });

    test("with listed ids, a registered upload stays until its Material is listed", async () => {
      let listed: ReadonlySet<string> = new Set();
      const { result, rerender } = renderHook(() =>
        useMaterialUploads({
          ownerId: OWNER,
          courseId: COURSE,
          listedIds: listed,
        }),
      );

      act(() => result.current.add([pdf()]));
      await waitFor(() => expect(registered.calls).toBe(1));
      await waitFor(() =>
        expect(result.current.uploads[0]?.materialId).toBeDefined(),
      );
      expect(result.current.uploads).toHaveLength(1);

      listed = new Set([result.current.uploads[0]!.materialId!]);
      rerender();

      expect(result.current.uploads).toEqual([]);
    });

    test("with refresh on leave, leaving without a registered Material refreshes nothing", () => {
      const { unmount } = renderHook(() =>
        useMaterialUploads({
          ownerId: OWNER,
          courseId: COURSE,
          refresh: "on-leave",
        }),
      );

      unmount();

      expect(router.refresh).not.toHaveBeenCalled();
    });
  });
});
