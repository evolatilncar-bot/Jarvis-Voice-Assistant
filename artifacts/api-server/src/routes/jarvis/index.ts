import { Router } from "express";
import {
  textToSpeechStream,
  speechToText,
  convertToWav,
  openai,
} from "@workspace/integrations-openai-ai-server/audio";
import { JarvisSpeakBody, JarvisTranscribeBody } from "@workspace/api-zod";

const router = Router();

// Web: SSE PCM16 streaming for web client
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

// Mobile (POST): full MP3 buffer — kept for backwards compatibility
router.post("/speak-file", async (req, res) => {
  try {
    const body = JarvisSpeakBody.parse(req.body);
    const text = body.text;

    const mp3Response = await openai.audio.speech.create({
      model: "tts-1",
      voice: "onyx",
      input: text,
      response_format: "mp3",
    });

    const audioBuffer = Buffer.from(await mp3Response.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audioBuffer.length.toString());
    res.setHeader("Cache-Control", "no-cache");
    res.end(audioBuffer);
  } catch (err) {
    req.log.error({ err }, "Failed to synthesize speech file (POST)");
    if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
  }
});

// Mobile (GET): text as query param — expo-av can load this URL directly
router.get("/speak-file", async (req, res) => {
  try {
    const text = req.query["text"] as string | undefined;
    if (!text?.trim()) {
      return res.status(400).json({ error: "Missing text query parameter" });
    }

    const mp3Response = await openai.audio.speech.create({
      model: "tts-1",
      voice: "onyx",
      input: text,
      response_format: "mp3",
    });

    const audioBuffer = Buffer.from(await mp3Response.arrayBuffer());
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", audioBuffer.length.toString());
    res.setHeader("Cache-Control", "no-cache");
    res.end(audioBuffer);
  } catch (err) {
    req.log.error({ err }, "Failed to synthesize speech file (GET)");
    if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
  }
});

// Transcription: base64 audio → text
router.post("/transcribe", async (req, res) => {
  try {
    const body = JarvisTranscribeBody.parse(req.body);
    const audioBuffer = Buffer.from(body.audio, "base64");

    // convertToWav handles m4a, mp4, and other mobile formats via ffmpeg
    const wavBuffer = await convertToWav(audioBuffer);
    const text = await speechToText(wavBuffer, "wav");

    res.json({ text });
  } catch (err) {
    req.log.error({ err }, "Failed to transcribe audio");
    if (!res.headersSent) res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
