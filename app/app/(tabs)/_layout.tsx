import { Image } from "react-native";
import { Tabs } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { isOpen, useMissingCases } from "../../src/data";
import { IncomingCall } from "../../src/incoming-call";
import { useAccess } from "../../src/roles";
import { colors } from "../../src/theme";
import type { IconName } from "../../src/ui";

const icon = (name: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    return <Ionicons name={name} size={22} color={focused ? colors.red : colors.muted} />;
  };

export default function TabsLayout() {
  const { vendor, warehouse, scan, buying } = useAccess();
  const open = useMissingCases(warehouse).data?.filter(isOpen).length;
  return (
    <>
    {vendor && <IncomingCall />}
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.red,
        tabBarInactiveTintColor: colors.muted,
        headerStyle: { backgroundColor: "#fff" },
        headerTitleStyle: { fontWeight: "700", color: colors.navy },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: vendor ? "Orders" : "Home",
          tabBarIcon: icon(vendor ? "cube" : "home"),
          headerTitle: () => (
            <Image
              source={require("../../assets/logo.png")}
              style={{ width: 130, height: 44 }}
              resizeMode="contain"
            />
          ),
        }}
      />
      <Tabs.Protected guard={scan}>
        <Tabs.Screen name="scan" options={{ title: "Scan", tabBarIcon: icon("scan") }} />
      </Tabs.Protected>
      <Tabs.Protected guard={warehouse}>
        <Tabs.Screen name="stock" options={{ title: "Find", tabBarIcon: icon("search") }} />
        <Tabs.Screen
          name="missing"
          options={{ title: "Missing", tabBarIcon: icon("help-circle"), tabBarBadge: open || undefined }}
        />
      </Tabs.Protected>
      <Tabs.Protected guard={buying}>
        <Tabs.Screen name="vendors" options={{ title: "Vendors", tabBarIcon: icon("business") }} />
      </Tabs.Protected>
      <Tabs.Screen name="profile" options={{ title: "Profile", tabBarIcon: icon("person") }} />
    </Tabs>
    </>
  );
}
