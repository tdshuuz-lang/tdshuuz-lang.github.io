/* Filosfera AI serveri: sayt bilan Claude API o'rtasidagi vositachi.
   Javob NDJSON oqimi: {"t":"matn"} ... {"tamom":true} yoki {"xato":"kod"} */
import Anthropic from "@anthropic-ai/sdk";
import { DurableObject } from "cloudflare:workers";

const KO_RSATMA = "Siz «Filosfera» falsafa ilovasining yordamchisisiz. Faqat o'zbek tilida, aniq va qisqa javob bering. Falsafiy atamalarni tushuntiring. Turli maktablar qarashlarini adolatli taqdim eting; tortishmali masalada o'z hukmingizni majburlamang. Ishonchsiz ma'lumotni taxmin deb belgilang. Falsafa, fan tarixi va ta'limga aloqasi yo'q so'rovlarni xushmuomalalik bilan rad etib, falsafiy savolga taklif qiling. Javobingiz ovoz chiqarib o'qiladi: 3-6 ta sodda gap bilan, ro'yxat, jadval va maxsus belgilarsiz yozing.";

const ENG_KOP_XABAR = 11;
const SAVOL_UZUNLIGI = 1500;
const JAVOB_UZUNLIGI = 6000;

/* Kunlik chek: ochiq sayt orqali hisobdagi pul tugab qolmasin */
export class Hisob extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS hisob (kun TEXT, kim TEXT, soni INTEGER, PRIMARY KEY (kun, kim))");
  }
  ol(kim, jamiChek, kishiChek) {
    const sql = this.ctx.storage.sql, kun = new Date().toISOString().slice(0, 10);
    const soni = (k) => sql.exec("SELECT soni FROM hisob WHERE kun = ? AND kim = ?", kun, k).toArray()[0]?.soni ?? 0;
    sql.exec("DELETE FROM hisob WHERE kun <> ?", kun);
    if (soni("jami") >= jamiChek) return "kunlik_chek";
    if (soni(kim) >= kishiChek) return "kishi_chek";
    for (const k of ["jami", kim]) sql.exec("INSERT INTO hisob VALUES (?, ?, 1) ON CONFLICT (kun, kim) DO UPDATE SET soni = soni + 1", kun, k);
    return "";
  }
}

/* user/assistant navbat bilan, birinchi va oxirgisi user bo'lishi shart */
function xabarlarniTekshir(x) {
  if (!Array.isArray(x) || !x.length || x.length > ENG_KOP_XABAR || x.length % 2 === 0) return null;
  const q = [];
  for (let i = 0; i < x.length; i++) {
    const role = i % 2 ? "assistant" : "user", m = x[i];
    if (!m || m.role !== role || typeof m.content !== "string" || !m.content.trim()) return null;
    if (m.content.length > (role === "user" ? SAVOL_UZUNLIGI : JAVOB_UZUNLIGI)) return null;
    q.push({ role, content: m.content });
  }
  return q;
}

function xatoKodi(err) {
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) return "sozlama";
  if (err instanceof Anthropic.RateLimitError) return "band";
  if (err instanceof Anthropic.APIConnectionError) return "aloqa";
  if (err instanceof Anthropic.APIError) return err.status >= 500 ? "band" : "sozlama";
  return "aloqa";
}

export default {
  async fetch(req, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.RUXSAT_MANZIL,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin"
    };
    const rad = (status, xato) => Response.json({ xato }, { status, headers: cors });

    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method === "GET") return Response.json({ holat: env.ANTHROPIC_API_KEY ? "tayyor" : "kalit_yoq" }, { headers: cors });
    if (req.method !== "POST") return rad(405, "sorov");
    if (req.headers.get("Origin") !== env.RUXSAT_MANZIL) return rad(403, "manzil");
    if (!env.ANTHROPIC_API_KEY) return rad(503, "sozlama");

    const messages = xabarlarniTekshir((await req.json().catch(() => null))?.xabarlar);
    if (!messages) return rad(400, "sorov");

    const kim = "ip:" + (req.headers.get("CF-Connecting-IP") || "nomalum");
    const chek = await env.HISOB.get(env.HISOB.idFromName("asosiy")).ol(kim, Number(env.KUNLIK_JAMI), Number(env.KUNLIK_KISHI));
    if (chek) return rad(429, chek);

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, baseURL: env.ANTHROPIC_BASE_URL || undefined });
    /* Qisqa javoblar: past effort yetarli. max_tokens xarajat chegarasi (fikrlash ham shunga kiradi) */
    const oqim = client.beta.messages.stream({
      model: env.MODEL,
      max_tokens: 8000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: KO_RSATMA,
      messages
    });

    const enc = new TextEncoder();
    const body = new ReadableStream({
      async start(c) {
        const yoz = (o) => c.enqueue(enc.encode(JSON.stringify(o) + "\n"));
        try {
          for await (const e of oqim) {
            if (e.type === "content_block_delta" && e.delta.type === "text_delta") yoz({ t: e.delta.text });
          }
          const oxiri = await oqim.finalMessage();
          yoz(oxiri.stop_reason === "refusal" ? { xato: "rad" } : { tamom: true, kesildi: oxiri.stop_reason === "max_tokens" });
        } catch (err) {
          console.error("Claude API:", err?.status ?? "", err?.name, err?.message);
          try { yoz({ xato: xatoKodi(err) }); } catch { /* o'quvchi ketib qolgan */ }
        }
        try { c.close(); } catch { /* yopilgan */ }
      },
      cancel() { oqim.abort(); }
    });
    return new Response(body, { headers: { ...cors, "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
  }
};
