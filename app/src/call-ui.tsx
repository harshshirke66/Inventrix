import { useEffect, useState } from "react";
import { Animated, Easing, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { colors } from "./theme";
import type { IconName } from "./ui";

/** The caller's badge, with rings spreading out of it while `active`. */
export function PulseAvatar({ active, size = 128 }: { active: boolean; size?: number }) {
  const [rings] = useState(() => [new Animated.Value(0), new Animated.Value(0)]);

  useEffect(() => {
    if (!active) return;
    const loops = rings.map((ring, index) =>
      Animated.sequence([
        Animated.delay(index * 700),
        Animated.loop(
          Animated.timing(ring, {
            toValue: 1,
            duration: 1400,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          })
        ),
      ])
    );
    loops.forEach((loop) => loop.start());
    return () => {
      loops.forEach((loop) => loop.stop());
      rings.forEach((ring) => ring.setValue(0));
    };
  }, [active, rings]);

  const circle = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={{ width: size * 1.8, height: size * 1.8, alignItems: "center", justifyContent: "center" }}>
      {active &&
        rings.map((ring, index) => (
          <Animated.View
            key={index}
            style={[
              circle,
              {
                position: "absolute",
                backgroundColor: colors.red,
                opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] }),
                transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.8] }) }],
              },
            ]}
          />
        ))}
      <View
        style={[
          circle,
          {
            backgroundColor: "#fff",
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 4,
            borderColor: colors.red,
          },
        ]}
      >
        <Ionicons name="cube" size={size * 0.46} color={colors.navy} />
      </View>
    </View>
  );
}

/** A round call button with its name under it. */
export function CallButton({
  icon,
  label,
  color,
  onPress,
  turned,
}: {
  icon: IconName;
  label: string;
  color: string;
  onPress: () => void;
  /** Draw the handset hanging up. */
  turned?: boolean;
}) {
  return (
    <View style={{ alignItems: "center", gap: 10, minWidth: 96 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={onPress}
        style={({ pressed }) => ({
          width: 76,
          height: 76,
          borderRadius: 38,
          backgroundColor: color,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale: pressed ? 0.94 : 1 }],
        })}
      >
        <Ionicons
          name={icon}
          size={32}
          color="#fff"
          style={turned ? { transform: [{ rotate: "135deg" }] } : undefined}
        />
      </Pressable>
      <Text style={{ color: "#cbd2e1", fontSize: 13, fontWeight: "600" }}>{label}</Text>
    </View>
  );
}
