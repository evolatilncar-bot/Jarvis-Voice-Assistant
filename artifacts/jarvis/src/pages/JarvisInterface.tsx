import { useState, useEffect, useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useCreateOpenaiConversation,
  useGetOpenaiConversation,
  getGetOpenaiConversationQueryKey,
} from "@workspace/api-client-react";
import JarvisRings from "@/components/JarvisRings";
import MessageList from "@/components/MessageList";
import CommandInput from "@/components/CommandInput";

interface Message {
  id: number | string;
  role: string;
  content: string;
}

export default function JarvisInterface() {
  const queryClient = useQueryClient();
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [streamingContent, setStreamingContent] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [bootComplete, setBootComplete] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const createConversation = useCreateOpenaiConversation();

  const { data: conversation } = useGetOpenaiConversation(
    conversationId!,
    { query: { enabled: !!conversationId, queryKey: getGetOpenaiConversationQueryKey(conversationId!) } }
  );

  // Boot: restore or create conversation — localStorage for cross-session memory
  useEffect(() => {
    const stored = localStorage.getItem("jarvis_conv_id");
    if (stored) {
      setConversationId(Number(stored));
      setBootComplete(true);
      return;
    }
    createConversation.mutate(
      { data: { title: "J.A.R.V.I.S Session" } },
      {
        onSuccess: (conv) => {
          setConversationId(conv.id);
          localStorage.setItem("jarvis_conv_id", String(conv.id));
          setBootComplete(true);
        },
      }
    );
  }, []);

  // Sync messages from server
  useEffect(() => {
    if (conversation?.messages) {
      setMessages(
        conversation.messages.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
        }))
      );
    }
  }, [conversation]);

  const stopAudio = useCallback(() => {
    if (speakTimeoutRef.current) {
      clearTimeout(speakTimeoutRef.current);
      speakTimeoutRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  // Stream PCM16 audio from SSE and play via Web Audio API as chunks arrive
  const speakJarvis = useCallback(async (text: string) => {
    stopAudio();

    try {
      setIsSpeaking(true);

      const response = await fetch("/api/jarvis/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (!response.ok || !response.body) {
        setIsSpeaking(false);
        return;
      }

      // PCM16 at 24kHz — matches gpt-audio output
      const SAMPLE_RATE = 24000;
      const audioCtx = new AudioContext({ sampleRate: SAMPLE_RATE });
      audioCtxRef.current = audioCtx;
      let nextStartTime = audioCtx.currentTime + 0.05;

      const scheduleChunk = (base64: string) => {
        try {
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

          const samples = Math.floor(bytes.length / 2);
          if (samples === 0) return;

          const audioBuf = audioCtx.createBuffer(1, samples, SAMPLE_RATE);
          const channelData = audioBuf.getChannelData(0);
          const view = new DataView(bytes.buffer);
          for (let i = 0; i < samples; i++) {
            channelData[i] = view.getInt16(i * 2, true) / 32768;
          }

          const source = audioCtx.createBufferSource();
          source.buffer = audioBuf;
          source.connect(audioCtx.destination);

          // Keep scheduling contiguous, recover from gaps
          if (nextStartTime < audioCtx.currentTime + 0.02) {
            nextStartTime = audioCtx.currentTime + 0.05;
          }
          source.start(nextStartTime);
          nextStartTime += audioBuf.duration;
        } catch {
          // skip bad chunk
        }
      };

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.audio) scheduleChunk(data.audio);
            } catch {
              // skip parse errors
            }
          }
        }
      }

      // Wait for all scheduled audio to finish then clean up
      const remaining = Math.max(0, (nextStartTime - audioCtx.currentTime) * 1000) + 300;
      speakTimeoutRef.current = setTimeout(() => {
        if (audioCtxRef.current === audioCtx) {
          audioCtx.close().catch(() => {});
          audioCtxRef.current = null;
          setIsSpeaking(false);
        }
      }, remaining);

    } catch {
      setIsSpeaking(false);
    }
  }, [stopAudio]);

  const handleSend = useCallback(async (text: string) => {
    if (!conversationId || isProcessing) return;

    const userMsg: Message = { id: `u-${Date.now()}`, role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setIsProcessing(true);
    setStreamingContent("");
    stopAudio();

    abortRef.current = new AbortController();

    try {
      const response = await fetch(
        `/api/openai/conversations/${conversationId}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ content: text }),
          signal: abortRef.current.signal,
        }
      );

      if (!response.ok || !response.body) {
        throw new Error("Stream failed");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullResponse = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (line.startsWith("data: ")) {
            try {
              const data = JSON.parse(line.slice(6));
              if (data.content) {
                fullResponse += data.content;
                setStreamingContent(fullResponse);
              }
              if (data.done) {
                setStreamingContent("");
                setMessages((prev) => [
                  ...prev,
                  { id: `a-${Date.now()}`, role: "assistant", content: fullResponse },
                ]);
                setIsProcessing(false);

                queryClient.invalidateQueries({
                  queryKey: getGetOpenaiConversationQueryKey(conversationId),
                });

                // Start speaking immediately — streams audio as it's generated
                speakJarvis(fullResponse);
              }
            } catch {
              // ignore parse errors
            }
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name !== "AbortError") {
        setMessages((prev) => [
          ...prev,
          {
            id: `e-${Date.now()}`,
            role: "assistant",
            content: "I appear to be experiencing a technical difficulty, Sir. Please try again.",
          },
        ]);
      }
      setStreamingContent("");
      setIsProcessing(false);
    }
  }, [conversationId, isProcessing, queryClient, speakJarvis, stopAudio]);

  const systemStatus = isProcessing ? "PROCESSING" : isSpeaking ? "SPEAKING" : bootComplete ? "ONLINE" : "INITIALIZING";

  return (
    <div
      className="h-screen w-screen flex flex-col overflow-hidden relative"
      style={{ background: "#050505" }}
    >
      {/* Scan line */}
      <div className="scan-line" />

      {/* Grid overlay */}
      <div
        style={{
          position: "fixed", inset: 0, pointerEvents: "none", zIndex: 0,
          backgroundImage: `
            linear-gradient(hsl(187 100% 50% / 0.015) 1px, transparent 1px),
            linear-gradient(90deg, hsl(187 100% 50% / 0.015) 1px, transparent 1px)
          `,
          backgroundSize: "40px 40px",
        }}
      />

      {/* Header */}
      <header
        className="relative z-10 flex items-center justify-between px-6 py-3 shrink-0"
        style={{ borderBottom: "1px solid hsl(187 100% 50% / 0.12)" }}
      >
        <div className="flex items-center gap-4">
          <div
            className="text-[10px] tracking-widest"
            style={{ color: "hsl(187 100% 50% / 0.5)", fontFamily: "'Orbitron', sans-serif" }}
          >
            STARK INDUSTRIES
          </div>
          <div
            className="w-px h-4"
            style={{ background: "hsl(187 100% 50% / 0.2)" }}
          />
          <div
            className="text-[10px] tracking-widest"
            style={{ color: "hsl(187 100% 50% / 0.35)", fontFamily: "'Share Tech Mono', monospace" }}
            data-testid="text-status"
          >
            STATUS: <span style={{ color: "#00e5ff" }}>{systemStatus}</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {["SYS", "NET", "SEC"].map((label) => (
            <div key={label} className="flex items-center gap-1">
              <div
                className="w-1.5 h-1.5 rounded-full"
                style={{
                  background: "#00e5ff",
                  boxShadow: "0 0 6px #00e5ff",
                  animation: "pulse-glow 2s ease-in-out infinite",
                }}
              />
              <span
                className="text-[8px] tracking-widest"
                style={{ color: "hsl(187 100% 50% / 0.4)", fontFamily: "'Orbitron', sans-serif" }}
              >
                {label}
              </span>
            </div>
          ))}
        </div>
      </header>

      {/* Main content */}
      <div className="relative z-10 flex flex-col flex-1 overflow-hidden">
        {/* JARVIS Rings + status info */}
        <div className="flex flex-col items-center pt-6 pb-2 shrink-0">
          <JarvisRings
            isActive={isProcessing}
            isSpeaking={isSpeaking}
            size={280}
          />

          {/* Status dots */}
          <div className="flex items-center gap-6 mt-3">
            {[
              { label: "NEURAL LINK", active: bootComplete },
              { label: "VOICE SYN", active: isSpeaking },
              { label: "AI CORE", active: isProcessing },
            ].map((item) => (
              <div key={item.label} className="flex items-center gap-1.5">
                <div
                  className="w-1.5 h-1.5 rounded-full"
                  style={{
                    background: item.active ? "#00e5ff" : "hsl(187 100% 50% / 0.2)",
                    boxShadow: item.active ? "0 0 6px #00e5ff" : "none",
                    transition: "all 0.3s",
                  }}
                />
                <span
                  className="text-[8px] tracking-widest"
                  style={{
                    color: item.active ? "hsl(187 100% 50% / 0.7)" : "hsl(187 100% 50% / 0.25)",
                    fontFamily: "'Orbitron', sans-serif",
                    transition: "color 0.3s",
                  }}
                >
                  {item.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Divider */}
        <div
          className="mx-6 shrink-0"
          style={{
            height: "1px",
            background: "linear-gradient(to right, transparent, hsl(187 100% 50% / 0.2), transparent)",
          }}
        />

        {/* Messages or boot screen */}
        {!bootComplete ? (
          <div className="flex-1 flex items-center justify-center">
            <div
              className="text-center fade-in"
              style={{ fontFamily: "'Orbitron', sans-serif", color: "hsl(187 100% 50% / 0.5)" }}
            >
              <div className="text-xs tracking-widest mb-2">INITIALIZING SYSTEM</div>
              <div className="flex gap-2 justify-center">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="w-2 h-2 rounded-full"
                    style={{
                      background: "#00e5ff",
                      animation: `pulse-glow 1s ease-in-out infinite ${i * 0.3}s`,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        ) : messages.length === 0 && !streamingContent ? (
          <div className="flex-1 flex items-center justify-center">
            <div
              className="text-center fade-in px-8"
              style={{ fontFamily: "'Share Tech Mono', monospace", color: "hsl(187 100% 50% / 0.35)" }}
            >
              <p className="text-sm tracking-wide">
                Good day, Sir. All systems are operational.
              </p>
              <p className="text-xs mt-1 opacity-60">
                How may I be of assistance?
              </p>
            </div>
          </div>
        ) : (
          <MessageList messages={messages} streamingContent={streamingContent} />
        )}

        {/* Input */}
        <CommandInput onSend={handleSend} disabled={isProcessing || !bootComplete} />
      </div>
    </div>
  );
}
