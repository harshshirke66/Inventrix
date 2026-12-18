import { useState } from "react";
import { Linking, Pressable, RefreshControl, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, API_URL } from "./api";
import { useAuth } from "./auth";
import { daysFromNow, daysLate, shortDate } from "./orders";
import { describeQuantity, packName } from "./packing";
import { colors } from "./theme";
import { Button, Card, Chips, Field, FormScroll, Message, styles, type IconName } from "./ui";

interface Order {
  id: string;
  poNumber: string;
  status: string;
  notes: string | null;
  createdAt: string;
  expectedAt: string | null;
  deadlineAt: string | null;
  vendorNote: string | null;
  documents?: Array<{ kind: string; title: string; path: string }>;
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    boxSize: number | null;
    packType: string | null;
    packInner: number | null;
    product: { sku: string; name: string; unitOfMeasure: string };
  }>;
}

const sum = (order: Order, key: "quantity" | "dispatchedQty") =>
  order.items.reduce((total, i) => total + i[key], 0);

/** Where an order stands, from the vendor's side. */
function stageOf(order: Order): "todo" | "sent" | "done" {
  if (order.status === "RECEIVED") return "done";
  return sum(order, "dispatchedQty") >= sum(order, "quantity") ? "sent" : "todo";
}

type Stage = ReturnType<typeof stageOf>;

const STAGES: Record<Stage, { tab: string; label: string; color: string; soft: string; icon: IconName }> = {
  todo: { tab: "To send", label: "To dispatch", color: colors.amber, soft: colors.amberSoft, icon: "time" },
  sent: { tab: "On the way", label: "On the way", color: colors.navy, soft: colors.background, icon: "car" },
  done: { tab: "Received", label: "Received", color: colors.green, soft: colors.greenSoft, icon: "checkmark-circle" },
};

/** Everything a vendor sees: the orders placed with them and what they have sent. */
export function VendorHome() {
  const { user } = useAuth();
  const [stage, setStage] = useState<Stage>("todo");
  const orders = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => api<{ orders: Order[] }>("/api/vendor/orders").then((r) => r.orders),
    refetchInterval: 30_000,
  });
  const all = orders.data ?? [];
  const shown = all.filter((o) => stageOf(o) === stage);

  return (
    <FormScroll
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={orders.isRefetching} onRefresh={() => void orders.refetch()} />
      }
    >
      <View style={{ backgroundColor: colors.navy, borderRadius: 20, padding: 20, gap: 4 }}>
        <Text style={{ color: "#cbd2e1", fontSize: 13 }}>Vendor account</Text>
        <Text style={{ color: "#fff", fontSize: 24, fontWeight: "800" }}>Hello, {user?.name}</Text>
        <Text style={{ color: "#cbd2e1", fontSize: 13 }}>
          Tell your buyer what has left and when it will arrive.
        </Text>
      </View>

      {/* The three counts double as the filter. */}
      <View style={{ flexDirection: "row", gap: 10 }}>
        {(Object.keys(STAGES) as Stage[]).map((key) => {
          const s = STAGES[key];
          const on = key === stage;
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setStage(key)}
              style={{ flex: 1 }}
            >
              <Card style={{ alignItems: "center", gap: 2, padding: 12, borderWidth: 2, borderColor: on ? s.color : colors.border }}>
                <Ionicons name={s.icon} size={20} color={s.color} />
                <Text style={{ fontSize: 24, fontWeight: "800", color: colors.text }}>
                  {orders.data ? all.filter((o) => stageOf(o) === key).length : "–"}
                </Text>
                <Text style={[styles.muted, on && { color: s.color, fontWeight: "700" }]}>{s.tab}</Text>
              </Card>
            </Pressable>
          );
        })}
      </View>

      {orders.error && <Message text={orders.error.message} error />}

      {!shown.length && !orders.error && (
        <Card style={{ alignItems: "center", paddingVertical: 32 }}>
          <View style={{ backgroundColor: colors.background, borderRadius: 40, padding: 18 }}>
            <Ionicons name="cube-outline" size={34} color={colors.muted} />
          </View>
          <Text style={styles.heading}>
            {orders.isLoading ? "Loading your orders..." : all.length ? "Nothing here" : "No orders yet"}
          </Text>
          <Text style={[styles.muted, { textAlign: "center" }]}>
            {all.length
              ? "Tap another box above to see your other orders."
              : "When your buyer places an order, it appears here. Pull down to check again."}
          </Text>
        </Card>
      )}

      {shown.map((order) => (
        // Keyed by what is saved, so the fields refill after an update.
        <OrderCard
          key={`${order.id}:${order.items.map((i) => i.dispatchedQty).join()}`}
          order={order}
        />
      ))}
    </FormScroll>
  );
}

function OrderCard({ order }: { order: Order }) {
  const stage = stageOf(order);
  const open = order.status !== "RECEIVED";
  const s = STAGES[stage];
  const ordered = sum(order, "quantity");
  const dispatched = sum(order, "dispatchedQty");
  const percent = ordered ? Math.min(100, Math.round((dispatched / ordered) * 100)) : 0;

  const [editing, setEditing] = useState(false);
  // Lines ordered in packs are typed in packs; the server always counts units.
  const [sent, setSent] = useState<Record<string, string>>(
    Object.fromEntries(
      order.items.map((i) => [i.id, String(Math.floor(i.dispatchedQty / (i.boxSize ?? 1)))])
    )
  );
  const units = (i: Order["items"][number]) => Number(sent[i.id] || 0) * (i.boxSize ?? 1);
  const late = daysLate(order);
  const [date, setDate] = useState(order.expectedAt?.slice(0, 10) ?? "");
  const [note, setNote] = useState(order.vendorNote ?? "");

  const tooMany = order.items.find((i) => units(i) > i.quantity);
  const badNumber = order.items.some((i) => !/^\d*$/.test(sent[i.id] ?? ""));
  const badDate = date !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(date);
  const set = (id: string, value: string) => setSent((all) => ({ ...all, [id]: value }));

  const save = useMutation({
    mutationFn: () =>
      api(`/api/vendor/orders/${order.id}`, {
        method: "PATCH",
        body: {
          items: order.items.map((i) => ({ id: i.id, dispatched: units(i) })),
          expectedDate: date,
          note,
        },
      }),
    onSuccess: () => setEditing(false),
  });

  return (
    <Card>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <View style={{ flexShrink: 1 }}>
          <Text style={styles.heading}>{order.poNumber}</Text>
          <Text style={styles.muted}>Ordered {shortDate(order.createdAt)}</Text>
        </View>
        <Text style={[styles.badge, { color: s.color, backgroundColor: s.soft }]}>{s.label}</Text>
      </View>

      <View style={{ gap: 4 }}>
        <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.background, overflow: "hidden" }}>
          <View style={{ width: `${percent}%`, height: 8, backgroundColor: colors.green }} />
        </View>
        <Text style={styles.muted}>
          {dispatched} of {ordered} dispatched
          {dispatched < ordered ? ` · ${ordered - dispatched} pending` : ""}
          {order.expectedAt ? ` · arriving ${shortDate(order.expectedAt)}` : ""}
        </Text>
      </View>

      {order.deadlineAt && (
        <Message
          error={late > 0}
          text={`Needed by ${shortDate(order.deadlineAt)}${late ? ` · ${late} day(s) late` : ""}`}
        />
      )}
      {order.notes && <Message text={`Buyer: ${order.notes}`} />}

      {order.items.map((i) => (
        <View
          key={i.id}
          style={{ gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }}
        >
          <View>
            <Text style={[styles.text, { fontWeight: "700" }]}>{i.product.name}</Text>
            <Text style={styles.muted}>
              {describeQuantity({ ...i, unit: i.product.unitOfMeasure })}
            </Text>
          </View>
          {editing && (
            <View style={[styles.row, { alignItems: "flex-end" }]}>
              <View style={{ flex: 1 }}>
                <Field
                  label={i.boxSize ? `${packName(i.packType, 2)} dispatched so far` : "Dispatched so far"}
                  keyboardType="number-pad"
                  value={sent[i.id] ?? ""}
                  onChangeText={(value) => set(i.id, value)}
                  selectTextOnFocus
                />
              </View>
              <Button title="All" icon="checkmark-done" outline onPress={() => set(i.id, String(i.quantity / (i.boxSize ?? 1)))} />
            </View>
          )}
        </View>
      ))}

      {order.vendorNote && !editing && <Text style={styles.muted}>Your note: {order.vendorNote}</Text>}
      {save.isSuccess && !editing && <Message text="Sent to the buyer." />}

      {!editing &&
        order.documents?.map((d) => (
          <Button
            key={d.kind}
            title={d.title}
            icon="document-text-outline"
            outline
            onPress={() => void Linking.openURL(API_URL + d.path)}
          />
        ))}

      {open && !editing && (
        <Button
          title={dispatched ? "Change update" : "Update dispatch"}
          icon="create-outline"
          outline={stage === "sent"}
          onPress={() => {
            save.reset();
            setEditing(true);
          }}
        />
      )}

      {editing && (
        <>
          <Text style={styles.label}>When will it arrive?</Text>
          <Chips
            value={date}
            onChange={setDate}
            options={[
              { value: daysFromNow(0), label: "Today" },
              { value: daysFromNow(1), label: "Tomorrow" },
              { value: daysFromNow(3), label: "In 3 days" },
              { value: daysFromNow(7), label: "In a week" },
            ]}
          />
          <Field label="Or type a date (YYYY-MM-DD)" value={date} onChangeText={setDate} autoCorrect={false} />
          <Field
            label="Note (vehicle, tracking, delay)"
            value={note}
            onChangeText={setNote}
            maxLength={500}
          />
          {tooMany && <Message text={`Only ${tooMany.quantity} of ${tooMany.product.name} were ordered.`} error />}
          {badNumber && <Message text="Enter whole numbers only." error />}
          {badDate && <Message text="Write the date as YYYY-MM-DD." error />}
          {save.error && <Message text={save.error.message} error />}
          <Button
            title="Send update"
            icon="send"
            busy={save.isPending}
            disabled={Boolean(tooMany) || badNumber || badDate}
            onPress={() => save.mutate()}
          />
          <Button title="Cancel" outline onPress={() => setEditing(false)} />
        </>
      )}
    </Card>
  );
}
