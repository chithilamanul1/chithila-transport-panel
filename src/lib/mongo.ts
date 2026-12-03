import { type Db, MongoClient } from "mongodb";

let clientPromise: Promise<MongoClient> | null = null;
let indexesInitialized = false;
let lastMongoError: string | null = null;

export function isMongoConfigured(): boolean {
  return Boolean(process.env.MONGODB_URI?.trim());
}

export function getLastMongoError(): string | null {
  return lastMongoError;
}

export async function getMongoDb(): Promise<Db | null> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) return null;

  try {
    if (!clientPromise) {
      const client = new MongoClient(uri, {
        maxPoolSize: 10,
        serverSelectionTimeoutMS: 5000,
      });
      clientPromise = client.connect().catch((err) => {
        clientPromise = null;
        lastMongoError = err instanceof Error ? err.message : String(err);
        throw err;
      });
    }

    const client = await clientPromise;
    lastMongoError = null;
    const dbName = process.env.MONGODB_DB?.trim() || "chithila_po";
    const db = client.db(dbName);

    if (!indexesInitialized) {
      indexesInitialized = true;
      await Promise.all([
        db.collection("users").createIndex({ username: 1 }, { unique: true }),
        db.collection("gmail_tokens").createIndex({ email: 1 }, { unique: true }),
        db.collection("po_requests").createIndex({ po_number: 1 }, { unique: true }),
        db.collection("po_requests").createIndex({ vehicle_no: 1 }),
        db.collection("po_documents").createIndex({ po_request_id: 1 }),
        db.collection("driver_daily_uploads").createIndex({ trip_date: -1 }),
        db.collection("driver_daily_uploads").createIndex({ vehicle_no: 1 }),
      ]).catch((err) => {
        console.warn("MongoDB index creation warning:", err);
      });
    }

    return db;
  } catch (err) {
    lastMongoError = err instanceof Error ? err.message : String(err);
    console.error("MongoDB connection failed:", lastMongoError);
    return null;
  }
}

export async function checkMongoHealth(): Promise<{
  configured: boolean;
  connected: boolean;
  error: string | null;
}> {
  if (!isMongoConfigured()) {
    return { configured: false, connected: false, error: null };
  }
  const db = await getMongoDb();
  if (!db) {
    return { configured: true, connected: false, error: lastMongoError };
  }
  try {
    await db.command({ ping: 1 });
    return { configured: true, connected: true, error: null };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
