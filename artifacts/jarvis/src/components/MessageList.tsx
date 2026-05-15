import { useEffect, useRef } from "react";

interface Message {
  id: number | string;
  role: string;
  content: string;
  isStreaming?: boolean;
}

interface MessageListProps {
  messages: Message[];
  streamingContent: string;
}

export default function MessageList({ messages, streamingContent }: MessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streamingContent]);

  return (
    <div
      className="flex-1 overflow-y-auto px-4 py-4 space-y-4"
      style={{ fontFamily: "'Share Tech Mono', monospace" }}
      data-testid="message-list"
    >
      {messages.map((msg, idx) => (
        <div
          key={msg.id}
          className={`flex ${msg.role === "user" ? "justify-end msg-in-right" : "justify-start msg-in-left"}`}
          data-testid={`message-${msg.id}`}
        >
          <div className={`max-w-[80%] ${msg.role === "user" ? "items-end" : "items-start"} flex flex-col gap-1`}>
            <span
              className="text-[9px] tracking-widest opacity-50"
              style={{ color: "#00e5ff", fontFamily: "'Orbitron', sans-serif" }}
            >
              {msg.role === "user" ? "YOU" : "J.A.R.V.I.S"}
            </span>
            <div
              className={`px-4 py-3 text-sm leading-relaxed ${
                msg.role === "user"
                  ? "text-right"
                  : "text-left"
              }`}
              style={{
                background: msg.role === "user"
                  ? "hsl(187 60% 8% / 0.8)"
                  : "hsl(187 80% 5% / 0.6)",
                border: msg.role === "user"
                  ? "1px solid hsl(187 100% 50% / 0.2)"
                  : "1px solid hsl(187 100% 50% / 0.35)",
                color: msg.role === "user"
                  ? "hsl(185 60% 70%)"
                  : "hsl(185 90% 85%)",
                boxShadow: msg.role === "assistant"
                  ? "0 0 12px hsl(187 100% 50% / 0.1), inset 0 0 20px hsl(187 100% 50% / 0.03)"
                  : "none",
              }}
            >
              {msg.content}
            </div>
          </div>
        </div>
      ))}

      {streamingContent && (
        <div className="flex justify-start msg-in-left">
          <div className="max-w-[80%] flex flex-col gap-1 items-start">
            <span
              className="text-[9px] tracking-widest opacity-50"
              style={{ color: "#00e5ff", fontFamily: "'Orbitron', sans-serif" }}
            >
              J.A.R.V.I.S
            </span>
            <div
              className="px-4 py-3 text-sm leading-relaxed"
              style={{
                background: "hsl(187 80% 5% / 0.6)",
                border: "1px solid hsl(187 100% 50% / 0.35)",
                color: "hsl(185 90% 85%)",
                boxShadow: "0 0 12px hsl(187 100% 50% / 0.1), inset 0 0 20px hsl(187 100% 50% / 0.03)",
              }}
            >
              {streamingContent}
              <span className="blink" style={{ color: "#00e5ff" }}>▋</span>
            </div>
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
