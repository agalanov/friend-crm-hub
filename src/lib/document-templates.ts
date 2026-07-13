export type TemplateVars = Record<string, string | number | null | undefined>;

export function buildClientVars(client: {
  first_name: string;
  last_name?: string | null;
  phone?: string | null;
  email?: string | null;
  birth_date?: string | null;
  gender?: string | null;
}): TemplateVars {
  const today = new Date();
  return {
    first_name: client.first_name ?? "",
    last_name: client.last_name ?? "",
    full_name: `${client.first_name ?? ""} ${client.last_name ?? ""}`.trim(),
    phone: client.phone ?? "",
    email: client.email ?? "",
    birth_date: client.birth_date ?? "",
    gender: client.gender ?? "",
    today: today.toLocaleDateString("ru-RU"),
    today_iso: today.toISOString().slice(0, 10),
  };
}

export const AVAILABLE_VARS = [
  "first_name", "last_name", "full_name", "phone", "email",
  "birth_date", "gender", "today", "today_iso",
];

export function renderTemplate(body: string, vars: TemplateVars): string {
  return body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => {
    const v = vars[key];
    return v === undefined || v === null ? "" : String(v);
  });
}

export async function generatePdfFromHtml(html: string, filename: string): Promise<Blob> {
  const html2pdf = (await import("html2pdf.js")).default;
  const container = document.createElement("div");
  container.style.padding = "24px";
  container.style.fontFamily = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  container.style.fontSize = "14px";
  container.style.lineHeight = "1.5";
  container.style.color = "#111";
  container.style.width = "794px"; // A4 @ 96dpi
  container.innerHTML = html;
  document.body.appendChild(container);
  try {
    const worker = html2pdf()
      .from(container)
      .set({
        margin: [15, 15, 15, 15],
        filename,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
      });
    const blob: Blob = await worker.outputPdf("blob");
    return blob;
  } finally {
    container.remove();
  }
}

export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return escaped
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 10px 0;white-space:pre-wrap;">${p.replace(/\n/g, "<br/>")}</p>`)
    .join("");
}
