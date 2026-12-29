import { env } from "@/lib/env";

/** Google Drive opcional: solo si hay GOOGLE_* configurado y vigente. */
export const driveEnabled = () => {
  const e = env();
  return Boolean(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET && e.GOOGLE_REFRESH_TOKEN);
};

async function accessToken(): Promise<string> {
  const e = env();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: e.GOOGLE_CLIENT_ID!, client_secret: e.GOOGLE_CLIENT_SECRET!,
      refresh_token: e.GOOGLE_REFRESH_TOKEN!, grant_type: "refresh_token",
    }),
  });
  const j = (await res.json()) as { access_token?: string; error?: string };
  if (!j.access_token) throw new Error(`Google OAuth: ${j.error ?? res.status}`);
  return j.access_token;
}

/** Crea la carpeta del cliente (o reutiliza una con el mismo nombre) y sube el PDF. */
export async function uploadToDrive(folderName: string, fileName: string, pdf: Buffer): Promise<{ fileId: string; link?: string }> {
  const token = await accessToken();
  const auth = { Authorization: `Bearer ${token}` };
  const q = `mimeType='application/vnd.google-apps.folder' and name='${folderName.replace(/'/g, "\\'")}' and 'root' in parents and trashed=false`;
  const found = (await (await fetch(`https://www.googleapis.com/drive/v3/files?fields=files(id)&q=${encodeURIComponent(q)}`, { headers: auth })).json()) as { files?: { id: string }[] };
  let folderId = found.files?.[0]?.id;
  if (!folderId) {
    const f = await fetch("https://www.googleapis.com/drive/v3/files?fields=id", {
      method: "POST", headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ name: folderName, mimeType: "application/vnd.google-apps.folder", parents: ["root"] }),
    });
    folderId = ((await f.json()) as { id: string }).id;
  }
  const boundary = `b${Date.now()}`;
  const meta = JSON.stringify({ name: fileName, parents: [folderId] });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/pdf\r\n\r\n`),
    pdf, Buffer.from(`\r\n--${boundary}--`),
  ]);
  const up = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink", {
    method: "POST", headers: { ...auth, "Content-Type": `multipart/related; boundary=${boundary}` }, body,
  });
  const j = (await up.json()) as { id?: string; webViewLink?: string; error?: { message?: string } };
  if (!j.id) throw new Error(`Drive upload: ${j.error?.message ?? up.status}`);
  return { fileId: j.id, link: j.webViewLink };
}
