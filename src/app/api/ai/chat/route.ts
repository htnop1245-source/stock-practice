import { apiError, BadRequest, readBody, stockCode } from "@/lib/api";
import { requireApiUser } from "@/lib/auth/session";
import { answerStockQuestion } from "@/lib/ai/features";
import type { ChatTurn } from "@/lib/ai/providers";

// AI 問答（使用使用者自己的 AI API key）
// POST { code, messages: [{ role: "user" | "assistant", content }] } → { text, model }

export async function POST(request: Request) {
  const user = await requireApiUser();
  if (user instanceof Response) return user;
  try {
    const body = await readBody(request);
    const code = stockCode(body.code);
    if (!Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 40) {
      throw new BadRequest("messages 格式錯誤");
    }
    const messages: ChatTurn[] = body.messages.map((m) => {
      const role = (m as { role?: unknown })?.role;
      const content = (m as { content?: unknown })?.content;
      if ((role !== "user" && role !== "assistant") || typeof content !== "string" || !content.trim()) {
        throw new BadRequest("messages 格式錯誤");
      }
      if (role === "user" && content.length > 500) throw new BadRequest("問題請在 500 字以內");
      return { role, content: content.slice(0, 4000) };
    });
    return Response.json(await answerStockQuestion(user.id, code, messages));
  } catch (error) {
    return apiError(error, "ai/chat");
  }
}
