import { useState } from "react";
import { RefreshControl, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../src/api";
import { useAuth } from "../src/auth";
import { colors } from "../src/theme";
import { Button, Card, Chips, Field, FormScroll, Message, styles } from "../src/ui";

interface Order {
  id: string;
  poNumber: string;
  status: string;
  notes: string | null;
  createdAt: string;
  expectedAt: string | null;
  vendorNote: string | null;
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    product: { sku: string; name: string; unitOfMeasure: string };
  }>;
}

/** A date this many days from today, as YYYY-MM-DD in the phone's own time zone. */
function daysFromNow(days: number) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Everything a vendor sees: the orders placed with them and what they have sent. */
export default function Vendor() {
  const { user, signOut } = useAuth();
  const orders = useQuery({
    queryKey: ["my-orders"],
    queryFn: () => api<{ orders: Order[] }>("/api/vendor/orders").then((r) => r.orders),
    refetchInterval: 30_000,
  });

  return (
    <FormScroll
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={orders.isRefetching} onRefresh={() => void orders.refetch()} />
      }
    >
      <Text style={styles.muted}>Signed in as {user?.name}</Text>
      {orders.error && <Message text={orders.error.message} error />}
      {!orders.data?.length && !orders.error && (
        <Text style={[styles.muted, { textAlign: "center", padding: 24 }]}>
          {orders.isLoading ? "Loading..." : "No orders yet."}
        </Text>
      )}
      {orders.data?.map((order) => (
        // Keyed by what is saved, so the fields refill after an update.
        <OrderCard
          key={`${order.id}:${order.items.map((i) => i.dispatchedQty).join()}`}
          order={order}
        />
      ))}
      <Button title="Sign out" icon="log-out-outline" outline onPress={() => void signOut()} />
    </FormScroll>
  );
}

function OrderCard({ order }: { order: Order }) {
  const open = order.status !== "RECEIVED";
  const [sent, setSent] = useState<Record<string, string>>(
    Object.fromEntries(order.items.map((i) => [i.id, String(i.dispatchedQty)]))
  );
  const [date, setDate] = useState(order.expectedAt?.slice(0, 10) ?? "");
  const [note, setNote] = useState(order.vendorNote ?? "");

  const tooMany = order.items.find((i) => Number(sent[i.id] || 0) > i.quantity);
  const badNumber = order.items.some((i) => !/^\d*$/.test(sent[i.id] ?? ""));
  const badDate = date !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(date);

  const save = useMutation({
    mutationFn: () =>
      api(`/api/vendor/orders/${order.id}`, {
        method: "PATCH",
        body: {
          items: order.items.map((i) => ({ id: i.id, dispatched: Number(sent[i.id] || 0) })),
          expectedDate: date,
          note,
        },
      }),
  });

  return (
    <Card>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={styles.heading}>{order.poNumber}</Text>
        <Text style={{ fontWeight: "700", color: open ? colors.amber : colors.green }}>
          {open ? "Open" : "Received"}
        </Text>
      </View>
      <Text style={styles.muted}>{new Date(order.createdAt).toLocaleDateString()}</Text>
      {order.notes && <Text style={styles.text}>Note from buyer: {order.notes}</Text>}

      {order.items.map((i) => (
        <View key={i.id} style={{ gap: 6 }}>
          <Text style={styles.text}>
            {i.product.name} · ordered {i.quantity} {i.product.unitOfMeasure}
          </Text>
          {open ? (
            <Field
              label="Dispatched"
              keyboardType="number-pad"
              value={sent[i.id] ?? ""}
              onChangeText={(value) => setSent((s) => ({ ...s, [i.id]: value }))}
            />
          ) : (
            <Text style={styles.muted}>Dispatched {i.dispatchedQty}</Text>
          )}
        </View>
      ))}

      {open && (
        <>
          <Text style={styles.label}>Expected arrival</Text>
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
          <Field label="Date (YYYY-MM-DD)" value={date} onChangeText={setDate} autoCorrect={false} />
          <Field
            label="Note (vehicle, tracking, delay)"
            value={note}
            onChangeText={setNote}
            maxLength={500}
          />
          {tooMany && <Message text={`Only ${tooMany.quantity} were ordered.`} error />}
          {badNumber && <Message text="Enter whole numbers only." error />}
          {badDate && <Message text="Write the date as YYYY-MM-DD." error />}
          {save.error && <Message text={save.error.message} error />}
          {save.isSuccess && <Message text="Sent to the buyer." />}
          <Button
            title="Save update"
            icon="send"
            busy={save.isPending}
            disabled={Boolean(tooMany) || badNumber || badDate}
            onPress={() => save.mutate()}
          />
        </>
      )}
    </Card>
  );
}
