import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { briefId, createBrief, validateBriefInput } from "./brief";
import type { Brief } from "./brief";
import { briefFromForm } from "./form";
import { deskRoots } from "./paths";

const tempRoot = () => fs.mkdtemp(path.join(os.tmpdir(), "desk-brief-"));

test("rejects a story with no source and no topic", () => {
  assert.deepEqual(validateBriefInput({ kind: "story", context: "x" }, []), {
    error: "a story with no link, file or pasted text needs a topic: say what the story is about",
  });
});

test("accepts a story with a topic and no source", () => {
  const r = validateBriefInput({ kind: "story", working_title: "Why the rail strike matters", created_by: "sansan" }, []);
  assert.ok(!("error" in r));
  assert.deepEqual(r.urls, []);
  assert.equal(r.working_title, "Why the rail strike matters");
});

test("the phone form's topic box becomes the working title", async () => {
  const form = new FormData();
  form.set("kind", "story");
  form.set("topic", "  Why the rail strike matters ");
  const { input, files } = await briefFromForm(form);
  const valid = validateBriefInput(input, files);
  assert.ok(!("error" in valid));
  assert.equal(valid.working_title, "Why the rail strike matters");
});

test("accepts a spotlight with only a subject", () => {
  const r = validateBriefInput({ kind: "spotlight", subject: "Federico Faggin", created_by: "sansan" }, []);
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
      created_by: " sansan ",
      working_title: "  A title ",
      urls: ["  https://a.com ", "   "],
      texts: [{ value: " pasted " }, { value: "  " }],
    },
    []
  );
  assert.ok(!("error" in r));
  assert.equal(r.working_title, "A title");
  assert.equal(r.created_by, "sansan");
  assert.deepEqual(r.urls, ["https://a.com"]);
  assert.deepEqual(r.texts, [{ value: "pasted" }]);
});

test("forces a spotlight into features", async () => {
  const root = await tempRoot();
  const brief = await createBrief(
    root,
    { kind: "spotlight", vertical: "news", subject: "Federico Faggin", created_by: "sansan" },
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
    { kind: "story", urls: ["https://a.com"], context: "my view", created_by: "sansan", position_by: "sansan" },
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
    { kind: "story", urls: ["https://a.com"], texts: [{ value: "note", label: "n" }], created_by: "sansan" },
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
  const r = validateBriefInput({ kind: "story", created_by: "sansan" }, [{ name: "edge.pdf", data }]);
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
      { kind: "story", working_title: "clash", urls: ["https://a.com"], created_by: "sansan" },
      [],
      now,
      "abcd"
    ),
    (error: Error) => error.message.startsWith(`could not save brief ${id}:`)
  );
  const leftovers = (await fs.readdir(deskRoots(root).commissions)).filter((n) => n.startsWith(".tmp-"));
  assert.deepEqual(leftovers, []);
});

test("rejects a brief with no author or a blank one", () => {
  const message = "created_by is required: who is filing this brief";
  for (const created_by of [undefined, "", "   ", 5]) {
    assert.deepEqual(validateBriefInput({ kind: "story", urls: ["https://a.com"], created_by }, []), { error: message });
  }
});

test("rejects a blank or non-string position_by instead of treating it as null", () => {
  for (const position_by of ["", "  ", 5]) {
    assert.deepEqual(
      validateBriefInput({ kind: "story", urls: ["https://a.com"], created_by: "agent:x", position_by }, []),
      { error: "position_by must be a name or null" }
    );
  }
  const r = validateBriefInput({ kind: "story", urls: ["https://a.com"], created_by: "agent:x", position_by: null }, []);
  assert.ok(!("error" in r));
  assert.equal(r.position_by, null);
});

test("createBrief refuses a blank author rather than defaulting one", async () => {
  const root = await tempRoot();
  for (const created_by of [undefined, "", "  "]) {
    await assert.rejects(
      createBrief(root, { kind: "story", urls: ["https://a.com"], created_by }, []),
      /created_by is required: who is filing this brief/
    );
  }
  assert.deepEqual(await fs.readdir(root), []);
});

test("a phone form flows through validation and creation with his name on his own words", async () => {
  const root = await tempRoot();
  const filed = async (context: string): Promise<Brief> => {
    const form = new FormData();
    form.append("kind", "story");
    form.append("links", "https://a.com");
    form.append("context", context);
    const { input, files } = await briefFromForm(form);
    const valid = validateBriefInput(input, files);
    assert.ok(!("error" in valid));
    return createBrief(root, valid, files);
  };
  const withContext = await filed("my view");
  assert.equal(withContext.created_by, "sansan");
  assert.equal(withContext.position_by, "sansan");
  const without = await filed("");
  assert.equal(without.created_by, "sansan");
  assert.equal(without.position_by, null);
});

test("rejects an agent as position_by, whatever its case or padding", () => {
  for (const position_by of ["agent:claude", "  AGENT:x "]) {
    assert.deepEqual(
      validateBriefInput({ kind: "story", urls: ["https://a.com"], created_by: "agent:x", position_by }, []),
      { error: "position_by cannot be an agent: a position is the editor's own words or null" }
    );
  }
});

test("createBrief refuses an agent as position_by even past validation", async () => {
  const root = await tempRoot();
  await assert.rejects(
    createBrief(root, { kind: "story", urls: ["https://a.com"], created_by: "agent:x", position_by: "agent:x" }, []),
    /position_by cannot be an agent: a position is the editor's own words or null/
  );
});

test("an agent may file a brief", () => {
  const r = validateBriefInput({ kind: "story", urls: ["https://a.com"], created_by: "agent:x" }, []);
  assert.ok(!("error" in r));
});

test("collapses whitespace runs, newlines included, in working_title and subject", () => {
  const r = validateBriefInput(
    { kind: "spotlight", subject: " Ada \n  Lovelace ", working_title: "A\ttitle\n\nover  lines", created_by: "sansan" },
    []
  );
  assert.ok(!("error" in r));
  if ("error" in r) return;
  assert.equal(r.subject, "Ada Lovelace");
  assert.equal(r.working_title, "A title over lines");
});
