import { env } from "@/lib/env";

/** Chat Completions con salida JSON. */
export async function chatJson(system: string, user: string, model = env().OPENAI_MODEL): Promise<unknown> {
  const key = env().OPENAI_API_KEY;
  if (!key) throw new Error("Falta OPENAI_API_KEY (Marcelo CRM necesita su propia key)");
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.7,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: user }],
    }),
  });
  const j = (await res.json()) as { choices?: { message?: { content?: string } }[]; error?: { message?: string } };
  if (!res.ok) throw new Error(`OpenAI ${res.status}: ${j.error?.message ?? "error"}`);
  return JSON.parse(j.choices?.[0]?.message?.content ?? "{}");
}
