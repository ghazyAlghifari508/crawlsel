/**
 * Browser clipboard and file download helpers shared by extraction results and
 * template detail. Copy never throws at the call site; download helpers throw
 * only when the browser refuses to create the object URL.
 */

export async function copyText(value: string): Promise<boolean> {
  try {
    if (!navigator.clipboard?.writeText) return false;
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

export function downloadBlobFile(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  downloadBlobFile(filename, new Blob([content], { type: mimeType }));
}
