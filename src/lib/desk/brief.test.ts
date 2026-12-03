import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { briefId, createBrief, validateBriefInput } from "./brief";
import type { Brief } from "./brief";
import { deskRoots } from "./paths";

const tempRoot = () => fs.mkdtemp(path.join(os.tmpdir(), "desk-brief-"));

test("rejects a story with no source", () => {
  assert.deepEqual(validateBriefInput({ kind: "story", context: "x" }, []), {
    error: "a brief needs at least one link, file or pasted text",
  });
});

test("accepts a spotlight with only a subject", () => {
  const r = validateBriefInput({ kind: "spotlight", subject: "Federico Faggin" }, []);
  assert.ok(!("error" in r));
});

test("rejects a spotlight without a subject", () => {
  assert.deepEqual(validateBriefInput({ kind: "spotlight", urls: ["https://a.com"] }, []), {
    error: "a spotlight needs the person's name",
  });
});

test("rejects a link that is not http or https", () => {
  assert.deepEqual(validateBriefInput({ kind: "story", urls: ["file:///etc/passwd"] }, []), {
    error: "not a web link: file:///etc/passwd",
  });
});

test("rejects an upload whose name leaves the brief folder", () => {
  const r = validateBriefInput({ kind: "story" }, [{ name: "../../x.pdf", data: new Uint8Array(1) }]);
  assert.deepEqual(r, { error: "bad file name: ../../x.pdf" });
});

test("rejects an upload type the reader cannot open", () => {
  const r = validateBriefInput({ kind: "story" }, [{ name: "shot.png", data: new Uint8Array(1) }]);
  assert.deepEqual(r, { error: "unsupported file type: shot.png (accepted: .pdf .txt .md .docx)" });
});

test("rejects an upload over 25 MB", () => {
  const data = new Uint8Array(25 * 1024 * 1024 + 1);
  const r = validateBriefInput({ kind: "story" }, [{ name: "big.pdf", data }]);
  assert.deepEqual(r, { error: "file too large: big.pdf (limit 25 MB)" });
});

test("returns a trimmed brief and drops empty links and texts", () => {
  const r = validateBriefInput(
    {
      kind: "story",
      working_title: "  A title ",
      urls: ["  https://a.com ", "   "],
      texts: [{ value: " pasted " }, { value: "  " }],
    },
    []
  );
  assert.ok(!("error" in r));
  assert.equal(r.working_title, "A title");
  assert.deepEqual(r.urls, ["https://a.com"]);
  assert.deepEqual(r.texts, [{ value: "pasted" }]);
});

test("forces a spotlight into features", async () => {
  const root = await tempRoot();
  const brief = await createBrief(
    root,
    { kind: "spotlight", vertical: "news", subject: "Federico Faggin" },
    [],
    new Date("2026-12-02T14:03:11Z"),
    "a1b2"
  );
  assert.equal(brief.vertical, "features");
});

test("builds a dated, slugged id", () => {
  assert.equal(
    briefId("The Riemann hypothesis: what it means!", new Date("2026-12-02T14:03:11Z"), "a1b2"),
    "2026-12-02-the-riemann-hypothesis-what-it-means-a1b2"
  );
});

test("never puts 'spotlight' in an id", () => {
  const id = briefId("Spotlight on tech", new Date("2026-12-02T14:03:11Z"), "a1b2");
  assert.ok(!id.includes("spotlight"));
});

test("writes brief.json and files into inbox, leaving no temp folder", async () => {
  const root = await tempRoot();
  const data = new Uint8Array([1, 2, 3]);
  const brief = await createBrief(
    root,
    { kind: "story", urls: ["https://a.com"], context: "my view", position_by: "sansan" },
    [{ name: "p.pdf", data }],
    new Date("2026-12-02T14:03:11Z"),
    "a1b2"
  );

  const dir = path.join(root, "inbox", brief.id);
  const onDisk = JSON.parse(await fs.readFile(path.join(dir, "brief.json"), "utf8")) as Brief;
  assert.deepEqual(onDisk, brief);
  assert.deepEqual(new Uint8Array(await fs.readFile(path.join(dir, "files", "p.pdf"))), data);
  assert.deepEqual(brief.sources, [
    { type: "url", value: "https://a.com" },
    { type: "file", value: "files/p.pdf" },
  ]);
  assert.equal(brief.position_by, "sansan");
  assert.equal(brief.created_at, "2026-12-02T14:03:11.000Z");
  assert.ok((await fs.readdir(root)).every((entry) => !entry.startsWith(".tmp-")));
});

test("sets position_by to null when an agent sends no words of his", async () => {
  const root = await tempRoot();
  const brief = await createBrief(
    root,
    { kind: "story", urls: ["https://a.com"], created_by: "agent:intake", context: "" },
    [],
    new Date("2026-12-02T14:03:11Z"),
    "a1b2"
  );
  assert.equal(brief.position_by, null);
});

test("leaves position_by null when the caller does not set it, even with context", async () => {
  const root = await tempRoot();
  const brief = await createBrief(
    root,
    { kind: "story", urls: ["https://a.com"], created_by: "sansan", context: "some context" },
    [],
    new Date("2026-12-02T14:03:11Z"),
    "a1b2"
  );
  assert.equal(brief.position_by, null);
});

test("orders sources urls, then files, then texts", async () => {
  const root = await tempRoot();
  const brief = await createBrief(
    root,
    { kind: "story", urls: ["https://a.com"], texts: [{ value: "note", label: "n" }] },
    [{ name: "p.txt", data: new Uint8Array(1) }],
    new Date("2026-12-02T14:03:11Z"),
    "a1b2"
  );
  assert.deepEqual(
    brief.sources.map((s) => s.type),
    ["url", "file", "text"]
  );
});

test("deskRoots hangs the three folders off the outputs root", () => {
  assert.deepEqual(deskRoots("/x"), {
    commissions: "/x/commissions",
    questions: "/x/questions",
    researchDocs: "/x/research-docs",
  });
});

test("rejects two uploads whose names differ only by case", () => {
  const r = validateBriefInput({ kind: "story" }, [
    { name: "p.pdf", data: new Uint8Array(1) },
    { name: "P.PDF", data: new Uint8Array(1) },
  ]);
  assert.deepEqual(r, { error: "duplicate file name: P.PDF" });
});

test("rejects an upload named with an absolute path", () => {
  const r = validateBriefInput({ kind: "story" }, [{ name: "/etc/x.pdf", data: new Uint8Array(1) }]);
  assert.deepEqual(r, { error: "bad file name: /etc/x.pdf" });
});

test("rejects a hidden upload name", () => {
  const r = validateBriefInput({ kind: "story" }, [{ name: ".hidden.pdf", data: new Uint8Array(1) }]);
  assert.deepEqual(r, { error: "bad file name: .hidden.pdf" });
});

test("accepts an upload of exactly 25 MB", () => {
  const data = new Uint8Array(25 * 1024 * 1024);
  const r = validateBriefInput({ kind: "story" }, [{ name: "edge.pdf", data }]);
  assert.ok(!("error" in r));
});

test("createBrief removes its temp folder and explains when the final rename fails", async () => {
  const root = await tempRoot();
  const now = new Date("2026-12-02T10:00:00.000Z");
  const id = briefId("clash", now, "abcd");
  await fs.mkdir(path.join(deskRoots(root).commissions, "inbox", id), { recursive: true });
  await fs.writeFile(path.join(deskRoots(root).commissions, "inbox", id, "keep.txt"), "x");

  await assert.rejects(
    createBrief(
      deskRoots(root).commissions,
      { kind: "story", working_title: "clash", urls: ["https://a.com"] },
      [],
      now,
      "abcd"
    ),
    (error: Error) => error.message.startsWith(`could not save brief ${id}:`)
  );
  const leftovers = (await fs.readdir(deskRoots(root).commissions)).filter((n) => n.startsWith(".tmp-"));
  assert.deepEqual(leftovers, []);
});
