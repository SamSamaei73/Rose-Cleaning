import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireSession } from "@/lib/server/auth";
import { supabaseAdmin } from "@/lib/server/supabase";
import {
  AppError,
  checkOrigin,
  dbError,
  fail,
  rateLimit,
} from "@/lib/server/http";
export const runtime = "nodejs";
const MAX = 5 * 1024 * 1024;
export async function POST(request: Request) {
  try {
    checkOrigin(request);
    const session = await requireSession(true);
    if (session.role !== "super_admin") throw new Error("FORBIDDEN");
    await rateLimit(request, `cleaner-document:${session.user.id}`, 20, 3600);
    if (Number(request.headers.get("content-length") || 0) > MAX + 65536)
      throw new AppError("Use a file up to 5 MB.", 413);
    const reader = request.body?.getReader();
    if (!reader) throw new AppError("Choose a file.");
    let size = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX + 65536) {
        await reader.cancel();
        throw new AppError("Use a file up to 5 MB.", 413);
      }
      chunks.push(value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": request.headers.get("content-type") || "" },
    }).formData();
    const cleanerId = z.uuid().parse(form.get("cleanerId")),
      label = z.string().trim().min(2).max(150).parse(form.get("label"));
    const file = form.get("file");
    if (!(file instanceof File) || !file.size || file.size > MAX)
      throw new AppError("Use a PDF or image up to 5 MB.");
    let bytes = Buffer.from(await file.arrayBuffer()),
      mime = "application/pdf";
    if (file.type === "application/pdf") {
      if (
        !/^%PDF-[12]\.\d/.test(bytes.subarray(0, 10).toString()) ||
        !bytes.subarray(-2048).toString().includes("%%EOF")
      )
        throw new AppError("This PDF could not be read.");
    } else {
      try {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
          throw new Error("format");
        const input = sharp(bytes, {
          limitInputPixels: 25_000_000,
          animated: false,
        });
        const meta = await input.metadata();
        if (!["jpeg", "png", "webp"].includes(meta.format || ""))
          throw new Error("format");
        bytes = await input.rotate().webp({ quality: 95 }).toBuffer();
        mime = "image/webp";
      } catch {
        throw new AppError("Use a valid PDF, JPEG, PNG or WebP file.");
      }
    }
    if (bytes.length > MAX)
      throw new AppError("The processed file exceeds 5 MB.", 413);
    const db = supabaseAdmin();
    const cleaner = await db
      .from("cleaners")
      .select("id")
      .eq("id", cleanerId)
      .is("archived_at", null)
      .maybeSingle();
    dbError(cleaner.error);
    if (!cleaner.data) throw new Error("NOT_FOUND");
    const id = randomUUID(),
      path = `${cleanerId}/${id}.${mime === "application/pdf" ? "pdf" : "webp"}`;
    const upload = await db.storage
      .from("cleaner-private")
      .upload(path, bytes, { contentType: mime, upsert: false });
    dbError(upload.error);
    const saved = await db.rpc("record_cleaner_document", {
      p_actor: session.user.id,
      p_id: id,
      p_cleaner: cleanerId,
      p_label: label,
      p_path: path,
      p_mime: mime,
      p_size: bytes.length,
    });
    if (saved.error) {
      await db.storage.from("cleaner-private").remove([path]);
      dbError(saved.error);
    }
    return Response.json({
      message: "Private document stored. No check is automatically certified.",
    });
  } catch (e) {
    return fail(e);
  }
}
export async function GET(request: Request) {
  try {
    const session = await requireSession(true);
    if (session.role !== "super_admin") throw new Error("FORBIDDEN");
    const id = z.uuid().parse(new URL(request.url).searchParams.get("id"));
    const db = supabaseAdmin();
    const row = await db
      .from("cleaner_documents")
      .select("object_path,mime_type")
      .eq("id", id)
      .maybeSingle();
    dbError(row.error);
    if (!row.data) throw new Error("NOT_FOUND");
    const file = await db.storage
      .from("cleaner-private")
      .download(row.data.object_path);
    dbError(file.error);
    if (!file.data) throw new Error("NOT_FOUND");
    return new Response(file.data, {
      headers: {
        "Content-Type": row.data.mime_type,
        "Content-Disposition": `attachment; filename="rose-document.${row.data.mime_type === "application/pdf" ? "pdf" : "webp"}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox",
      },
    });
  } catch (e) {
    return fail(e);
  }
}
