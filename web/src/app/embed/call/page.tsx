"use client";

import { useEffect, useRef, useState } from "react";

interface CallData {
  token: string;
  setup: object;
}
type Turn = { who: "agent" | "vendor"; text: string };

declare global {
  interface Window {
    startCall?: (data: CallData) => void;
    endCall?: () => void;
    setMuted?: (muted: boolean) => void;
  }
}

const SOCKET =
  "wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained";

const toBase64 = (pcm: Int16Array) => {
  let text = "";
  for (const byte of new Uint8Array(pcm.buffer)) text += String.fromCharCode(byte);
  return btoa(text);
};

/** The sound of a follow-up call, shown inside the phone app which owns the buttons. */
export default function EmbeddedCall() {
  const [status, setStatus] = useState("Getting ready...");
  const [turns, setTurns] = useState<Turn[]>([]);
  const log = useRef<Turn[]>([]);

  useEffect(() => {
    const tell = (message: object) =>
      window.ReactNativeWebView?.postMessage(JSON.stringify(message));
    let stop = () => {};

    window.startCall = async ({ token, setup }) => {
      let socket: WebSocket | null = null;
      let mic: MediaStream | null = null;
      let audio: AudioContext | null = null;
      let ended = false;
      const playing = new Set<AudioBufferSourceNode>();
      let next = 0;

      const finish = (problem?: string) => {
        if (ended) return;
        ended = true;
        socket?.close();
        mic?.getTracks().forEach((t) => t.stop());
        void audio?.close();
        setStatus(problem ?? "Call ended");
        tell({ type: "ended", transcript: log.current, problem });
      };
      stop = () => finish();
      window.endCall = () => finish();
      window.setMuted = (muted) => mic?.getTracks().forEach((t) => (t.enabled = !muted));

      const add = (who: Turn["who"], text: string) => {
        const last = log.current[log.current.length - 1];
        log.current =
          last?.who === who
            ? [...log.current.slice(0, -1), { who, text: last.text + text }]
            : [...log.current, { who, text }];
        setTurns(log.current);
        tell({ type: "turns", turns: log.current });
      };

      try {
        setStatus("Opening the microphone...");
        mic = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        audio = new AudioContext({ sampleRate: 16000 });
        await audio.resume();
      } catch {
        finish("The microphone could not be opened.");
        return;
      }

      setStatus("Connecting...");
      socket = new WebSocket(`${SOCKET}?access_token=${encodeURIComponent(token)}`);
      socket.onopen = () => socket?.send(JSON.stringify({ setup }));
      socket.onerror = () => finish("The call could not connect.");
      socket.onclose = (e) => finish(e.code === 1000 ? undefined : e.reason || "The call dropped.");
      socket.onmessage = async (event) => {
        const raw = typeof event.data === "string" ? event.data : await event.data.text();
        const message = JSON.parse(raw);
        if (!audio || ended) return;

        if (message.setupComplete) {
          setStatus("Connected. Speak normally.");
          tell({ type: "connected" });
          // The agent speaks first, as a caller would.
          socket?.send(JSON.stringify({ realtimeInput: { text: "The vendor has picked up." } }));
          const source = audio.createMediaStreamSource(mic!);
          const node = audio.createScriptProcessor(2048, 1, 1);
          node.onaudioprocess = (e) => {
            if (socket?.readyState !== WebSocket.OPEN) return;
            const input = e.inputBuffer.getChannelData(0);
            const pcm = new Int16Array(input.length);
            input.forEach((v, i) => (pcm[i] = Math.max(-1, Math.min(1, v)) * 0x7fff));
            socket.send(
              JSON.stringify({
                realtimeInput: {
                  audio: { data: toBase64(pcm), mimeType: `audio/pcm;rate=${audio!.sampleRate}` },
                },
              })
            );
          };
          source.connect(node);
          node.connect(audio.destination);
        }

        const content = message.serverContent;
        if (!content) return;
        // The vendor talked over the agent: drop what was still queued.
        if (content.interrupted) {
          playing.forEach((s) => s.stop());
          playing.clear();
          next = 0;
        }
        if (content.inputTranscription?.text) add("vendor", content.inputTranscription.text);
        if (content.outputTranscription?.text) add("agent", content.outputTranscription.text);
        for (const part of content.modelTurn?.parts ?? []) {
          if (!part.inlineData?.data) continue;
          const bytes = Uint8Array.from(atob(part.inlineData.data), (c) => c.charCodeAt(0));
          const pcm = new Int16Array(bytes.buffer);
          const buffer = audio.createBuffer(1, pcm.length, 24000);
          buffer.getChannelData(0).set(Array.from(pcm, (v) => v / 0x8000));
          const player = audio.createBufferSource();
          player.buffer = buffer;
          player.connect(audio.destination);
          next = Math.max(next, audio.currentTime);
          player.start(next);
          next += buffer.duration;
          playing.add(player);
          player.onended = () => playing.delete(player);
        }
      };
    };
    tell({ type: "ready" });
    return () => {
      stop();
      delete window.startCall;
      delete window.endCall;
      delete window.setMuted;
    };
  }, []);

  return (
    <main className="min-h-screen space-y-3 bg-white p-4 text-sm">
      <p className="text-center font-semibold text-slate-700">{status}</p>
      {turns.map((t, i) => (
        <p
          key={i}
          className={`max-w-[85%] rounded-2xl px-3 py-2 ${
            t.who === "agent" ? "bg-slate-100 text-slate-800" : "ml-auto bg-red-600 text-white"
          }`}
        >
          {t.text}
        </p>
      ))}
    </main>
  );
}
