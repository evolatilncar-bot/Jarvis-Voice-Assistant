import { Router } from "express";
import { textToSpeech } from "@workspace/integrations-openai-ai-server/audio";
import { JarvisSpeakBody } from "@workspace/api-zod";

const router = Router();

router.post("/speak", async (req, res) => {
  try {
    const body = JarvisSpeakBody.parse(req.body);
    const audioBuffer = await textToSpeech(body.text, "onyx", "mp3");
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audioBuffer.length);
    res.send(audioBuffer);
  } catch (err) {
    req.log.error({ err }, "Failed to synthesize speech");
    res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
