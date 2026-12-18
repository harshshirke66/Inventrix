import type { ComponentProps, ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { API_URL, authHeaders } from "./api";
import { colors } from "./theme";
import type { Status } from "./data";

export type IconName = ComponentProps<typeof Ionicons>["name"];

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Button({
  title,
  onPress,
  icon,
  outline,
  busy,
  disabled,
  style,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  outline?: boolean;
  busy?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const color = outline ? colors.navy : "#fff";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled || busy}
      style={({ pressed }) => [
        styles.button,
        outline && styles.outline,
        (disabled || busy) && { opacity: 0.5 },
        pressed && { opacity: 0.85 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={color} />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={18} color={color} />}
          <Text style={[styles.buttonText, { color }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

/** A scrolling screen that keeps the field being typed in above the keyboard and its toolbar. */
export function FormScroll(props: ComponentProps<typeof KeyboardAwareScrollView>) {
  return <KeyboardAwareScrollView bottomOffset={62} keyboardShouldPersistTaps="handled" {...props} />;
}

export function Field({ label, ...props }: ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#98a2b3"
        style={styles.input}
        {...props}
      />
    </View>
  );
}

/** A row of choices, for short lists such as units and warehouses. */
export function Chips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <Pressable
          key={o.value}
          accessibilityRole="button"
          accessibilityState={{ selected: o.value === value }}
          onPress={() => onChange(o.value)}
          style={[styles.chip, o.value === value && styles.chipOn]}
        >
          <Text style={[styles.chipText, o.value === value && { color: "#fff" }]}>{o.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const STATUS: Record<Status, [string, string, string]> = {
  ok: ["In stock", colors.green, colors.greenSoft],
  low: ["Low stock", colors.amber, colors.amberSoft],
  out: ["Out of stock", colors.red, colors.redSoft],
  new: ["Not stocked", colors.muted, colors.background],
};

export function StatusBadge({ status }: { status: Status }) {
  const [label, color, backgroundColor] = STATUS[status];
  return (
    <Text style={[styles.badge, { color, backgroundColor }]} numberOfLines={1}>
      {label}
    </Text>
  );
}

export function Photo({ path, size = 52 }: { path: string | null; size?: number }) {
  const box = { width: size, height: size, borderRadius: 10 };
  return path ? (
    // React Native's own Image can drop the sign-in header on Android; expo-image sends it.
    <Image
      source={{ uri: path.startsWith("/") ? API_URL + path : path, headers: authHeaders() }}
      contentFit="cover"
      style={[box, { backgroundColor: colors.background }]}
    />
  ) : (
    <View style={[box, styles.noPhoto]}>
      <Ionicons name="cube-outline" size={size / 2} color={colors.muted} />
    </View>
  );
}

export function Message({ text, error }: { text: string; error?: boolean }) {
  return (
    <Text
      style={[
        styles.message,
        error
          ? { color: colors.red, backgroundColor: colors.redSoft }
          : { color: colors.green, backgroundColor: colors.greenSoft },
      ]}
    >
      {text}
    </Text>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14, paddingBottom: 32 },
  card: {
    backgroundColor: colors.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 10,
    shadowColor: colors.navy,
    shadowOpacity: 0.06,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  title: { fontSize: 22, fontWeight: "700", color: colors.text },
  heading: { fontSize: 16, fontWeight: "700", color: colors.text },
  text: { fontSize: 14, color: colors.text },
  muted: { fontSize: 13, color: colors.muted },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  label: { fontSize: 13, fontWeight: "600", color: colors.text },
  input: {
    height: 50,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#fff",
    paddingHorizontal: 14,
    fontSize: 16,
    color: colors.text,
  },
  button: {
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: colors.red,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
  },
  outline: { backgroundColor: "#fff", borderWidth: 1, borderColor: colors.border },
  buttonText: { fontSize: 15, fontWeight: "700" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: "#fff",
  },
  chipOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.text },
  badge: {
    fontSize: 11,
    fontWeight: "700",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: "hidden",
  },
  noPhoto: { backgroundColor: colors.background, alignItems: "center", justifyContent: "center" },
  message: { fontSize: 13, fontWeight: "600", padding: 12, borderRadius: 10, overflow: "hidden" },
});
