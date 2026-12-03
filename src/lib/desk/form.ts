import type { UploadedFile } from "./brief";

const text = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === "string" ? value.trim() : "";
};

export async function briefFromForm(
  form: FormData
): Promise<{ input: unknown; files: UploadedFile[] }> {
  const links = text(form, "links")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const pasted = text(form, "pasted");
  const subject = text(form, "subject");
  const topic = text(form, "topic");
  const context = text(form, "context");
  const vertical = text(form, "vertical");

  const files: UploadedFile[] = [];
  for (const entry of form.getAll("files")) {
    // Browsers send an empty, nameless file part when no file was chosen.
    if (typeof entry === "string" || entry.size === 0 || entry.name === "") continue;
    files.push({ name: entry.name, data: new Uint8Array(await entry.arrayBuffer()) });
  }

  return {
    input: {
      kind: form.get("kind"),
      subject: subject === "" ? undefined : subject,
      working_title: topic === "" ? undefined : topic,
      context: context === "" ? undefined : context,
      created_by: "sansan",
      position_by: context === "" ? null : "sansan",
      vertical: vertical === "" ? undefined : vertical,
      urls: links,
      texts: pasted === "" ? [] : [{ value: pasted, label: "Pasted text" }],
    },
    files,
  };
}
