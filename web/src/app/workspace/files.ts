import { trainingUploads } from "./training";
import {
  ALLOWED_TYPES,
  putFile,
  deleteFile,
  safeFileName,
} from "@/lib/storage";
import { docFileName } from "@/lib/types";
import type { Store } from "@/lib/store/types";
import type { Session } from "@/lib/session";
import type { Row } from "./model";
import { termsUploads } from "./terms";
import { uuidPattern } from "./profile-sync";

const templates: Record<string, string> = {
  "Student Visiting Card": "visiting_card",
  "Student ID Card": "student_id_card",
  "Internship Offer Letter": "internship_offer",
  "Internship Completion Certificate": "internship_completion",
  "Training Completion Letter": "training_certificate",
  "Course Completion Certificate": "training_certificate",
  "Training Completion Certificate": "training_certificate",
  "Training Completion": "training_certificate",
  "Experience Letter": "experience_letter",
};
export function decode(data: string, name: string, photo: boolean) {
  const match = /^data:([\w.+/-]+);base64,([a-z0-9+/]+=*)$/i.exec(data);
  if (
    !match ||
    !Object.hasOwn(ALLOWED_TYPES, match[1]) ||
    (photo && !match[1].startsWith("image/"))
  )
    throw Error("Unsupported document type");
  const bytes = Buffer.from(match[2], "base64");
  if (!bytes.length || bytes.length > 1500000) throw Error("Document size");
  return new File([bytes], name, { type: match[1] });
}
export async function loadFiles(db: Store, user: Session, d: Row) {
  const student = user.role === "student";
  const filter = student ? { eq: { student_id: user.studentId! } } : {};
  const [docs, resumes] = await Promise.all([
    db.select<Row>("student_documents", filter),
    db.select<Row>("student_resumes", filter),
  ]);
  const students = new Map<string, Row>(d.students.map((s: Row) => [s.id, s]));
  const portal = new Map<string, Row>(d.portalItems.map((x: Row) => [x.id, x]));
  const native = new Map<string, Row>();
  for (const doc of docs.sort((a, b) =>
    String(a.uploaded_at || "").localeCompare(String(b.uploaded_at || "")),
  )) {
    const s = students.get(doc.student_id);
    if (
      !s ||
      !["photo", "id_proof", "resume", "certificate", "other"].includes(
        doc.kind,
      )
    )
      continue;
    const resume = resumes.find((r) => r.document_id === doc.id);
    const name = docFileName(doc.storage_path);
    const url = "/api/documents/" + doc.id;
    native.set(doc.id, doc);
    if (doc.kind === "photo" || doc.kind === "id_proof") {
      const key = doc.kind === "photo" ? "Profile photo" : "Government ID";
      (s.identityDocs ??= {})[key] = {
        id: doc.id,
        name,
        type: s.documentFields?.[doc.id]?.type || key,
        data: url,
        status: doc.verified ? "Verified" : "Pending",
        ...(doc.kind === "photo" ? { path: doc.storage_path } : {}),
      };
    } else {
      portal.set(doc.id, {
        ...portal.get(doc.id),
        ...(s.documentFields?.[doc.id] || {}),
        id: doc.id,
        sid: s.id,
        kind: doc.kind === "resume" ? "Resume" : "Document",
        filename: name,
        file: url,
        Date: doc.uploaded_at?.slice(0, 10),
        Status: doc.verified ? "Approved" : "Pending",
        ...(resume
          ? {
              "Resume name": resume.title,
              Domain: resume.domain,
              Version: resume.version,
            }
          : {}),
        ...(doc.kind === "resume"
          ? { Locked: (s.lockedResumes || []).includes(doc.id) }
          : {}),
      });
    }
  }
  for (const s of students.values()) delete s.lockedResumes;
  d.portalItems = [...portal.values()];
  const postedTerms: Row[] = d.termsImages || [];
  const issued = new Set(d.certificates.map((x: Row) => x.id));
  const existingMedia = new Set<string>(
    [...(d.basicVideos || []), ...(d.basicHistory || [])]
      .map((v) => v.mediaKey)
      .filter(Boolean),
  );
  return async (input: Row) => {
    const files: Row[] = [],
      uploads = trainingUploads(
        existingMedia,
        input,
        user.role === "admin" || user.role === "super_admin",
      );
    const terms = termsUploads(postedTerms, input.termsImages || [], user.name);
    input.termsImages = terms.list;
    uploads.push(...terms.uploads);
    const owners = new Map<string, Row>(
      input.students.map((s: Row) => [s.id, s]),
    );
    function upload(
      sid: string,
      id: string,
      kind: string,
      name: string,
      data: string,
      details: Row = {},
    ) {
      if (!uuidPattern.test(id) || native.has(id)) return;
      const file = decode(data, name, kind === "photo");
      // Native documents hold file metadata, while the client form adds a
      // document subtype and notes. Keep only these fields with the owner.
      const studentRow = owners.get(sid);
      if (studentRow && (kind === "id_proof" || kind === "other")) {
        const keys =
          kind === "id_proof" ? ["type"] : ["Document type", "Description"];
        const fields = Object.fromEntries(
          keys
            .filter((k) => typeof details[k] === "string")
            .map((k) => [k, details[k]]),
        );
        if (Object.keys(fields).length)
          (studentRow.documentFields ??= {})[id] = fields;
      }
      const path =
        sid + "/" + kind + "/" + Date.now() + "-" + safeFileName(name);
      files.push({
        action: "upload",
        student_id: sid,
        id,
        kind,
        path,
        title: details["Resume name"] || name,
        domain: details.Domain,
        version: details.Version,
      });
      uploads.push({ path, file });
    }
    for (const s of input.students) {
      if (!students.has(s.id)) continue;
      for (const k of ["Profile photo", "Government ID"]) {
        const doc = s.identityDocs?.[k];
        if (!doc) continue;
        const existing = native.get(doc.id);
        if (!existing && doc.data?.startsWith("data:"))
          upload(
            s.id,
            doc.id,
            k === "Profile photo" ? "photo" : "id_proof",
            doc.name,
            doc.data,
            doc,
          );
        if (
          existing &&
          !student &&
          !existing.verified &&
          doc.status === "Verified" &&
          existing.student_id === s.id
        )
          files.push({ action: "verify", id: doc.id, student_id: s.id });
      }
      delete s.identityDocs;
    }
    input.portalItems = input.portalItems.filter((x: Row) => {
      if (!students.has(x.sid) || !["Resume", "Document"].includes(x.kind))
        return true;
      const existing = native.get(x.id);
      if (existing) {
        if (
          !student &&
          !existing.verified &&
          x.Status === "Approved" &&
          existing.student_id === x.sid
        )
          files.push({ action: "verify", id: x.id, student_id: x.sid });
        return false;
      }
      // Removed since this page was opened.
      if (x.file?.startsWith("/api/documents/")) return false;
      if (!x.file?.startsWith("data:")) return true;
      upload(
        x.sid,
        x.id,
        x.kind === "Resume" ? "resume" : "other",
        x.filename,
        x.file,
        x,
      );
      return false;
    });
    if (!student) {
      for (const c of input.certificates) {
        if (
          issued.has(c.id) ||
          !students.has(c.sid) ||
          !Object.hasOwn(templates, c.Type) ||
          !uuidPattern.test(c.id)
        )
          continue;
        files.push({
          action: "issue",
          id: c.id,
          student_id: c.sid,
          serial: c.Number || "MV-CERT-" + c.id,
          template: templates[c.Type],
          actor: user.userId,
          data: { start: c.Start, end: c.End, workspace_type: c.Type },
        });
      }
    }
    const placed: string[] = [];
    const clean = async () =>
      Promise.allSettled(placed.map((path) => deleteFile(path)));
    try {
      for (const { path, file } of uploads) {
        await putFile(path, file);
        placed.push(path);
      }
    } catch (e) {
      await clean();
      throw e;
    }
    return { files, clean };
  };
}
