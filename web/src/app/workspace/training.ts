import type { Row } from "./model";
const uuidPattern =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;

const formats: Record<string, string> = {
  "application/pdf": "pdf",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
};
export function trainingPath(key: unknown) {
  if (typeof key !== "string") return "";
  const [uuid, ext, ...rest] = key.split(".");
  if (
    rest.length ||
    !uuidPattern.test(uuid) ||
    !Object.values(formats).includes(ext)
  )
    return "";
  return "training/" + key;
}

export function trainingUploads(
  existing: Set<string>,
  input: Row,
  admin: boolean,
) {
  const uploads: { path: string; file: File }[] = [];
  for (const video of [
    ...(input.basicVideos || []),
    ...(input.basicHistory || []),
  ]) {
    const key = video.mediaKey,
      data = video.mediaData;
    delete video.mediaData;
    if (!key && !data) continue;
    const path = trainingPath(key);
    if (!path) throw Error("Invalid training media key");
    if (existing.has(key)) continue;
    if (!admin || typeof data !== "string" || data.length > 7000000)
      throw Error("Missing or oversized training media");
    const match = /^data:([\w./-]+);base64,([A-Za-z0-9+/]+=*)$/.exec(data);
    if (
      !match ||
      !formats[match[1]] ||
      !key.endsWith("." + formats[match[1]]) ||
      (video.kind === "PDF") !== (match[1] === "application/pdf")
    )
      throw Error("Invalid training format");
    const bytes = Buffer.from(match[2], "base64");
    if (!bytes.length || bytes.length > 5 * 1024 * 1024)
      throw Error("Invalid file size");
    uploads.push({ path, file: new File([bytes], key, { type: match[1] }) });
    existing.add(key);
  }
  return uploads;
}
