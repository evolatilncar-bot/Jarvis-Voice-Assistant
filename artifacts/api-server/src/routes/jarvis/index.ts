import { Router } from "express";
import { textToSpeechStream } from "@workspace/integrations-openai-ai-server/audio";
import { JarvisSpeakBody } from "@workspace/api-zod";

const router = Router();

router.post("/speak", async (req, res) => {
  try {
    const body = JarvisSpeakBody.parse(req.body);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");

    const stream = await textToSpeechStream(body.text, "onyx");
    for await (const base64Chunk of stream) {
      res.write(`data: ${JSON.stringify({ audio: base64Chunk })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (err) {
    req.log.error({ err }, "Failed to synthesize speech");
    if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
