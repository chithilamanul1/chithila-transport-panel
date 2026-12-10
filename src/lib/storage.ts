import fs from "node:fs/promises";
import path from "node:path";
import { GridFSBucket } from "mongodb";
import { getMongoDb } from "./mongo";
import { getPgPool, migratePgConstraints } from "./pg";
import { getSupabaseAdmin } from "./supabase";

const GRIDFS_BUCKET = "stored_files";

function getDataDir(): string {
  return path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_DIR || "./data");
}

function getBucket(): string {
  return process.env.SUPABASE_STORAGE_BUCKET || "po-zips";
}

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]/g, "_");
}

function normalizeStorageKey(storagePath: string): string {
  const posix = storagePath.replace(/\\/g, "/");
  return path.posix.normalize(posix).replace(/^(\.\.(\/|$))+/, "").replace(/^\/+/, "");
}

async function cacheFileLocally(storageKey: string, buffer: Buffer): Promise<void> {
  const fullPath = path.join(/*turbopackIgnore: true*/ getDataDir(), storageKey);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, buffer);
}

async function saveToMongoGridFs(storageKey: string, buffer: Buffer, contentType: string): Promise<boolean> {
  const db = await getMongoDb();
  if (!db) return false;

  const bucket = new GridFSBucket(db, { bucketName: GRIDFS_BUCKET });
  const existing = await bucket.find({ filename: storageKey }).toArray();
  for (const doc of existing) {
    await bucket.delete(doc._id).catch(() => undefined);
  }

  await new Promise<void>((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(storageKey, {
      metadata: { contentType, updatedAt: new Date().toISOString() },
    });
    uploadStream.once("finish", () => resolve());
    uploadStream.once("error", reject);
    uploadStream.end(buffer);
  });

  return true;
}

async function readFromMongoGridFs(storageKey: string): Promise<Buffer | null> {
  const db = await getMongoDb();
  if (!db) return null;

  const bucket = new GridFSBucket(db, { bucketName: GRIDFS_BUCKET });
  const files = await bucket
    .find({ filename: storageKey })
    .sort({ uploadDate: -1 })
    .limit(1)
    .toArray();
  if (files.length === 0) return null;

  const chunks: Buffer[] = [];
  const downloadStream = bucket.openDownloadStream(files[0]._id);
  for await (const chunk of downloadStream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

async function deleteFromMongoGridFs(storageKey: string): Promise<void> {
  const db = await getMongoDb();
  if (!db) return;

  const bucket = new GridFSBucket(db, { bucketName: GRIDFS_BUCKET });
  const files = await bucket.find({ filename: storageKey }).toArray();
  for (const doc of files) {
    await bucket.delete(doc._id).catch(() => undefined);
  }
}

async function saveToPgStorage(storageKey: string, buffer: Buffer, contentType: string): Promise<boolean> {
  const pgPool = getPgPool();
  if (!pgPool) return false;

  await migratePgConstraints(pgPool);
  await pgPool.query(
    `INSERT INTO stored_files (storage_path, content_type, data, updated_at)
     VALUES ($1, $2, $3, NOW())
     ON CONFLICT (storage_path)
     DO UPDATE SET content_type = EXCLUDED.content_type, data = EXCLUDED.data, updated_at = NOW()`,
    [storageKey, contentType, buffer]
  );
  return true;
}

async function readFromPgStorage(storageKey: string): Promise<Buffer | null> {
  const pgPool = getPgPool();
  if (!pgPool) return null;

  await migratePgConstraints(pgPool);
  const { rows } = await pgPool.query<{ data: Buffer | Uint8Array }>(
    `SELECT data FROM stored_files WHERE storage_path = $1 LIMIT 1`,
    [storageKey]
  );
  if (rows.length === 0 || !rows[0].data) return null;
  return Buffer.isBuffer(rows[0].data) ? rows[0].data : Buffer.from(rows[0].data);
}

async function deleteFromPgStorage(storageKey: string): Promise<void> {
  const pgPool = getPgPool();
  if (!pgPool) return;

  await migratePgConstraints(pgPool);
  await pgPool.query(`DELETE FROM stored_files WHERE storage_path = $1`, [storageKey]);
}

export type StorageFolder = "uploads" | "zips" | "passes" | "invoices";

export async function saveStoredFile(params: {
  folder: StorageFolder;
  poNumber?: string;
  fileName: string;
  buffer: Buffer;
  contentType: string;
}): Promise<{ storagePath: string; fileUrl: string }> {
  const safePo = sanitizeSegment(params.poNumber || "passes");
  const safeName = params.fileName.replace(/[\\/]/g, "_");
  const uniquePrefix = params.folder === "zips" ? "" : `${Date.now()}-`;
  const storagePath = `${params.folder}/${safePo}/${uniquePrefix}${safeName}`;
  let fileUrl = `/api/files?path=${encodeURIComponent(storagePath)}`;
  let persistedDurably = false;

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
      persistedDurably = true;
      const { data: signedData } = await supabase.storage
        .from(bucket)
        .createSignedUrl(storagePath, 60 * 60 * 24 * 30);

      if (signedData?.signedUrl) {
        fileUrl = signedData.signedUrl;
      }
    } else {
      console.warn("Supabase storage upload failed, using database/disk storage:", error.message);
    }
  }

  try {
    if (await saveToMongoGridFs(storagePath, params.buffer, params.contentType)) {
      persistedDurably = true;
    }
  } catch (err) {
    console.warn("Mongo GridFS save failed:", err instanceof Error ? err.message : String(err));
  }

  try {
    if (await saveToPgStorage(storagePath, params.buffer, params.contentType)) {
      persistedDurably = true;
    }
  } catch (err) {
    console.warn("PostgreSQL bytea storage save failed:", err instanceof Error ? err.message : String(err));
  }

  if (persistedDurably) {
    await cacheFileLocally(storagePath, params.buffer).catch(() => undefined);
  } else {
    await cacheFileLocally(storagePath, params.buffer);
  }

  return { storagePath, fileUrl };
}

export async function readStoredFile(storagePath: string): Promise<Buffer> {
  const normalized = normalizeStorageKey(storagePath);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.storage
      .from(getBucket())
      .download(normalized);

    if (!error && data) {
      const ab = await data.arrayBuffer();
      return Buffer.from(ab);
    }
  }

  const fullPath = path.join(/*turbopackIgnore: true*/ getDataDir(), normalized);
  try {
    return await fs.readFile(fullPath);
  } catch {
    // Cache miss on local container disk; fall back to persistent DB storage
  }

  const mongoBuffer = await readFromMongoGridFs(normalized).catch(() => null);
  if (mongoBuffer) {
    await cacheFileLocally(normalized, mongoBuffer).catch(() => undefined);
    return mongoBuffer;
  }

  const pgBuffer = await readFromPgStorage(normalized).catch(() => null);
  if (pgBuffer) {
    await cacheFileLocally(normalized, pgBuffer).catch(() => undefined);
    return pgBuffer;
  }

  throw new Error(`Stored file not found: ${normalized}`);
}

export async function deleteStoredFile(storagePath: string): Promise<void> {
  const normalized = normalizeStorageKey(storagePath);

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.storage
      .from(getBucket())
      .remove([normalized]);
  }

  await deleteFromMongoGridFs(normalized).catch(() => undefined);
  await deleteFromPgStorage(normalized).catch(() => undefined);

  const fullPath = path.join(/*turbopackIgnore: true*/ getDataDir(), normalized);
  await fs.unlink(fullPath).catch(() => undefined);
}
