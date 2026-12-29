import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  backUp,
  expired,
  restore,
  sameProject,
  units,
  type StoredFile,
} from "./cli";

const ENV = {
  STAGING_SUPABASE_URL: "https://abcd1234.supabase.co/",
  STAGING_SUPABASE_SECRET_KEY: "sb_secret_test",
  STAGING_DATABASE_URL: "postgresql://reader@localhost/postgres",
};

/** Staging's API with these files in one bucket: path to content. */
function staging(files: Record<string, string>, reportedSize?: number) {
  const downloads: string[] = [];
  const writes: { path: string; body: unknown }[] = [];
  const fetchFn = ((input: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(input);
    const json = (value: unknown) =>
      Promise.resolve(new Response(JSON.stringify(value)));
    if (init?.method === "POST" && !pathname.includes("/object/list/")) {
      writes.push({ path: pathname, body: init.body });
      return json({});
    }
    if (pathname === "/auth/v1/admin/users") {
      const count = searchParams.get("page") === "1" ? 1000 : 1;
      return json({
        users: Array.from({ length: count }, () => ({ id: "u" })),
      });
    }
    if (pathname === "/storage/v1/bucket")
      return json([{ id: "course-files" }]);
    if (pathname.startsWith("/storage/v1/object/list/")) {
      const { prefix, offset, limit } = JSON.parse(init?.body as string) as {
        prefix: string;
        offset: number;
        limit: number;
      };
      const start = prefix ? `${prefix}/` : "";
      const entries = new Map<string, unknown>();
      for (const [name, content] of Object.entries(files)) {
        if (!name.startsWith(start)) continue;
        const [first = "", ...deeper] = name.slice(start.length).split("/");
        if (deeper.length > 0) {
          entries.set(`${first}/`, { name: first, id: null, metadata: null });
        } else {
          entries.set(first, {
            name: first,
            id: name,
            metadata: {
              size: reportedSize ?? content.length,
              eTag: `"${content}"`,
              mimetype: "application/pdf",
            },
          });
        }
      }
      return json([...entries.values()].slice(offset, offset + limit));
    }
    const name = decodeURIComponent(
      pathname.replace("/storage/v1/object/course-files/", ""),
    );
    downloads.push(name);
    return Promise.resolve(new Response(files[name]));
  }) as typeof fetch;
  return { fetchFn, downloads, writes };
}

const dump = (_url: string, target: string) => {
  writeFileSync(target, "rows");
  return Promise.resolve();
};

const day = (date: number) => new Date(Date.UTC(2026, 11, date, 12));

let root: string;
beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), "staging-backup-"));
});

const manifest = (name: string) =>
  JSON.parse(
    readFileSync(path.join(root, name, "files.json"), "utf8"),
  ) as StoredFile[];

describe("backUp", () => {
  it("saves rows, all pages of accounts, and files in nested folders", async () => {
    // `u/c/m` is a file and a folder at once, as Storage allows.
    const { fetchFn } = staging({ "u/c/m": "one", "u/c/m/page 1": "two" });
    await backUp(root, ENV, { fetchFn, dump, now: day(1) });

    const folder = path.join(root, "2026-12-01T12-00-00Z");
    expect(readFileSync(path.join(folder, "public.dump"), "utf8")).toBe("rows");
    expect(
      JSON.parse(readFileSync(path.join(folder, "users.json"), "utf8")),
    ).toHaveLength(1001);
    const saved = manifest("2026-12-01T12-00-00Z").map((stored) => [
      stored.path,
      readFileSync(path.join(root, "files", stored.file), "utf8"),
    ]);
    expect(Object.fromEntries(saved)).toEqual({
      "u/c/m": "one",
      "u/c/m/page 1": "two",
    });
  });

  it("lists a folder with more files than one page holds", async () => {
    const many = Object.fromEntries(
      Array.from({ length: 1001 }, (_, i) => [`u/${i}`, "x"]),
    );
    const { fetchFn } = staging(many);
    await backUp(root, ENV, { fetchFn, dump, now: day(1) });
    expect(manifest("2026-12-01T12-00-00Z")).toHaveLength(1001);
  });

  it("downloads only what is new and keeps files that changed or are gone", async () => {
    const before = staging({ same: "same", changed: "old", gone: "gone" });
    await backUp(root, ENV, { fetchFn: before.fetchFn, dump, now: day(1) });
    const after = staging({ same: "same", changed: "new" });
    await backUp(root, ENV, { fetchFn: after.fetchFn, dump, now: day(2) });

    expect(after.downloads).toEqual(["changed"]);
    const contents = readdirSync(path.join(root, "files")).map((file) =>
      readFileSync(path.join(root, "files", file), "utf8"),
    );
    expect(contents.sort()).toEqual(["gone", "new", "old", "same"]);
  });

  it("leaves no backup behind when a file arrives cut off", async () => {
    const { fetchFn } = staging({ a: "cut" }, 99);
    await expect(
      backUp(root, ENV, { fetchFn, dump, now: day(1) }),
    ).rejects.toThrow("3 of 99 bytes");
    expect(readdirSync(root).filter((name) => name.endsWith("Z"))).toEqual([]);
    expect(readdirSync(path.join(root, "files"))).toEqual([]);

    const { fetchFn: works } = staging({ a: "cut" });
    await backUp(root, ENV, { fetchFn: works, dump, now: day(2) });
    expect(readdirSync(root).sort()).toEqual(["2026-12-02T12-00-00Z", "files"]);
  });

  it("downloads a local copy again that was cut off", async () => {
    const { fetchFn, downloads } = staging({ a: "whole" });
    await backUp(root, ENV, { fetchFn, dump, now: day(1) });
    const [file = ""] = readdirSync(path.join(root, "files"));
    writeFileSync(path.join(root, "files", file), "");
    await backUp(root, ENV, { fetchFn, dump, now: day(2) });
    expect(downloads).toEqual(["a", "a"]);
    expect(readFileSync(path.join(root, "files", file), "utf8")).toBe("whole");
  });

  it("names a missing key", async () => {
    await expect(
      backUp(root, { ...ENV, STAGING_DATABASE_URL: "" }),
    ).rejects.toThrow("STAGING_DATABASE_URL");
  });
});

describe("restore", () => {
  const WRITE_ENV = {
    ...ENV,
    RESTORE_DATABASE_URL:
      "postgresql://postgres:secret@db.abcd1234.supabase.co:5432/postgres",
  };

  it("uploads files that are missing or were replaced, and no others", async () => {
    const before = staging({ same: "same", changed: "old", gone: "gone" });
    await backUp(root, ENV, { fetchFn: before.fetchFn, dump, now: day(1) });
    const after = staging({ same: "same", changed: "new" });
    const loaded: string[] = [];
    await restore(path.join(root, "2026-12-01T12-00-00Z"), WRITE_ENV, {
      fetchFn: after.fetchFn,
      load: (_url, file) => {
        loaded.push(readFileSync(file, "utf8"));
        return Promise.resolve();
      },
    });
    expect(loaded).toEqual(["rows"]);
    expect(
      after.writes.map(({ path: route, body }) => [
        route.split("/").at(-1),
        String(body),
      ]),
    ).toEqual([
      ["changed", "old"],
      ["gone", "gone"],
    ]);
  });

  it("touches nothing when the database is another project's", async () => {
    const { fetchFn, writes } = staging({});
    await expect(
      restore(
        root,
        {
          ...WRITE_ENV,
          RESTORE_DATABASE_URL:
            "postgresql://postgres:secret@db.other.supabase.co/postgres",
        },
        { fetchFn, load: () => Promise.reject(new Error("loaded")) },
      ),
    ).rejects.toThrow("another project");
    expect(writes).toEqual([]);
  });
});

describe("sameProject", () => {
  it.each([
    ["postgresql://postgres:x@db.abcd1234.supabase.co/postgres", true],
    ["postgresql://postgres.abcd1234:x@aws-1.pooler.supabase.com/p", true],
    ["postgresql://postgres.other:abcd1234@aws-1.pooler.supabase.com/p", false],
    ["postgresql://postgres:x@127.0.0.1:54322/postgres", false],
  ])("%s: %s", (databaseUrl, same) => {
    expect(sameProject("https://abcd1234.supabase.co", databaseUrl)).toBe(same);
  });
});

describe("expired", () => {
  it("returns the oldest backups beyond the limit and nothing else", () => {
    const names = [
      "files",
      "backup.mts",
      "2026-12-03T12-00-00Z",
      "2026-12-01T12-00-00Z",
      "2026-12-02T12-00-00Z",
    ];
    expect(expired(names, 2)).toEqual(["2026-12-01T12-00-00Z"]);
  });
});

describe("units", () => {
  it("quotes the paths and catches up on a missed day", () => {
    const { service, timer } = units("/a b/node", "/b", "/c/.env");
    expect(service).toContain(
      'ExecStart="/a b/node" "--env-file=/c/.env" "/b/backup.mts"',
    );
    expect(service).toContain('Environment="STAGING_BACKUP_DIR=/b"');
    expect(timer).toContain("Persistent=true");
  });
});

describe("the warning at the start of a session", () => {
  const warning = (dir: string) =>
    execFileSync(path.resolve(".claude/hooks/backup-age.sh"), {
      env: { ...process.env, STAGING_BACKUP_DIR: dir },
      encoding: "utf8",
    });

  it("comes only when the newest backup is older than two days", () => {
    expect(warning(path.join(root, "never-installed"))).toBe("");
    expect(warning(root)).toContain("more than two days old");

    const folder = path.join(root, "2026-12-01T12-00-00Z");
    mkdirSync(folder);
    expect(warning(root)).toBe("");

    const threeDaysAgo = Date.now() / 1000 - 3 * 24 * 60 * 60;
    utimesSync(folder, threeDaysAgo, threeDaysAgo);
    expect(warning(root)).toContain("more than two days old");
  });
});
