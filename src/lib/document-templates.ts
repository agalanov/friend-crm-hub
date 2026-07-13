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
] as const;

export const VAR_DESCRIPTIONS: Record<string, string> = {
  first_name: "Имя клиента",
  last_name: "Фамилия клиента",
  full_name: "Полное имя (Имя Фамилия)",
  phone: "Телефон",
  email: "Email",
  birth_date: "Дата рождения",
  gender: "Пол",
  today: "Сегодняшняя дата (ДД.ММ.ГГГГ)",
  today_iso: "Сегодняшняя дата (ГГГГ-ММ-ДД)",
};

export function renderTemplate(body: string, vars: TemplateVars): string {
  return body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (_, key) => {
    const v = vars[key];
    return v === undefined || v === null ? "" : String(v);
  });
}

export type TemplateIssue = {
  kind: "unclosed" | "empty" | "invalid" | "unknown";
  message: string;
  line: number;
  column: number;
  snippet: string;
};

/**
 * Validate {{...}} syntax in a template body.
 * Detects: unclosed `{{`, empty `{{}}`, invalid identifiers, unknown variables.
 */
export function validateTemplate(body: string, knownVars: readonly string[] = AVAILABLE_VARS): TemplateIssue[] {
  const issues: TemplateIssue[] = [];
  const known = new Set(knownVars);

  const posToLineCol = (pos: number) => {
    const before = body.slice(0, pos);
    const lines = before.split("\n");
    return { line: lines.length, column: lines[lines.length - 1].length + 1 };
  };

  const openRe = /\{\{/g;
  let m: RegExpExecArray | null;
  while ((m = openRe.exec(body)) !== null) {
    const start = m.index;
    const closeIdx = body.indexOf("}}", start + 2);
    const { line, column } = posToLineCol(start);
    if (closeIdx === -1) {
      issues.push({
        kind: "unclosed",
        message: "Не закрытый тег: отсутствует `}}`",
        line, column,
        snippet: body.slice(start, Math.min(body.length, start + 20)),
      });
      break;
    }
    const inner = body.slice(start + 2, closeIdx);
    const key = inner.trim();
    const snippet = `{{${inner}}}`;
    if (key === "") {
      issues.push({ kind: "empty", message: "Пустая переменная `{{}}`", line, column, snippet });
    } else if (!/^[A-Za-z_][\w.]*$/.test(key)) {
      issues.push({ kind: "invalid", message: `Недопустимое имя переменной: \`${key}\``, line, column, snippet });
    } else if (!known.has(key)) {
      issues.push({ kind: "unknown", message: `Неизвестная переменная: \`${key}\``, line, column, snippet });
    }
    openRe.lastIndex = closeIdx + 2;
  }

  // Detect stray `}}` without an opening `{{` before it
  const closeRe = /\}\}/g;
  let c: RegExpExecArray | null;
  const openPositions: number[] = [];
  const oRe = /\{\{/g;
  let o: RegExpExecArray | null;
  while ((o = oRe.exec(body)) !== null) openPositions.push(o.index);
  while ((c = closeRe.exec(body)) !== null) {
    const before = openPositions.filter((p) => p < c!.index).length;
    const closesBefore = (body.slice(0, c.index).match(/\}\}/g) ?? []).length;
    if (closesBefore >= before) {
      const { line, column } = posToLineCol(c.index);
      issues.push({
        kind: "invalid",
        message: "Лишние закрывающие скобки `}}` без открытия",
        line, column,
        snippet: body.slice(Math.max(0, c.index - 5), c.index + 2),
      });
      break;
    }
  }

  return issues;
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
