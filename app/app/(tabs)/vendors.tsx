import { useState } from "react";
import { RefreshControl, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../../src/api";
import { useProducts } from "../../src/data";
import { colors } from "../../src/theme";
import { Button, Card, Chips, Field, FormScroll, Message, styles } from "../../src/ui";

interface Vendor {
  id: string;
  name: string;
  email: string | null;
  userId: string | null;
}

interface Order {
  id: string;
  poNumber: string;
  status: string;
  expectedAt: string | null;
  vendorNote: string | null;
  supplier: { name: string };
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    product: { name: string; unitOfMeasure: string };
  }>;
}

type Tab = "orders" | "new" | "vendors";

/** For the people who buy: what has been dispatched, a new order, and the vendors. */
export default function Vendors() {
  const [tab, setTab] = useState<Tab>("orders");
  const [message, setMessage] = useState("");
  const orders = useQuery({
    queryKey: ["vendor-orders"],
    queryFn: () => api<{ orders: Order[] }>("/api/vendor-orders").then((r) => r.orders),
    refetchInterval: 30_000,
  });
  const vendors = useQuery({
    queryKey: ["vendors"],
    queryFn: () => api<{ suppliers: Vendor[] }>("/api/suppliers").then((r) => r.suppliers),
  });
  const error = orders.error ?? vendors.error;

  return (
    <FormScroll
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={orders.isRefetching}
          onRefresh={() => {
            void orders.refetch();
            void vendors.refetch();
          }}
        />
      }
    >
      <Chips<Tab>
        value={tab}
        onChange={(next) => {
          setMessage("");
          setTab(next);
        }}
        options={[
          { value: "orders", label: "Orders" },
          { value: "new", label: "New order" },
          { value: "vendors", label: "Vendors" },
        ]}
      />
      {error && <Message text={error.message} error />}
      {message !== "" && <Message text={message} />}

      {tab === "orders" && (
        <>
          {!orders.data?.length && (
            <Text style={[styles.muted, { textAlign: "center", padding: 24 }]}>
              {orders.isLoading ? "Loading..." : "No orders yet."}
            </Text>
          )}
          {orders.data?.map((o) => (
            <OrderCard key={o.id} order={o} />
          ))}
        </>
      )}
      {tab === "new" && (
        <NewOrder
          vendors={vendors.data ?? []}
          onPlaced={(text) => {
            setMessage(text);
            setTab("orders");
          }}
        />
      )}
      {tab === "vendors" && <VendorList vendors={vendors.data ?? []} onMessage={setMessage} />}
    </FormScroll>
  );
}

function OrderCard({ order }: { order: Order }) {
  const ordered = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const dispatched = order.items.reduce((sum, i) => sum + i.dispatchedQty, 0);
  const [label, color] =
    order.status === "RECEIVED"
      ? ["Received", colors.green]
      : dispatched === 0
        ? ["Not dispatched", colors.red]
        : dispatched < ordered
          ? ["Partly dispatched", colors.amber]
          : ["Fully dispatched", colors.green];

  return (
    <Card>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={[styles.heading, { flexShrink: 1 }]}>{order.supplier.name}</Text>
        <Text style={{ color, fontWeight: "700", fontSize: 12 }}>{label}</Text>
      </View>
      <Text style={styles.muted}>{order.poNumber}</Text>
      {order.items.map((i) => (
        <Text key={i.id} style={styles.text}>
          {i.product.name}: {i.dispatchedQty} of {i.quantity} {i.product.unitOfMeasure}
        </Text>
      ))}
      <Text style={styles.muted}>
        {order.expectedAt
          ? `Expected ${new Date(order.expectedAt).toLocaleDateString()}`
          : "No arrival date yet"}
        {order.vendorNote ? ` · ${order.vendorNote}` : ""}
      </Text>
    </Card>
  );
}

function NewOrder({
  vendors,
  onPlaced,
}: {
  vendors: Vendor[];
  onPlaced: (message: string) => void;
}) {
  const products = useProducts();
  const [supplierId, setSupplierId] = useState("");
  const [search, setSearch] = useState("");
  /** Quantity typed for each chosen product. */
  const [lines, setLines] = useState<Record<string, string>>({});

  const chosen = products.data?.filter((p) => p.id in lines) ?? [];
  const term = search.trim().toLowerCase();
  const matches = (products.data ?? [])
    .filter((p) => !(p.id in lines) && `${p.name} ${p.sku}`.toLowerCase().includes(term))
    .slice(0, 8);
  const ready = Boolean(supplierId) && chosen.length > 0 && chosen.every((p) => /^[1-9]\d*$/.test(lines[p.id]!));

  const place = useMutation({
    mutationFn: () =>
      api<{ order: { poNumber: string }; emailed: boolean }>("/api/vendor-orders", {
        method: "POST",
        body: {
          supplierId,
          items: chosen.map((p) => ({ productId: p.id, quantity: Number(lines[p.id]) })),
        },
      }),
    onSuccess: (r) =>
      onPlaced(`${r.order.poNumber} placed.${r.emailed ? " The vendor was emailed." : ""}`),
  });

  if (!vendors.length) return <Message text="Add a vendor first, under Vendors." error />;

  return (
    <Card>
      <Text style={styles.label}>Vendor</Text>
      <Chips
        value={supplierId}
        onChange={setSupplierId}
        options={vendors.map((v) => ({ value: v.id, label: v.name }))}
      />
      <Field label="Find a product" value={search} onChangeText={setSearch} autoCorrect={false} />
      <Chips
        value=""
        onChange={(id) => setLines((all) => ({ ...all, [id]: "" }))}
        options={matches.map((p) => ({ value: p.id, label: `+ ${p.name}` }))}
      />
      {chosen.map((p) => (
        <View key={p.id} style={[styles.row, { alignItems: "flex-end" }]}>
          <View style={{ flex: 1 }}>
            <Field
              label={`${p.name} (${p.unitOfMeasure})`}
              placeholder="Quantity"
              keyboardType="number-pad"
              value={lines[p.id]}
              onChangeText={(value) => setLines((all) => ({ ...all, [p.id]: value }))}
            />
          </View>
          <Button
            title="Remove"
            outline
            onPress={() =>
              setLines((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== p.id)))
            }
          />
        </View>
      ))}
      {place.error && <Message text={place.error.message} error />}
      <Button
        title="Place order"
        icon="send"
        busy={place.isPending}
        disabled={!ready}
        onPress={() => place.mutate()}
      />
    </Card>
  );
}

function VendorList({
  vendors,
  onMessage,
}: {
  vendors: Vendor[];
  onMessage: (message: string) => void;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const add = useMutation({
    mutationFn: () => api("/api/suppliers", { method: "POST", body: { name, email } }),
    onSuccess: () => {
      onMessage(`${name} added. Now send them an invite.`);
      setName("");
      setEmail("");
    },
  });
  const invite = useMutation({
    mutationFn: (id: string) =>
      api<{ email: string; temporaryPassword: string; emailed: boolean }>(
        `/api/suppliers/${id}/invite`,
        { method: "POST" }
      ),
    onSuccess: (r) =>
      onMessage(
        r.emailed
          ? `Invite emailed to ${r.email}.`
          : `Email not sent. Temporary password for ${r.email}: ${r.temporaryPassword}`
      ),
  });
  const error = add.error ?? invite.error;

  return (
    <>
      {error && <Message text={error.message} error />}
      {vendors.map((v) => (
        <Card key={v.id}>
          <Text style={styles.heading}>{v.name}</Text>
          <Text style={styles.muted}>
            {v.email ?? "No email"} · {v.userId ? "Invited" : "Not invited"}
          </Text>
          {v.email && (
            <Button
              title={v.userId ? "Resend password" : "Send invite"}
              icon="mail-outline"
              outline
              busy={invite.isPending && invite.variables === v.id}
              onPress={() => invite.mutate(v.id)}
            />
          )}
        </Card>
      ))}
      <Card>
        <Text style={styles.heading}>Add vendor</Text>
        <Field label="Company name" value={name} onChangeText={setName} />
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <Button
          title="Add vendor"
          busy={add.isPending}
          disabled={name.trim().length < 2 || !email.includes("@")}
          onPress={() => add.mutate()}
        />
      </Card>
    </>
  );
}
