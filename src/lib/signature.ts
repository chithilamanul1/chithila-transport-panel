import type { CompanySettings, PODocumentRecord, PORequestRecord } from "./types";
import { getDocTypeLabel } from "./types";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function splitNameTwoTone(name: string): { first: string; rest: string } {
  const parts = name.trim().split(/\s+/);
  if (parts.length <= 1) return { first: name, rest: "" };
  return { first: parts[0], rest: parts.slice(1).join(" ") };
}

export function buildReplyEmailContent(params: {
  po: PORequestRecord;
  settings: CompanySettings;
  documents?: PODocumentRecord[];
  customNote?: string;
  previewOrigin?: string;
  appOrigin?: string;
  logoCid?: string;
  subjectOverride?: string;
}): { subject: string; text: string; html: string } {
  const {
    po,
    settings,
    documents = [],
    customNote,
    previewOrigin,
    appOrigin,
    logoCid,
    subjectOverride,
  } = params;

  const origSubject = po.email_subject?.trim() || `CHITHILA PO REPORT - PO ${po.po_number}`;
  const defaultSubject = /^re:/i.test(origSubject) ? origSubject : `Re: ${origSubject}`;
  const subject = subjectOverride?.trim() ? subjectOverride.trim() : defaultSubject;

  const docSummaryList = Array.from(
    new Set(documents.map((d) => getDocTypeLabel(d.doc_type, d.custom_label)))
  );

  const noteLineText = customNote?.trim() ? `\nNote: ${customNote.trim()}\n` : "";
  const docListText =
    settings.include_doc_list_in_email && docSummaryList.length > 0
      ? `\nIncluded Documents: ${docSummaryList.join(", ")}\n`
      : "";

  const phones = [settings.phone_primary, settings.phone_secondary]
    .filter((p) => p && p.trim())
    .join(" | ");

  const text = [
    "Dear Team,",
    "",
    `Please find attached the supporting documents for PO ${po.po_number} (Vehicle No: ${po.vehicle_no || "N/A"}, Ref No: ${po.ref_no || "N/A"}${po.cusdec_no ? `, Cusdec No: ${po.cusdec_no}` : ""}).`,
    docListText.trim(),
    noteLineText.trim(),
    "",
    "Best Regards,",
    settings.signatory_name,
    `${settings.signatory_title} — ${settings.company_name}`,
    phones ? `Tel: ${phones}` : "",
    settings.company_email ? `Email: ${settings.company_email}` : "",
    settings.website_url ? `Web: ${settings.website_url}` : "",
    settings.office_address ? `Address: ${settings.office_address}` : "",
    "",
    `-- Sent automatically by ${settings.company_name} PO & Document System (${settings.website_url || "https://chithilatransport.lk"}) --`,
  ]
    .filter((line, idx, arr) => !(line === "" && arr[idx - 1] === ""))
    .join("\n");

  const accent = /^#[0-9a-fA-F]{3,8}$/.test(settings.accent_color || "")
    ? settings.accent_color
    : "#1d4ed8";

  const rawLogo = settings.logo_url?.trim() || "/images/chithila-logo.png";
  const baseOrigin =
    previewOrigin !== undefined
      ? previewOrigin
      : (
          appOrigin ||
          process.env.NEXT_PUBLIC_APP_URL ||
          "https://transport.seranex.lk"
        ).replace(/\/$/, "");
  const resolvedLogoUrl = logoCid
    ? `cid:${logoCid}`
    : rawLogo.startsWith("/")
      ? `${baseOrigin}${rawLogo}`
      : rawLogo;
  const { first: firstName, rest: lastName } = splitNameTwoTone(settings.signatory_name);

  const docBadgesHtml =
    settings.include_doc_list_in_email && docSummaryList.length > 0
      ? `<p style="margin:12px 0 0;font-size:13px;color:#334155;">
           <strong>Included Documents:</strong> ${escapeHtml(docSummaryList.join(" • "))}
         </p>`
      : "";

  const noteHtml = customNote?.trim()
    ? `<div style="margin:14px 0;padding:10px 14px;background:#f8fafc;border-left:3px solid ${accent};font-size:13px;color:#1e293b;">
         <strong>Note:</strong> ${escapeHtml(customNote.trim()).replace(/\n/g, "<br/>")}
       </div>`
    : "";

  const html = `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;font-family:Segoe UI,Arial,Helvetica,sans-serif;color:#0f172a;font-size:14px;line-height:1.55;">
  <div style="max-width:680px;">
    <p style="margin:0 0 12px;">Dear Team,</p>
    <p style="margin:0 0 12px;">
      Please find attached the supporting documents for <strong>PO ${escapeHtml(po.po_number)}</strong>
      (Vehicle No: <strong>${escapeHtml(po.vehicle_no || "N/A")}</strong>,
      Ref No: <strong>${escapeHtml(po.ref_no || "N/A")}</strong>${
        po.cusdec_no ? `, Cusdec No: <strong>${escapeHtml(po.cusdec_no)}</strong>` : ""
      }).
    </p>
    ${docBadgesHtml}
    ${noteHtml}
    <p style="margin:18px 0 14px;">Best Regards,</p>

    <!-- Corporate Horizontal Banner Signature -->
    <table cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:640px;background:#ffffff;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;font-family:Segoe UI,Arial,Helvetica,sans-serif;">
      <tr>
        <!-- Left Brand Panel -->
        <td style="width:220px;padding:18px 16px;text-align:center;vertical-align:middle;background:#f8fafc;border-right:4px solid ${accent};">
          <img src="${escapeHtml(resolvedLogoUrl)}" alt="${escapeHtml(settings.company_name)}" width="145" style="display:block;margin:0 auto 8px;max-width:145px;height:auto;" />
          <div style="font-size:12px;font-weight:700;color:#0f294d;letter-spacing:0.6px;text-transform:uppercase;">
            Transport Services
          </div>
        </td>

        <!-- Decorative Blue Divider Strip -->
        <td style="width:6px;background:linear-gradient(180deg,#0f294d 0%,${accent} 100%);padding:0;"></td>

        <!-- Right Details Panel -->
        <td style="padding:18px 20px;vertical-align:middle;background:#ffffff;">
          <div style="font-size:21px;font-weight:800;line-height:1.15;color:#0f294d;">
            ${escapeHtml(firstName)}${lastName ? ` <span style="color:${accent};">${escapeHtml(lastName)}</span>` : ""}
          </div>
          <div style="font-size:13px;font-weight:600;color:#475569;margin-top:3px;">
            ${escapeHtml(settings.signatory_title)} &bull; ${escapeHtml(settings.company_name)}
          </div>
          <div style="height:2px;background:#e2e8f0;margin:10px 0;"></div>

          <table cellpadding="0" cellspacing="0" border="0" style="font-size:12px;color:#334155;line-height:1.6;">
            ${
              settings.phone_primary
                ? `<tr>
                     <td style="padding:2px 8px 2px 0;vertical-align:top;font-weight:700;color:${accent};">TEL</td>
                     <td style="padding:2px 0;">${escapeHtml(settings.phone_primary)}</td>
                   </tr>`
                : ""
            }
            ${
              settings.phone_secondary
                ? `<tr>
                     <td style="padding:2px 8px 2px 0;vertical-align:top;font-weight:700;color:${accent};">ALT</td>
                     <td style="padding:2px 0;">${escapeHtml(settings.phone_secondary)}</td>
                   </tr>`
                : ""
            }
            ${
              settings.website_url
                ? `<tr>
                     <td style="padding:2px 8px 2px 0;vertical-align:top;font-weight:700;color:${accent};">WEB</td>
                     <td style="padding:2px 0;"><a href="${escapeHtml(settings.website_url)}" style="color:#0f294d;text-decoration:none;font-weight:600;">${escapeHtml(settings.website_url.replace(/^https?:\/\//, ""))}</a></td>
                   </tr>`
                : ""
            }
            ${
              settings.company_email
                ? `<tr>
                     <td style="padding:2px 8px 2px 0;vertical-align:top;font-weight:700;color:${accent};">MAIL</td>
                     <td style="padding:2px 0;"><a href="mailto:${escapeHtml(settings.company_email)}" style="color:#0f294d;text-decoration:none;">${escapeHtml(settings.company_email)}</a></td>
                   </tr>`
                : ""
            }
            ${
              settings.office_address
                ? `<tr>
                     <td style="padding:2px 8px 2px 0;vertical-align:top;font-weight:700;color:${accent};">ADDR</td>
                     <td style="padding:2px 0;">${escapeHtml(settings.office_address)}</td>
                   </tr>`
                : ""
            }
          </table>
        </td>
      </tr>
    </table>

    <div style="margin-top:10px;padding:8px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:11px;color:#64748b;">
      Dispatched automatically by <strong>${escapeHtml(settings.company_name)}</strong> PO &amp; Document Portal
      (${escapeHtml(settings.website_url || "https://chithilatransport.lk")}).
    </div>
  </div>
</body>
</html>`;

  return { subject, text, html };
}
