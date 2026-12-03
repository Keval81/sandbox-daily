import { test } from "node:test";
import assert from "node:assert/strict";
import { briefFromForm } from "./form";

const formWith = (fields: Record<string, string>): FormData => {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  return form;
};

test("splits links on newlines, trims them and drops blank lines", async () => {
  const form = formWith({
    kind: "story",
    links: "  https://a.example/one \n\n\r\nhttps://b.example/two\n   \n",
  });
  const { input } = await briefFromForm(form);
  assert.deepEqual((input as { urls: string[] }).urls, [
    "https://a.example/one",
    "https://b.example/two",
  ]);
});

test("turns an empty vertical into undefined", async () => {
  const { input } = await briefFromForm(formWith({ kind: "story", vertical: "" }));
  assert.equal((input as { vertical?: string }).vertical, undefined);
});

test("keeps a chosen vertical", async () => {
  const { input } = await briefFromForm(formWith({ kind: "story", vertical: "tech" }));
  assert.equal((input as { vertical?: string }).vertical, "tech");
});

test("turns non-empty pasted text into one labelled text source", async () => {
  const { input } = await briefFromForm(formWith({ kind: "story", pasted: "  some words\n" }));
  assert.deepEqual((input as { texts: unknown[] }).texts, [
    { value: "some words", label: "Pasted text" },
  ]);
});

test("adds no text source when pasted text is blank", async () => {
  const { input } = await briefFromForm(formWith({ kind: "story", pasted: "   " }));
  assert.deepEqual((input as { texts: unknown[] }).texts, []);
});

test("passes kind, subject and context through", async () => {
  const { input } = await briefFromForm(
    formWith({ kind: "spotlight", subject: "Federico Faggin", context: "dig into the chip" })
  );
  assert.equal((input as { kind: string }).kind, "spotlight");
  assert.equal((input as { subject: string }).subject, "Federico Faggin");
  assert.equal((input as { context: string }).context, "dig into the chip");
});

test("turns uploaded files into named byte arrays", async () => {
  const form = formWith({ kind: "story" });
  form.append("files", new File(["hello"], "notes.txt", { type: "text/plain" }));
  const { files } = await briefFromForm(form);
  assert.equal(files.length, 1);
  assert.equal(files[0].name, "notes.txt");
  assert.equal(Buffer.from(files[0].data).toString("utf8"), "hello");
});

test("drops empty file inputs", async () => {
  const form = formWith({ kind: "story" });
  form.append("files", new File([], "", { type: "application/octet-stream" }));
  const { files } = await briefFromForm(form);
  assert.deepEqual(files, []);
});

test("ignores non-file values under the files field", async () => {
  const form = formWith({ kind: "story", files: "not a file" });
  const { files } = await briefFromForm(form);
  assert.deepEqual(files, []);
});

test("a form with context is filed by sansan and carries his position", async () => {
  const { input } = await briefFromForm(formWith({ kind: "story", context: "my view" }));
  const filed = input as { created_by?: string; position_by?: string | null };
  assert.equal(filed.created_by, "sansan");
  assert.equal(filed.position_by, "sansan");
});

test("a form without context carries no position", async () => {
  const { input } = await briefFromForm(formWith({ kind: "story", context: "  " }));
  const filed = input as { created_by?: string; position_by?: string | null };
  assert.equal(filed.created_by, "sansan");
  assert.equal(filed.position_by, null);
});
