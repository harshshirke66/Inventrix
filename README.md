<p align="center">
  <img src=".github/readme/banner.svg" alt="Inventrix. Every box, every shelf, found." width="100%">
</p>

<p align="center">
  <a href="https://inventrix-nu.vercel.app"><img src="https://img.shields.io/badge/Open_the_live_app-DA1B2C?style=for-the-badge" alt="Open the live app"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js_15-111A2E?style=flat-square&logo=nextdotjs&logoColor=white" alt="Next.js 15">
  <img src="https://img.shields.io/badge/React_Native_(Expo)-111A2E?style=flat-square&logo=expo&logoColor=white" alt="React Native with Expo">
  <img src="https://img.shields.io/badge/FastAPI-111A2E?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
  <img src="https://img.shields.io/badge/PostgreSQL-111A2E?style=flat-square&logo=postgresql&logoColor=white" alt="PostgreSQL">
  <img src="https://img.shields.io/badge/Gemini_Live-111A2E?style=flat-square&logo=googlegemini&logoColor=white" alt="Gemini Live">
  <img src="https://img.shields.io/badge/Polygon_Amoy-111A2E?style=flat-square&logo=polygon&logoColor=white" alt="Polygon Amoy testnet">
</p>

<p align="center"><b>Intelligence behind every inventory.</b></p>

---

In a small warehouse, the stock register and the actual shelves slowly stop matching. After that, people rely on memory and phone calls. **Inventrix gives every box a barcode, every shelf a place on the map, and every late order a follow-up call.**

## 🗺️ See the warehouse, not a spreadsheet

Upload a blueprint or photos, or just type how many racks you have. You get a warehouse you can walk around in 3D, or read as a flat 2D plan. Drag anything that needs correcting.

<p align="center">
  <img src=".github/readme/warehouse-3d.jpg" alt="3D view of a warehouse with racks, pallets, loading docks, conveyor and office" width="100%">
</p>

<details>
<summary><b>Show the same warehouse in 2D</b></summary>
<br>
<img src=".github/readme/floor-map-2d.png" alt="2D floor map of the same warehouse" width="100%">
</details>

## 📞 The vendor follow-up that makes itself

Inventrix rings the vendor inside the app, talks in Hindi or English, and writes the answer on the order: how much has left, what is still pending and when it will arrive. Calls can be started by hand or on a schedule.

<table>
  <tr>
    <td width="72%" valign="top">
      <img src=".github/readme/order-follow-up.png" alt="Order page showing 30 of 75 units dispatched and the call summary">
      <p align="center"><sub>The order page after a call</sub></p>
    </td>
    <td width="28%" valign="top">
      <img src=".github/readme/incoming-call.png" alt="Incoming call screen in the vendor app">
      <p align="center"><sub>The vendor's phone</sub></p>
    </td>
  </tr>
</table>

## 🔁 One product, start to finish

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#ffffff","primaryTextColor":"#111a2e","primaryBorderColor":"#da1b2c","lineColor":"#26345c","clusterBkg":"#faf8f5","clusterBorder":"#d9d2c7","edgeLabelBackground":"#faf8f5"}}}%%
flowchart LR
    A([Order from vendor]) --> B([Follow-up call]) --> C([Receive boxes])
    C --> D([Scan into a bin]) --> E([Search on the map]) --> F([Pick and ship])
    A -. fingerprint .-> P[(Blockchain)]
    C -. fingerprint .-> P
```

## ✨ Everything it does

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>🏭 Warehouse</h3>
      2D and 3D map<br>Drag to edit the layout<br>How full each rack is<br>A separate workspace per organisation
    </td>
    <td width="33%" valign="top">
      <h3>📦 Stock</h3>
      Product photo, weight and unit<br>A printable barcode for every box<br>Scan to check in<br>Full movement history<br>Low-stock alerts and restocking
    </td>
    <td width="33%" valign="top">
      <h3>🔎 Orders and search</h3>
      Customer orders and picking<br>Find a product's rack and shelf<br>Help in tracing misplaced items
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>🤝 Vendors</h3>
      Orders by email with deadlines<br>Dispatch updates from the vendor<br>Pending quantity tracking<br>AI voice follow-up calls
    </td>
    <td valign="top">
      <h3>🧾 Paperwork</h3>
      Purchase order<br>Delivery challan<br>Tax invoice<br>Goods receipt note
    </td>
    <td valign="top">
      <h3>🔐 Proof</h3>
      Each order step is fingerprinted on the Polygon Amoy <i>testnet</i>. A QR check shows whether a record was changed later. No business data goes on chain.
    </td>
  </tr>
</table>

## 👥 Four people, four screens

| Role | Where | What they do |
|---|---|---|
| **Admin** | Web | Sets up the warehouse and adds people, one by one or from a CSV |
| **Warehouse manager** | Web and phone | Looks after stock, orders and picking |
| **Worker** | Phone | Scans boxes and finds products |
| **Vendor** | Phone | Sees orders, updates dispatch and takes follow-up calls |

## 🧩 How it fits together

```mermaid
%%{init: {"theme":"base","themeVariables":{"primaryColor":"#ffffff","primaryTextColor":"#111a2e","primaryBorderColor":"#da1b2c","lineColor":"#26345c","clusterBkg":"#faf8f5","clusterBorder":"#d9d2c7","edgeLabelBackground":"#faf8f5"}}}%%
flowchart TB
    subgraph People
      W[Web dashboard]
      M[Phone app]
    end
    N["Next.js server and API<br>(Vercel)"]
    W --> N
    M --> N
    N --> DB[(PostgreSQL<br>Neon)]
    N --> AI["FastAPI AI service<br>(Render)"]
    N --> G["Gemini and Groq<br>voice and summaries"]
    N --> C[(Polygon Amoy)]
    N --> E["Email and push alerts"]
```

| Folder | What is inside |
|---|---|
| [`web/`](web) | Next.js app: dashboard, landing page and the REST API, with Prisma |
| [`app/`](app) | Expo (React Native) app for managers, workers and vendors |
| [`ai/`](ai) | FastAPI service: map from photos, picking route, misplaced-item search |

## 🚀 Run it yourself

You need Node.js, pnpm, Python 3.11 and a PostgreSQL database (a free Neon one works, or `docker compose up -d`).

**1. Web app and API**

```bash
cp .env.example web/.env      # then fill in the values
cd web
pnpm install
npx prisma db push            # only on a new, empty database
pnpm dev                      # http://localhost:3000
```

The first account you register becomes an admin.

**2. AI service**

```bash
cd ai
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

**3. Phone app**

```bash
cd app
npm install
npm start
```

Set `EXPO_PUBLIC_API_URL` to your server's address. Incoming-call alerts need a development build (`eas build --profile development --platform android`) and your own Firebase project.

<details>
<summary><b>Settings</b></summary>
<br>

| Setting | Needed for |
|---|---|
| `DATABASE_URL`, `JWT_SECRET` | Running at all |
| `AI_SERVICE_URL`, `AI_SERVICE_API_KEY` | Talking to the AI service |
| `GEMINI_API_KEY` | Voice calls, and reading photos |
| `GROQ_API_KEY` | Call summaries |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Email to users and vendors |
| `CRON_SECRET` | Scheduled follow-up calls through `/api/cron/follow-ups` |
| `CHAIN_PRIVATE_KEY` | Blockchain proof. `node scripts/chain-wallet.mjs` makes a testnet wallet |

Never commit your `.env` files.

</details>

<details>
<summary><b>Checks</b></summary>

```bash
cd web && pnpm typecheck && pnpm lint && pnpm test
cd app && npm run typecheck
cd ai  && pytest
```

</details>

---

<p align="center">
  Built for <b>Srujan 2026</b> · <a href="LICENSE">MIT License</a>
</p>
