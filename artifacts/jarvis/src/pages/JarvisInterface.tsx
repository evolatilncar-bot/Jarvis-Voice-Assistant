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
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const createConversation = useCreateOpenaiConversation();

  const { data: conversation } = useGetOpenaiConversation(
    conversationId!,
    { query: { enabled: !!conversationId, queryKey: getGetOpenaiConversationQueryKey(conversationId!) } }
  );

  // Boot: create conversation
  useEffect(() => {
    const stored = sessionStorage.getItem("jarvis_conv_id");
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
          sessionStorage.setItem("jarvis_conv_id", String(conv.id));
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

  const speakJarvis = useCallback(async (text: string) => {
    try {
      setIsSpeaking(true);
      const response = await fetch("/api/jarvis/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) return;
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        URL.revokeObjectURL(url);
        setIsSpeaking(false);
        audioRef.current = null;
      };
      audio.onerror = () => {
        URL.revokeObjectURL(url);
        setIsSpeaking(false);
      };
      await audio.play();
    } catch {
      setIsSpeaking(false);
    }
  }, []);

  const handleSend = useCallback(async (text: string) => {
    if (!conversationId || isProcessing) return;

    const userMsg: Message = { id: `u-${Date.now()}`, role: "user", content: text };
    setMessages((prev) => [...prev, userMsg]);
    setIsProcessing(true);
    setStreamingContent("");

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
                const assistantMsg: Message = {
                  id: `a-${Date.now()}`,
                  role: "assistant",
                  content: fullResponse,
                };
                setMessages((prev) => [...prev, assistantMsg]);
                setIsProcessing(false);

                // Refresh from server
                queryClient.invalidateQueries({
                  queryKey: getGetOpenaiConversationQueryKey(conversationId),
                });

                // Speak the response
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
        const errMsg: Message = {
          id: `e-${Date.now()}`,
          role: "assistant",
          content: "I appear to be experiencing a technical difficulty, Sir. Please try again.",
        };
        setMessages((prev) => [...prev, errMsg]);
      }
      setStreamingContent("");
      setIsProcessing(false);
    }
  }, [conversationId, isProcessing, queryClient, speakJarvis]);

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
