import { Router } from "express";
import { readFileSync } from "fs";
import { join } from "path";
import Anthropic from "@anthropic-ai/sdk";

const SKILL_TYPE_MAP: Record<string, string> = {
  render: "render",
  stylebuilder: "render",
  sketch: "sketch",
  tryonimage: "tryonimage",
  recolored: "recolored",
  quickedit: "quickedit",
  "agent-chat": "agent-chat",
};

export const summarizeRouter = Router();

summarizeRouter.post("/", async (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res
      .status(500)
      .json({ error: "ANTHROPIC_API_KEY is not configured on the server." });
    return;
  }

  const { items, type, feedbackBaseUrl } = req.body as {
    items: unknown;
    type: string;
    feedbackBaseUrl?: string;
  };

  const skillType = SKILL_TYPE_MAP[type];
  if (!skillType) {
    res.status(400).json({ error: `Unknown feedback type: ${type}` });
    return;
  }

  const prodItems = Array.isArray(items)
    ? items.filter(
        (i): i is Record<string, unknown> =>
          typeof i === "object" && i !== null && (i as { production?: unknown }).production === true,
      )
    : [];

  // Look for skill files relative to the frontend project
  const skillPath = join(
    process.cwd(),
    `../ai-feedback-insights/.claude/skills/ai-feedback-analysis-${skillType}/SKILL.md`,
  );

  let skillContent: string;
  try {
    skillContent = readFileSync(skillPath, "utf-8");
  } catch {
    res
      .status(500)
      .json({ error: `Skill file not found for type: ${skillType}` });
    return;
  }

  let systemPrompt = skillContent.replace(/^---[\s\S]*?---\n\n?/, "");

  if (feedbackBaseUrl) {
    systemPrompt += `\n\nWhen referencing specific feedback examples by ID, format them as markdown links: [id: FEEDBACK_ID](${feedbackBaseUrl}FEEDBACK_ID). This allows readers to click through to view the specific feedback.`;
  }

  const client = new Anthropic({ apiKey });

  try {
    const message = await client.messages.create({
      model: "claude-opus-4-5-20251101",
      max_tokens: 4096,
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: JSON.stringify(prodItems, null, 2),
        },
      ],
    });

    const content = message.content[0];
    if (content.type !== "text") {
      res
        .status(500)
        .json({ error: "Unexpected response type from Claude." });
      return;
    }

    res.json({ markdown: content.text });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    res.status(500).json({ error: `Claude API error: ${message}` });
  }
});
