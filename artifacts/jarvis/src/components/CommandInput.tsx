import { useState, useRef } from "react";

interface CommandInputProps {
  onSend: (text: string) => void;
  disabled: boolean;
}

export default function CommandInput({ onSend, disabled }: CommandInputProps) {
  const [value, setValue] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const handleSubmit = () => {
    const trimmed = value.trim();
    if (!trimmed || disabled) return;
    onSend(trimmed);
    setValue("");
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div
      className="px-4 py-4 relative"
      style={{ borderTop: "1px solid hsl(187 100% 50% / 0.15)" }}
    >
      {/* HUD corners on input container */}
      <div className="relative">
        <div className="hud-corner hud-corner-tl" />
        <div className="hud-corner hud-corner-tr" />
        <div className="hud-corner hud-corner-bl" />
        <div className="hud-corner hud-corner-br" />

        <div className="flex gap-3 items-center px-3 py-1">
          <span
            className="text-[10px] tracking-widest shrink-0"
            style={{ color: "hsl(187 100% 50% / 0.5)", fontFamily: "'Orbitron', sans-serif" }}
          >
            CMD
          </span>
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={disabled ? "Processing command..." : "Awaiting your command, Sir..."}
            data-testid="input-command"
            style={{
              flex: 1,
              background: "transparent",
              border: "none",
              outline: "none",
              color: disabled ? "hsl(187 30% 45%)" : "hsl(185 90% 85%)",
              fontFamily: "'Share Tech Mono', monospace",
              fontSize: "14px",
              letterSpacing: "0.05em",
            }}
          />
          <button
            onClick={handleSubmit}
            disabled={disabled || !value.trim()}
            data-testid="button-send"
            style={{
              background: "transparent",
              border: "1px solid hsl(187 100% 50% / 0.4)",
              color: disabled || !value.trim() ? "hsl(187 30% 35%)" : "#00e5ff",
              padding: "6px 16px",
              fontFamily: "'Orbitron', sans-serif",
              fontSize: "10px",
              letterSpacing: "0.15em",
              cursor: disabled || !value.trim() ? "not-allowed" : "pointer",
              transition: "all 0.2s",
              boxShadow: !disabled && value.trim() ? "0 0 8px hsl(187 100% 50% / 0.2)" : "none",
            }}
          >
            SEND
          </button>
        </div>
      </div>
    </div>
  );
}
