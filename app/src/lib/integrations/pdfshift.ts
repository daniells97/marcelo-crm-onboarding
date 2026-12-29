import { env } from "@/lib/env";

export async function htmlToPdf(html: string): Promise<Buffer> {
  const { PDFSHIFT_API_KEY: key, PDFSHIFT_BASIC_USER: user } = env();
  if (!key) throw new Error("Falta PDFSHIFT_API_KEY");
  const res = await fetch("https://api.pdfshift.io/v3/convert/pdf", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${user ?? "api"}:${key}`).toString("base64")}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ source: html, landscape: false, use_print: false, format: "800x1000px", margin: "0" }),
  });
  if (!res.ok) throw new Error(`PDFShift ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return Buffer.from(await res.arrayBuffer());
}
