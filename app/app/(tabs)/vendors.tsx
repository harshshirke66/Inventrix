import { useState } from "react";
import { Alert, RefreshControl, Text, View } from "react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { api } from "../../src/api";
import { useProducts } from "../../src/data";
import { daysFromNow, daysLate, shortDate } from "../../src/orders";
import { describeQuantity, PACK_TYPES, packName, resolveLine, type Line } from "../../src/packing";
import { unitsFor } from "../../src/units";
import { colors } from "../../src/theme";
import { Button, Card, Chips, Field, FormScroll, Message, styles } from "../../src/ui";

interface Vendor {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  userId: string | null;
}

interface FollowUp {
  id: string;
  status: string;
  automatic: boolean;
  summary: string | null;
  transcript: Array<{ who: "agent" | "vendor"; text: string }> | null;
  createdAt: string;
}

interface Order {
  id: string;
  poNumber: string;
  status: string;
  deadlineAt: string | null;
  expectedAt: string | null;
  vendorNote: string | null;
  supplier: { name: string; userId: string | null };
  items: Array<{
    id: string;
    quantity: number;
    dispatchedQty: number;
    boxSize: number | null;
    packType: string | null;
    packInner: number | null;
    product: { name: string; unitOfMeasure: string };
  }>;
  followups: FollowUp[];
}

type Tab = "orders" | "new" | "vendors";

/** For the people who buy: what has been dispatched, a new order, and the vendors. */
export default function Vendors() {
  const [tab, setTab] = useState<Tab>("orders");
  const [message, setMessage] = useState("");
  const orders = useQuery({
    queryKey: ["vendor-orders"],
    queryFn: () => api<{ orders: Order[] }>("/api/vendor-orders").then((r) => r.orders),
    // Vendors and calls change these while the screen is open.
    refetchInterval: 10_000,
  });
  const vendors = useQuery({
    queryKey: ["vendors"],
    queryFn: () => api<{ suppliers: Vendor[] }>("/api/suppliers").then((r) => r.suppliers),
  });
  const error = orders.error ?? vendors.error;
  const late = orders.data?.filter((o) => daysLate(o) > 0).length ?? 0;

  return (
    <FormScroll
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={orders.isRefetching && !orders.data}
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
          { value: "orders", label: late ? `Orders · ${late} late` : "Orders" },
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
  const [open, setOpen] = useState("");
  const ordered = order.items.reduce((sum, i) => sum + i.quantity, 0);
  const dispatched = order.items.reduce((sum, i) => sum + i.dispatchedQty, 0);
  const received = order.status === "RECEIVED";
  const late = daysLate(order);
  const [label, color] = received
    ? ["Received", colors.green]
    : late
      ? [`${late} day(s) late`, colors.red]
      : dispatched === 0
        ? ["Not dispatched", colors.amber]
        : dispatched < ordered
          ? ["Partly dispatched", colors.amber]
          : ["Fully dispatched", colors.green];

  const call = useMutation({
    mutationFn: () => api(`/api/vendor-orders/${order.id}/call`, { method: "POST" }),
  });
  const ringing = order.followups[0]?.status === "RINGING";

  return (
    <Card style={late ? { borderColor: colors.red, borderWidth: 2 } : undefined}>
      <View style={[styles.row, { justifyContent: "space-between" }]}>
        <Text style={[styles.heading, { flexShrink: 1 }]}>{order.supplier.name}</Text>
        <Text style={{ color, fontWeight: "700", fontSize: 12 }}>{label}</Text>
      </View>
      <Text style={styles.muted}>{order.poNumber}</Text>
      {order.items.map((i) => (
        <Text key={i.id} style={styles.text}>
          {i.product.name}: {i.dispatchedQty} of{" "}
          {describeQuantity({ ...i, unit: i.product.unitOfMeasure })}
        </Text>
      ))}
      <Text style={styles.muted}>
        {order.deadlineAt ? `Needed ${shortDate(order.deadlineAt)} · ` : ""}
        {order.expectedAt ? `Vendor says ${shortDate(order.expectedAt)}` : "No arrival date yet"}
      </Text>
      {order.vendorNote && <Text style={styles.muted}>Note: {order.vendorNote}</Text>}

      {!received && (
        <>
          <Button
            title={ringing ? "Ringing the vendor..." : late ? "Follow-up call (late)" : "Follow-up call"}
            icon="call-outline"
            outline={!late}
            busy={call.isPending}
            disabled={ringing || !order.supplier.userId}
            onPress={() => call.mutate()}
          />
          {!order.supplier.userId && <Text style={styles.muted}>Invite this vendor to call them.</Text>}
          {call.error && <Message text={call.error.message} error />}
        </>
      )}

      {order.followups.map((f) => (
        <View key={f.id} style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 10, gap: 6 }}>
          <Text style={[styles.text, { fontWeight: "700" }]}>
            {f.automatic ? "Automatic call" : "Call"} · {new Date(f.createdAt).toLocaleString()} ·{" "}
            {{ RINGING: "Ringing", IN_PROGRESS: "Talking now", DONE: "Done", MISSED: "Missed" }[f.status]}
          </Text>
          {f.summary && <Text style={styles.text}>{f.summary}</Text>}
          {Boolean(f.transcript?.length) && (
            <Button
              title={open === f.id ? "Hide conversation" : "Read conversation"}
              outline
              onPress={() => setOpen(open === f.id ? "" : f.id)}
            />
          )}
          {open === f.id &&
            f.transcript?.map((t, index) => (
              <Text key={index} style={styles.text}>
                <Text style={{ fontWeight: "700" }}>{t.who === "agent" ? "AI: " : "Vendor: "}</Text>
                {t.text}
              </Text>
            ))}
        </View>
      ))}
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
  const [deadline, setDeadline] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<Record<string, Line>>({});

  const chosen = products.data?.filter((p) => p.id in lines) ?? [];
  const term = search.trim().toLowerCase();
  const matches = (products.data ?? [])
    .filter((p) => !(p.id in lines) && `${p.name} ${p.sku}`.toLowerCase().includes(term))
    .slice(0, 8);
  const badDate = deadline !== "" && !/^\d{4}-\d{2}-\d{2}$/.test(deadline);
  const ready =
    Boolean(supplierId) &&
    !badDate &&
    chosen.length > 0 &&
    chosen.every((p) => resolveLine(lines[p.id]!, p.unitOfMeasure));
  const change = (id: string, patch: Partial<Line>) =>
    setLines((all) => ({ ...all, [id]: { ...all[id]!, ...patch } }));

  const place = useMutation({
    mutationFn: () =>
      api<{ order: { poNumber: string }; emailed: boolean }>("/api/vendor-orders", {
        method: "POST",
        body: {
          supplierId,
          notes,
          ...(deadline ? { deadline } : {}),
          items: chosen.map((p) => ({
            productId: p.id,
            ...resolveLine(lines[p.id]!, p.unitOfMeasure)!,
          })),
        },
      }),
    onSuccess: (r) =>
      onPlaced(`${r.order.poNumber} placed.${r.emailed ? " The vendor was emailed." : ""}`),
  });

  if (!vendors.length) return <Message text="Add a vendor first, under Vendors." error />;

  return (
    <>
      <Card>
        <Text style={styles.heading}>1. Vendor</Text>
        <Chips
          value={supplierId}
          onChange={setSupplierId}
          options={vendors.map((v) => ({ value: v.id, label: v.name }))}
        />
      </Card>

      <Card>
        <Text style={styles.heading}>2. Products</Text>
        <Field label="Find a product" value={search} onChangeText={setSearch} autoCorrect={false} />
        <Chips
          value=""
          onChange={(id) => {
            const unit = products.data?.find((p) => p.id === id)?.unitOfMeasure ?? "UNIT";
            setLines((all) => ({
              ...all,
              [id]: { pack: "LOOSE", count: "", contents: "", boxes: "", unit },
            }));
          }}
          options={matches.map((p) => ({ value: p.id, label: `+ ${p.name}` }))}
        />
        {chosen.map((p) => {
          const line = lines[p.id]!;
          const resolved = resolveLine(line, p.unitOfMeasure);
          const units = unitsFor(p.unitOfMeasure);
          const holder = line.pack === "PALLET" ? "box" : packName(line.pack, 1);
          return (
            <View key={p.id} style={{ gap: 8, borderTopWidth: 1, borderColor: colors.border, paddingTop: 10 }}>
              <Text style={[styles.text, { fontWeight: "700" }]}>{p.name}</Text>
              <Text style={styles.label}>Packaging</Text>
              <Chips<Line["pack"]>
                value={line.pack}
                onChange={(pack) => change(p.id, { pack, contents: "", boxes: "" })}
                options={[
                  { value: "LOOSE", label: "Loose" },
                  ...PACK_TYPES.map((type) => ({
                    value: type,
                    label: type === "BOX" ? "Box / carton" : type[0] + type.slice(1).toLowerCase(),
                  })),
                ]}
              />
              {units.length > 1 && (
                <Chips
                  value={line.unit}
                  onChange={(unit) => change(p.id, { unit })}
                  options={units.map((u) => ({ value: u, label: u }))}
                />
              )}
              <Field
                label={line.pack === "LOOSE" ? `Quantity (${line.unit})` : `Number of ${packName(line.pack, 2)}`}
                keyboardType="number-pad"
                value={line.count}
                onChangeText={(count) => change(p.id, { count })}
              />
              {line.pack === "PALLET" && (
                <Field
                  label="Boxes on one pallet"
                  keyboardType="number-pad"
                  value={line.boxes}
                  onChangeText={(boxes) => change(p.id, { boxes })}
                />
              )}
              {line.pack !== "LOOSE" && (
                <Field
                  label={`${line.unit} in one ${holder}`}
                  keyboardType="decimal-pad"
                  value={line.contents}
                  onChangeText={(contents) => change(p.id, { contents })}
                />
              )}
              {resolved && (
                <Message
                  text={`Total: ${describeQuantity({
                    unit: p.unitOfMeasure,
                    boxSize: null,
                    packType: null,
                    packInner: null,
                    ...resolved,
                  })}`}
                />
              )}
              {!resolved && line.count !== "" && (line.pack === "LOOSE" || line.contents !== "") && (
                <Text style={styles.muted}>It must come to a whole number of {p.unitOfMeasure}.</Text>
              )}
              <Button
                title="Remove"
                outline
                onPress={() =>
                  setLines((all) => Object.fromEntries(Object.entries(all).filter(([id]) => id !== p.id)))
                }
              />
            </View>
          );
        })}
      </Card>

      <Card>
        <Text style={styles.heading}>3. Deliver by</Text>
        <Chips
          value={deadline}
          onChange={setDeadline}
          options={[
            { value: daysFromNow(1), label: "Tomorrow" },
            { value: daysFromNow(3), label: "3 days" },
            { value: daysFromNow(7), label: "1 week" },
            { value: daysFromNow(15), label: "15 days" },
          ]}
        />
        <Field label="Or type a date (YYYY-MM-DD)" value={deadline} onChangeText={setDeadline} autoCorrect={false} />
        {badDate && <Message text="Write the date as YYYY-MM-DD." error />}
        <Field label="Message to the vendor (optional)" value={notes} onChangeText={setNotes} maxLength={500} />
        {place.error && <Message text={place.error.message} error />}
        <Button
          title="Place order"
          icon="send"
          busy={place.isPending}
          disabled={!ready}
          onPress={() => place.mutate()}
        />
      </Card>
    </>
  );
}

const emptyVendor = { name: "", contactName: "", email: "", phone: "" };

function VendorList({
  vendors,
  onMessage,
}: {
  vendors: Vendor[];
  onMessage: (message: string) => void;
}) {
  /** The vendor being edited, "new" while adding one, or empty. */
  const [editing, setEditing] = useState("");
  const [form, setForm] = useState(emptyVendor);
  const set = (key: keyof typeof emptyVendor) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const save = useMutation({
    mutationFn: () =>
      editing === "new"
        ? api("/api/suppliers", { method: "POST", body: form })
        : api(`/api/suppliers/${editing}`, { method: "PATCH", body: form }),
    onSuccess: () => {
      onMessage(editing === "new" ? `${form.name} added. Now send them an invite.` : "Saved.");
      setEditing("");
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
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/suppliers/${id}`, { method: "DELETE" }),
    onSuccess: () => onMessage("Vendor deleted."),
  });
  const error = invite.error ?? remove.error;

  const edit = (id: string, values: typeof emptyVendor) => {
    save.reset();
    setForm(values);
    setEditing(id);
  };

  const fields = (
    <>
      <Field label="Company name" value={form.name} onChangeText={set("name")} />
      <Field label="Contact person" value={form.contactName} onChangeText={set("contactName")} />
      <Field
        label="Email (they sign in with it)"
        value={form.email}
        onChangeText={set("email")}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <Field label="Phone" value={form.phone} onChangeText={set("phone")} keyboardType="phone-pad" />
      {save.error && <Message text={save.error.message} error />}
      <Button
        title="Save"
        busy={save.isPending}
        disabled={form.name.trim().length < 2 || !form.email.includes("@")}
        onPress={() => save.mutate()}
      />
      <Button title="Cancel" outline onPress={() => setEditing("")} />
    </>
  );

  return (
    <>
      {editing === "new" ? (
        <Card>
          <Text style={styles.heading}>New vendor</Text>
          {fields}
        </Card>
      ) : (
        <Button title="Add vendor" icon="add" onPress={() => edit("new", emptyVendor)} />
      )}
      {error && <Message text={error.message} error />}
      {vendors.map((v) => (
        <Card key={v.id}>
          <Text style={styles.heading}>{v.name}</Text>
          <Text style={styles.muted}>
            {[v.contactName, v.email, v.phone].filter(Boolean).join(" · ") || "No contact details"}
          </Text>
          <Text style={{ color: v.userId ? colors.green : colors.amber, fontWeight: "700", fontSize: 12 }}>
            {v.userId ? "Invited" : "Not invited"}
          </Text>
          {editing === v.id ? (
            fields
          ) : (
            <>
              {v.email && (
                <Button
                  title={v.userId ? "Resend password" : "Send invite"}
                  icon="mail-outline"
                  outline
                  busy={invite.isPending && invite.variables === v.id}
                  onPress={() => invite.mutate(v.id)}
                />
              )}
              <Button
                title="Edit details"
                icon="create-outline"
                outline
                onPress={() =>
                  edit(v.id, {
                    name: v.name,
                    contactName: v.contactName ?? "",
                    email: v.email ?? "",
                    phone: v.phone ?? "",
                  })
                }
              />
              <Button
                title="Delete"
                icon="trash-outline"
                outline
                busy={remove.isPending && remove.variables === v.id}
                onPress={() =>
                  Alert.alert(`Delete ${v.name}?`, "Their sign-in stops working.", [
                    { text: "Cancel", style: "cancel" },
                    { text: "Delete", style: "destructive", onPress: () => remove.mutate(v.id) },
                  ])
                }
              />
            </>
          )}
        </Card>
      ))}
    </>
  );
}
