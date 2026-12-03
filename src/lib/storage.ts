import fs from "node:fs/promises";
import path from "node:path";
import { getSupabaseAdmin } from "./supabase";

function getDataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_DIR || "./data");
}

function getBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET || "po-zips";
}

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function saveStoredFile(params: {
  folder: "uploads" | "zips";
  poNumber: string;
  fileName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{ storagePath: string; fileUrl: string }> {
  const safePo = sanitizeSegment(params.poNumber);
  const safeName = params.fileName.replace(/[\\/]/g, "_");
  const uniquePrefix = params.folder === "zips" ? "" : `${Date.now()}-`;
  const storagePath = `${params.folder}/${safePo}/${uniquePrefix}${safeName}`;

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const bucket = getBucket();
    const { error } = await supabase.storage
      .from(bucket)
      .upload(storagePath, params.buffer, {
        contentType: params.contentType,
        upsert: true,
      });

    if (!error) {
      const { data: signedData } = await supabase.storage
        .from(bucket)
        .createSignedUrl(storagePath, 60 * 60 * 24 * 30);

      return {
        storagePath,
        fileUrl:
          signedData?.signedUrl ||
          `/api/files?path=${encodeURIComponent(storagePath)}`,
      };
    }
    console.warn("Supabase storage upload failed, falling back to local disk:", error.message);
  }

  const fullPath = path.join(/*turbopackIgnore: true*/ getDataDir(), storagePath);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);

  return {
    storagePath,
    fileUrl: `/api/files?path=${encodeURIComponent(storagePath)}`,
  };
}

export async function readStoredFile(storagePath: string): Promise<Buffer> {
  const normalized = path.normalize(storagePath).replace(/^(\.\.(\/|\\|$))+/, "");

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.storage
      .from(getBucket())
      .download(normalized.replace(/\\/g, "/"));

    if (!error && data) {
      const ab = await data.arrayBuffer();
      return Buffer.from(ab);
    }
  }

  const fullPath = path.join(/*turbopackIgnore: true*/ getDataDir(), normalized);
  return fs.readFile(fullPath);
}

export async function deleteStoredFile(storagePath: string): Promise<void> {
  const normalized = path.normalize(storagePath).replace(/^(\.\.(\/|\\|$))+/, "");

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.storage
      .from(getBucket())
      .remove([normalized.replace(/\\/g, "/")]);
  }

  const fullPath = path.join(/*turbopackIgnore: true*/ getDataDir(), normalized);
  await fs.unlink(fullPath).catch(() => undefined);
}
