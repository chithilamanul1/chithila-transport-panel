import JSZip from "jszip";

export interface ZipInputFile {
  name: string;
  buffer: Buffer;
}

export interface CreatedZipResult {
  filename: string;
  buffer: Buffer;
  includedFiles: string[];
}

/**
 * Bundles files in memory strictly named: `Po <PO_NUMBER>.zip`
 * (e.g. `Po 6530010525.zip`).
 */
export async function createPOZip(
  poNumber: string,
  files: ZipInputFile[]
): Promise<CreatedZipResult> {
  const cleanPo = poNumber.trim();
  if (!cleanPo) {
    throw new Error("PO number is required to build ZIP archive.");
  }
  if (!files.length) {
    throw new Error("At least one file is required to create the PO ZIP archive.");
  }

  const zip = new JSZip();
  const usedNames = new Map<string, number>();
  const includedFiles: string[] = [];

  for (const file of files) {
    const rawName = file.name.replace(/[\\/]/g, "_").trim() || "document.pdf";
    const count = usedNames.get(rawName.toLowerCase()) || 0;
    usedNames.set(rawName.toLowerCase(), count + 1);

    let finalName = rawName;
    if (count > 0) {
      const dotIdx = rawName.lastIndexOf(".");
      if (dotIdx > 0) {
        finalName = `${rawName.slice(0, dotIdx)} (${count})${rawName.slice(dotIdx)}`;
      } else {
        finalName = `${rawName} (${count})`;
      }
    }

    zip.file(finalName, file.buffer);
    includedFiles.push(finalName);
  }

  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });

  return {
    filename: `Po ${cleanPo}.zip`,
    buffer,
    includedFiles,
  };
}
