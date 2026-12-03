import JSZip from "jszip";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addSubmissionLog,
  getPORequestByNumber,
  updatePOStatus,
  upsertPORequestFromEmail,
} from "@/lib/db";
import { saveStoredFile } from "@/lib/storage";

const MAX_ZIP_BYTES = 50 * 1024 * 1024;

export function extractPoNumbersFromFilename(filename: string): string[] {
  const base = filename.replace(/\.zip$/i, "");
  // Match 7 to 12 digit PO numbers across formats like "Po6530010674,Po6530010672", "Po no.6530010449", "PO6530011013"
  const matches = base.match(/\d{7,12}/g) || [];
  return Array.from(new Set(matches));
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const files = formData
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);
    const overridesRaw = String(formData.get("poOverrides") || "{}");
    let overrides: Record<string, string> = {};
    try {
      overrides = JSON.parse(overridesRaw) as Record<string, string>;
    } catch {
      overrides = {};
    }

    if (!files.length) {
      return NextResponse.json(
        { error: "Please select at least one .zip file to import." },
        { status: 400 }
      );
    }

    const results: Array<{
      fileName: string;
      poNumbers: string[];
      innerFileCount: number;
      status: "imported" | "updated_existing" | "error";
      error?: string;
    }> = [];

    const now = new Date().toISOString();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.name.toLowerCase().endsWith(".zip")) {
        results.push({
          fileName: file.name,
          poNumbers: [],
          innerFileCount: 0,
          status: "error",
          error: "Not a .zip file",
        });
        continue;
      }

      if (file.size > MAX_ZIP_BYTES) {
        results.push({
          fileName: file.name,
          poNumbers: [],
          innerFileCount: 0,
          status: "error",
          error: "Exceeds 50MB limit",
        });
        continue;
      }

      const overrideText = overrides[file.name] || overrides[String(i)] || "";
      const poNumbers = overrideText.trim()
        ? Array.from(
            new Set(
              overrideText
                .split(/[\s,;]+/)
                .map((s) => s.replace(/^po[\s.:#-]*/i, "").trim())
                .filter(Boolean)
            )
          )
        : extractPoNumbersFromFilename(file.name);

      if (poNumbers.length === 0) {
        results.push({
          fileName: file.name,
          poNumbers: [],
          innerFileCount: 0,
          status: "error",
          error: "Could not detect a PO number in filename",
        });
        continue;
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      let innerNames: string[] = [];
      try {
        const zip = await JSZip.loadAsync(buffer);
        innerNames = Object.values(zip.files)
          .filter((entry) => !entry.dir)
          .map((entry) => entry.name);
      } catch {
        results.push({
          fileName: file.name,
          poNumbers,
          innerFileCount: 0,
          status: "error",
          error: "Corrupt or unreadable ZIP archive",
        });
        continue;
      }

      const stored = await saveStoredFile({
        folder: "zips",
        poNumber: poNumbers.join("_"),
        fileName: file.name,
        buffer,
        contentType: "application/zip",
      });

      let hadExisting = false;

      for (const poNum of poNumbers) {
        let po = await getPORequestByNumber(poNum);
        if (po) {
          hadExisting = true;
        } else {
          const created = await upsertPORequestFromEmail({
            po_number: poNum,
            vendor: "CHITHILA TRANSPORT",
            ref_no: "",
            cusdec_no: "",
            cusdec_close_on: "",
            vehicle_no: "",
            container_no: "",
            vehicle_size: "",
            seal_no: "",
            mail_provider: "gmail",
            gmail_message_id: null,
            gmail_thread_id: null,
            rfc_message_id: null,
            email_subject: `Past PO Archive (${file.name})`,
            from_email: "",
            to_emails: [],
            cc_emails: [],
            email_received_at: now,
            is_reminder: false,
          });
          po = created.record;
        }

        await updatePOStatus(po.id, {
          status: "SUBMITTED",
          zip_url: stored.fileUrl,
          zip_filename: file.name,
          submitted_at: po.submitted_at || now,
          submitted_by: `${user.full_name} (Archive Import)`,
          notes:
            po.notes ||
            `Imported past ZIP (${innerNames.length} file(s): ${innerNames.slice(0, 5).join(", ")})`,
        });

        await addSubmissionLog({
          po_request_id: po.id,
          po_number: poNum,
          mail_provider: po.mail_provider,
          zip_filename: file.name,
          file_count: innerNames.length,
          file_names: innerNames,
          to_recipients: po.to_emails || [],
          cc_recipients: po.cc_emails || [],
          sent_message_id: `archive-import-${Date.now()}`,
          status: "SUCCESS",
          error_message: null,
          created_by: `${user.full_name} (Archive Import)`,
        });
      }

      results.push({
        fileName: file.name,
        poNumbers,
        innerFileCount: innerNames.length,
        status: hadExisting ? "updated_existing" : "imported",
      });
    }

    const importedCount = results.filter((r) => r.status !== "error").length;
    return NextResponse.json({
      ok: true,
      importedCount,
      totalFiles: files.length,
      results,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed importing ZIP archives" },
      { status: 500 }
    );
  }
}
