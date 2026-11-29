import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { requireSession } from "@/lib/server/auth";
import { getBooking } from "@/lib/server/repository";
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
    const session = await requireSession();
    await rateLimit(request, `upload:${session.user.id}`, 20, 3600);
    if (Number(request.headers.get("content-length") || 0) > MAX + 65536)
      throw new AppError("Choose an image smaller than 5 MB.", 413);
    const reader = request.body?.getReader();
    if (!reader) throw new AppError("Choose an image.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX + 65536) {
        await reader.cancel();
        throw new AppError("Choose an image smaller than 5 MB.", 413);
      }
      chunks.push(value);
    }
    const form = await new Response(Buffer.concat(chunks), {
      headers: { "Content-Type": request.headers.get("content-type") || "" },
    }).formData();
    const bookingId = z.uuid().parse(form.get("bookingId"));
    const { booking } = await getBooking(bookingId, session);
    if (booking.customer_id !== session.user.id) throw new Error("FORBIDDEN");
    const file = form.get("image");
    if (
      !(file instanceof File) ||
      !file.size ||
      file.size > MAX ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    )
      throw new AppError("Use a JPEG, PNG or WebP image up to 5 MB.");
    let image: Buffer;
    try {
      const input = sharp(Buffer.from(await file.arrayBuffer()), {
        limitInputPixels: 25_000_000,
        animated: false,
      });
      const metadata = await input.metadata();
      if (!["jpeg", "png", "webp"].includes(metadata.format || ""))
        throw new Error("format");
      image = await input
        .rotate()
        .resize({
          width: 2400,
          height: 2400,
          fit: "inside",
          withoutEnlargement: true,
        })
        .webp({ quality: 85 })
        .toBuffer();
    } catch {
      throw new AppError(
        "This image could not be read. Choose a valid JPEG, PNG or WebP.",
      );
    }
    if (image.length > MAX)
      throw new AppError("The image is too large after processing.", 413);
    const db = supabaseAdmin();
    const count = await db
      .from("private_attachments")
      .select("id", { count: "exact", head: true })
      .eq("booking_id", bookingId);
    dbError(count.error);
    if ((count.count ?? 0) >= 10)
      throw new AppError(
        "This booking already has 10 photos. Please contact Rose to share more.",
      );
    const id = randomUUID(),
      objectPath = `${session.user.id}/${bookingId}/${id}.webp`;
    const upload = await db.storage
      .from("booking-private")
      .upload(objectPath, image, { contentType: "image/webp", upsert: false });
    dbError(upload.error);
    const saved = await db.from("private_attachments").insert({
      id,
      booking_id: bookingId,
      customer_id: session.user.id,
      object_path: objectPath,
      mime_type: "image/webp",
      size_bytes: image.length,
    });
    if (saved.error) {
      await db.storage.from("booking-private").remove([objectPath]);
      dbError(saved.error);
    }
    return Response.json({ id, message: "Private photo saved." });
  } catch (error) {
    return fail(error);
  }
}
export async function GET(request: Request) {
  try {
    const session = await requireSession();
    const id = z.uuid().parse(new URL(request.url).searchParams.get("id"));
    const db = supabaseAdmin();
    let query = db
      .from("private_attachments")
      .select("object_path,mime_type")
      .eq("id", id);
    if (session.role === "customer")
      query = query.eq("customer_id", session.user.id);
    const row = await query.maybeSingle();
    dbError(row.error);
    if (!row.data) throw new Error("NOT_FOUND");
    const file = await db.storage
      .from("booking-private")
      .download(row.data.object_path);
    dbError(file.error);
    if (!file.data) throw new Error("NOT_FOUND");
    return new Response(file.data, {
      headers: {
        "Content-Type": row.data.mime_type,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
