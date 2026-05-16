import AsyncStorage from "@react-native-async-storage/async-storage";
import { Feather } from "@expo/vector-icons";
import { Audio } from "expo-av";
import * as Haptics from "expo-haptics";
import { fetch } from "expo/fetch";
import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
}

const CONVERSATION_KEY = "jarvis_mobile_conversation_id";

/** Read a local file URI as base64 using XHR + FileReader (no expo-file-system needed) */
async function localUriToBase64(uri: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", uri);
    xhr.responseType = "blob";
    xhr.onload = () => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = reader.result as string;
        // result is "data:<mime>;base64,<data>"
        resolve(result.split(",")[1] ?? "");
      };
      reader.onerror = reject;
      reader.readAsDataURL(xhr.response);
    };
    xhr.onerror = reject;
    xhr.send();
  });
}

export default function JarvisScreen() {
  const insets = useSafeAreaInsets();

  const [messages, setMessages] = useState<Message[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [textInput, setTextInput] = useState("");
  const [statusText, setStatusText] = useState("Initializing...");

  const recordingRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const conversationIdRef = useRef<number | null>(null);

  const rotation1 = useSharedValue(0);
  const rotation2 = useSharedValue(0);
  const rotation3 = useSharedValue(0);
  const micScale = useSharedValue(1);
  const micGlow = useSharedValue(0);

  const baseUrl = process.env.EXPO_PUBLIC_DOMAIN
    ? `https://${process.env.EXPO_PUBLIC_DOMAIN}`
    : "";

  useEffect(() => {
    rotation1.value = withRepeat(
      withTiming(360, { duration: 8000, easing: Easing.linear }),
      -1,
      false
    );
    rotation2.value = withRepeat(
      withTiming(-360, { duration: 13000, easing: Easing.linear }),
      -1,
      false
    );
    rotation3.value = withRepeat(
      withTiming(360, { duration: 19000, easing: Easing.linear }),
      -1,
      false
    );
  }, []);

  useEffect(() => {
    initConversation();
    return () => {
      soundRef.current?.unloadAsync();
    };
  }, []);

  const initConversation = async () => {
    try {
      const stored = await AsyncStorage.getItem(CONVERSATION_KEY);
      if (stored) {
        const id = parseInt(stored, 10);
        conversationIdRef.current = id;
        const res = await fetch(`${baseUrl}/api/openai/conversations/${id}`);
        if (res.ok) {
          const data = (await res.json()) as {
            messages?: Array<{ id: number; role: string; content: string }>;
          };
          const msgs: Message[] = (data.messages ?? []).map((m) => ({
            id: String(m.id),
            role: m.role as "user" | "assistant",
            content: m.content,
          }));
          setMessages(msgs.reverse());
        }
      } else {
        const res = await fetch(`${baseUrl}/api/openai/conversations`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: "J.A.R.V.I.S Mobile Session" }),
        });
        const conv = (await res.json()) as { id: number };
        conversationIdRef.current = conv.id;
        await AsyncStorage.setItem(CONVERSATION_KEY, String(conv.id));
      }
      setStatusText("Online");
    } catch {
      setStatusText("Connection error");
    }
  };

  const ring1Style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation1.value}deg` }],
  }));
  const ring2Style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation2.value}deg` }],
  }));
  const ring3Style = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation3.value}deg` }],
  }));
  const micAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: micScale.value }],
    opacity: interpolate(micGlow.value, [0, 1], [1, 0.85]),
  }));

  /** Play TTS by pointing expo-av directly at the GET endpoint URL */
  const speakResponse = async (text: string) => {
    try {
      await soundRef.current?.unloadAsync();
      soundRef.current = null;
      setIsSpeaking(true);
      setStatusText("Speaking...");

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
      });

      const audioUrl = `${baseUrl}/api/jarvis/speak-file?text=${encodeURIComponent(text)}`;
      const { sound } = await Audio.Sound.createAsync({ uri: audioUrl });
      soundRef.current = sound;
      await sound.playAsync();

      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) {
          setIsSpeaking(false);
          setStatusText("Online");
          sound.unloadAsync();
          soundRef.current = null;
        }
      });
    } catch {
      setIsSpeaking(false);
      setStatusText("Online");
    }
  };

  const sendMessage = useCallback(
    async (content: string) => {
      const convId = conversationIdRef.current;
      if (!convId || !content.trim()) return;

      const userMsg: Message = {
        id: Date.now().toString(),
        role: "user",
        content: content.trim(),
      };
      setMessages((prev) => [userMsg, ...prev]);
      setTextInput("");
      setIsStreaming(true);
      setStatusText("Processing...");

      const assistantId = Date.now().toString() + "_a";
      let fullResponse = "";

      try {
        const response = await fetch(
          `${baseUrl}/api/openai/conversations/${convId}/messages`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content: content.trim() }),
          }
        );

        const reader = response.body!.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        setMessages((prev) => [
          { id: assistantId, role: "assistant", content: "" },
          ...prev,
        ]);

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";

          for (const line of lines) {
            if (!line.startsWith("data: ")) continue;
            const raw = line.slice(6).trim();
            if (!raw) continue;
            try {
              const parsed = JSON.parse(raw) as {
                text?: string;
                done?: boolean;
              };
              if (parsed.text) {
                fullResponse += parsed.text;
                const snap = fullResponse;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, content: snap } : m
                  )
                );
              }
            } catch {}
          }
        }
      } catch {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content:
                    "I apologize, Sir. I encountered a connection error.",
                }
              : m
          )
        );
      }

      setIsStreaming(false);

      if (fullResponse) {
        await speakResponse(fullResponse);
      } else {
        setStatusText("Online");
      }
    },
    [baseUrl]
  );

  const startRecording = async () => {
    try {
      const { granted } = await Audio.requestPermissionsAsync();
      if (!granted) {
        setStatusText("Microphone access denied");
        return;
      }
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });
      const { recording } = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY
      );
      recordingRef.current = recording;
      setIsRecording(true);
      setStatusText("Listening...");
      micScale.value = withRepeat(
        withTiming(1.18, {
          duration: 550,
          easing: Easing.inOut(Easing.sin),
        }),
        -1,
        true
      );
      micGlow.value = withTiming(1, { duration: 250 });
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch {
      setStatusText("Recording failed");
    }
  };

  const stopRecording = async () => {
    if (!recordingRef.current) return;
    micScale.value = withTiming(1, { duration: 200 });
    micGlow.value = withTiming(0, { duration: 200 });
    setIsRecording(false);
    setIsProcessing(true);
    setStatusText("Transcribing...");

    try {
      await recordingRef.current.stopAndUnloadAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
      const uri = recordingRef.current.getURI();
      recordingRef.current = null;

      if (!uri) {
        setIsProcessing(false);
        setStatusText("Online");
        return;
      }

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      const ext = uri.split(".").pop() ?? "m4a";
      // Read file as base64 using XHR + FileReader (no expo-file-system needed)
      const base64 = await localUriToBase64(uri);

      const res = await fetch(`${baseUrl}/api/jarvis/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio: base64, format: ext }),
      });
      const data = (await res.json()) as { text: string };

      setIsProcessing(false);

      if (data.text?.trim()) {
        await sendMessage(data.text);
      } else {
        setStatusText("Online");
      }
    } catch {
      recordingRef.current = null;
      setIsProcessing(false);
      setStatusText("Online");
    }
  };

  const renderMessage = ({ item }: { item: Message }) => {
    const isUser = item.role === "user";
    return (
      <View
        style={[styles.messageRow, isUser ? styles.userRow : styles.jarvisRow]}
      >
        {!isUser && (
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>J</Text>
          </View>
        )}
        <View
          style={[
            styles.bubble,
            isUser ? styles.userBubble : styles.jarvisBubble,
          ]}
        >
          <Text
            style={[
              styles.messageText,
              { color: isUser ? "#ffffff" : "#00e5ff" },
            ]}
          >
            {item.content}
          </Text>
        </View>
      </View>
    );
  };

  const isBusy = isStreaming || isProcessing || isSpeaking;
  const canSend = !isBusy && !isRecording && textInput.trim().length > 0;
  const showMic = textInput.trim().length === 0;

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      {/* Header */}
      <View
        style={[
          styles.header,
          {
            paddingTop: Platform.OS === "web" ? 67 : insets.top + 12,
          },
        ]}
      >
        <Text style={styles.title}>J.A.R.V.I.S</Text>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor: isRecording
                  ? "#ff3b30"
                  : isBusy
                    ? "#ff9500"
                    : "#00e5ff",
              },
            ]}
          />
          <Text style={styles.statusLabel}>{statusText}</Text>
        </View>
      </View>

      {/* Rings */}
      <View style={styles.ringsContainer}>
        <Animated.View style={[styles.ringWrapper, ring1Style]}>
          <Svg width={220} height={220} viewBox="0 0 220 220">
            <Circle
              cx="110"
              cy="110"
              r="102"
              stroke="#00e5ff"
              strokeWidth="0.6"
              strokeOpacity="0.55"
              fill="none"
              strokeDasharray="22 9"
            />
            <Circle
              cx="110"
              cy="110"
              r="88"
              stroke="#00e5ff"
              strokeWidth="0.3"
              strokeOpacity="0.25"
              fill="none"
              strokeDasharray="5 14"
            />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            styles.ringWrapper,
            StyleSheet.absoluteFill,
            { alignItems: "center", justifyContent: "center" },
            ring2Style,
          ]}
        >
          <Svg width={165} height={165} viewBox="0 0 165 165">
            <Circle
              cx="82.5"
              cy="82.5"
              r="75"
              stroke="#00e5ff"
              strokeWidth="0.5"
              strokeOpacity="0.45"
              fill="none"
              strokeDasharray="7 11"
            />
          </Svg>
        </Animated.View>
        <Animated.View
          style={[
            styles.ringWrapper,
            StyleSheet.absoluteFill,
            { alignItems: "center", justifyContent: "center" },
            ring3Style,
          ]}
        >
          <Svg width={118} height={118} viewBox="0 0 118 118">
            <Circle
              cx="59"
              cy="59"
              r="52"
              stroke="#00e5ff"
              strokeWidth="0.8"
              strokeOpacity="0.65"
              fill="none"
              strokeDasharray="3 7"
            />
          </Svg>
        </Animated.View>
        <View style={styles.centerDot} />
      </View>

      {/* Messages */}
      <FlatList
        data={messages}
        renderItem={renderMessage}
        keyExtractor={(item) => item.id}
        inverted
        style={styles.messageList}
        contentContainerStyle={styles.messageListContent}
        showsVerticalScrollIndicator={false}
        scrollEnabled={!!messages.length}
        ListEmptyComponent={
          <View style={styles.emptyState}>
            <Text style={styles.emptyText}>
              Hold the mic to speak with J.A.R.V.I.S
            </Text>
          </View>
        }
      />

      {/* Input area */}
      <View
        style={[
          styles.inputArea,
          {
            paddingBottom:
              Platform.OS === "web" ? 34 : insets.bottom + 12,
          },
        ]}
      >
        <TextInput
          style={styles.textInput}
          value={textInput}
          onChangeText={setTextInput}
          placeholder="Type a message..."
          placeholderTextColor="#3a6a70"
          multiline
          maxLength={1000}
          editable={!isBusy}
          returnKeyType="send"
          onSubmitEditing={() => canSend && sendMessage(textInput)}
        />

        {showMic ? (
          <Animated.View style={micAnimStyle}>
            <Pressable
              onPressIn={startRecording}
              onPressOut={stopRecording}
              disabled={isBusy}
              style={[
                styles.micButton,
                isRecording && styles.micButtonActive,
                isBusy && { opacity: 0.35 },
              ]}
            >
              <Feather
                name="mic"
                size={22}
                color={isRecording ? "#ff3b30" : "#00e5ff"}
              />
            </Pressable>
          </Animated.View>
        ) : (
          <Pressable
            onPress={() => canSend && sendMessage(textInput)}
            disabled={!canSend}
            style={[styles.sendButton, !canSend && { opacity: 0.35 }]}
          >
            <Feather
              name="send"
              size={18}
              color={canSend ? "#050505" : "#00e5ff"}
            />
          </Pressable>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#050505",
  },
  header: {
    alignItems: "center",
    paddingHorizontal: 24,
    paddingBottom: 6,
  },
  title: {
    fontSize: 22,
    fontWeight: "700",
    letterSpacing: 9,
    color: "#00e5ff",
    fontFamily: "Inter_700Bold",
    textShadowColor: "rgba(0,229,255,0.4)",
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 5,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  statusLabel: {
    fontSize: 10,
    letterSpacing: 2.5,
    textTransform: "uppercase",
    color: "#3a6a70",
    fontFamily: "Inter_400Regular",
  },
  ringsContainer: {
    height: 220,
    alignItems: "center",
    justifyContent: "center",
  },
  ringWrapper: {
    width: 220,
    height: 220,
    alignItems: "center",
    justifyContent: "center",
  },
  centerDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: "#00e5ff",
    shadowColor: "#00e5ff",
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 10,
    shadowOpacity: 1,
    elevation: 10,
  },
  messageList: {
    flex: 1,
  },
  messageListContent: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    flexGrow: 1,
    justifyContent: "flex-end",
  },
  messageRow: {
    flexDirection: "row",
    marginVertical: 5,
    alignItems: "flex-end",
  },
  userRow: {
    justifyContent: "flex-end",
  },
  jarvisRow: {
    justifyContent: "flex-start",
    gap: 8,
  },
  avatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(0,229,255,0.4)",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,229,255,0.05)",
  },
  avatarText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#00e5ff",
    fontFamily: "Inter_700Bold",
  },
  bubble: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxWidth: "80%",
    borderWidth: 1,
  },
  userBubble: {
    borderTopRightRadius: 4,
    backgroundColor: "rgba(0,229,255,0.07)",
    borderColor: "rgba(0,229,255,0.25)",
  },
  jarvisBubble: {
    borderTopLeftRadius: 4,
    backgroundColor: "#0a1218",
    borderColor: "rgba(0,229,255,0.1)",
  },
  messageText: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "Inter_400Regular",
  },
  emptyState: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
  },
  emptyText: {
    fontSize: 13,
    letterSpacing: 0.4,
    textAlign: "center",
    color: "#3a6a70",
    fontFamily: "Inter_400Regular",
  },
  inputArea: {
    flexDirection: "row",
    alignItems: "flex-end",
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: "rgba(0,229,255,0.07)",
  },
  textInput: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    maxHeight: 100,
    fontFamily: "Inter_400Regular",
    backgroundColor: "#0a1218",
    color: "#ffffff",
    borderColor: "rgba(0,229,255,0.15)",
  },
  sendButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#00e5ff",
  },
  micButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: "rgba(0,229,255,0.4)",
    backgroundColor: "rgba(0,229,255,0.08)",
  },
  micButtonActive: {
    borderColor: "#ff3b30",
    backgroundColor: "rgba(255,59,48,0.12)",
  },
});
