import { useEffect, useState } from "react";
import { Modal, Text, Vibration, View } from "react-native";
import { router } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { registerForCalls } from "./push";
import { colors } from "./theme";
import { Button } from "./ui";

/** Rings the vendor's phone while the app is open. */
export function IncomingCall() {
  const [handled, setHandled] = useState("");
  useEffect(() => {
    void registerForCalls();
  }, []);
  const incoming = useQuery({
    queryKey: ["incoming-call"],
    queryFn: () =>
      api<{ call: { id: string; poNumber: string } | null }>("/api/vendor/calls/incoming").then(
        (r) => r.call
      ),
    refetchInterval: 6_000,
    staleTime: 0,
  });
  const call = incoming.data && incoming.data.id !== handled ? incoming.data : null;
  const id = call?.id;

  useEffect(() => {
    if (!id) return;
    Vibration.vibrate([0, 900, 700], true);
    return () => Vibration.cancel();
  }, [id]);

  const decline = useMutation({
    mutationFn: (callId: string) =>
      api(`/api/vendor/calls/${callId}`, { method: "POST", body: { action: "decline" } }),
  });

  return (
    <Modal visible={Boolean(call)} animationType="slide" onRequestClose={() => {}}>
      <View
        style={{ flex: 1, backgroundColor: colors.navy, justifyContent: "space-between", padding: 32 }}
      >
        <View style={{ alignItems: "center", gap: 12, marginTop: 80 }}>
          <View style={{ backgroundColor: colors.red, borderRadius: 60, padding: 30 }}>
            <Ionicons name="call" size={44} color="#fff" />
          </View>
          <Text style={{ color: "#fff", fontSize: 24, fontWeight: "800" }}>Incoming call</Text>
          <Text style={{ color: "#cbd2e1", fontSize: 15, textAlign: "center" }}>
            INVENTRIX assistant · follow-up for {call?.poNumber}
          </Text>
          <Text style={{ color: "#98a2b3", fontSize: 12, textAlign: "center" }}>
            This is an AI voice call and it is recorded as text.
          </Text>
        </View>
        <View style={{ gap: 12 }}>
          <Button
            title="Accept"
            icon="call"
            style={{ backgroundColor: colors.green }}
            onPress={() => {
              if (!call) return;
              setHandled(call.id);
              router.push({ pathname: "/call/[id]", params: { id: call.id } });
            }}
          />
          <Button
            title="Decline"
            icon="close"
            onPress={() => {
              if (!call) return;
              setHandled(call.id);
              decline.mutate(call.id);
            }}
          />
        </View>
      </View>
    </Modal>
  );
}
