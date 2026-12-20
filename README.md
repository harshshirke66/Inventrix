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

---

In a small warehouse, the stock register and the actual shelves slowly stop matching. After that, people rely on memory and phone calls. **Inventrix gives every box a barcode, every shelf a place on the map, and every late order a follow-up call.**

## ▶️ Watch it in action

<p align="center">
  <a href="https://youtu.be/581XuJeKeWc"><img src=".github/readme/video-cover.jpg" alt="Lost a box? AI shows where. Watch the Inventrix video" width="82%"></a>
</p>

<p align="center">
  <a href="https://youtu.be/581XuJeKeWc"><img src="https://img.shields.io/badge/Watch_on_YouTube-DA1B2C?style=for-the-badge&logo=youtube&logoColor=white" alt="Watch on YouTube"></a>
</p>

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

## 📸 From the real app

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <img src=".github/readme/phone-best-shelf.jpg" alt="Phone screen suggesting a bin for a scanned box, with reasons">
      <p><sub>Scan a box, get the best shelf</sub></p>
    </td>
    <td width="33%" align="center" valign="top">
      <img src=".github/readme/phone-map.jpg" alt="The suggested bin highlighted on the 3D map on a phone">
      <p><sub>See it on the 3D map</sub></p>
    </td>
    <td width="33%" align="center" valign="top">
      <img src=".github/readme/phone-call-text.jpg" alt="Live AI call with a vendor, shown as text">
      <p><sub>The AI call, written down</sub></p>
    </td>
  </tr>
</table>

<p align="center">
  <img src=".github/readme/ai-detective.jpg" alt="AI Detective marking the bins to search on the 3D map" width="100%">
  <br><sub>AI Detective marks where to look for a missing item</sub>
</p>

<table>
  <tr>
    <td width="38%" align="center" valign="top">
      <img src=".github/readme/box-barcodes.jpg" alt="Five printable barcodes, one for each box">
      <p><sub>One barcode per box</sub></p>
    </td>
    <td width="62%" align="center" valign="top">
      <img src=".github/readme/purchase-order-qr.jpg" alt="Purchase order with a QR code">
      <p><sub>Purchase order with a QR check</sub></p>
    </td>
  </tr>
</table>

## 🧠 How the smart parts work

| Feature | How it decides |
|---|---|
| **Map from a picture** | A vision model reads the blueprint or photos and returns positions; the same data draws both 2D and 3D |
| **Best shelf** | A score out of 100: same product nearby (35), distance to the door (25), weight (20), free space (20) |
| **Missing item** | Ranks bins: nearness (40%), where the last handler was (30%), look-alike products (20%), unscanned boxes (10%) |
| **Picking route** | Nearest stop first, then improved with 2-opt |
| **Tamper check** | A SHA-256 chain of order steps, with each fingerprint sent to the Polygon Amoy testnet |

The shelf, missing-item and route logic are plain, explainable algorithms. AI models handle pictures, voice and call summaries. To protect the free AI quota, map reading and voice calls have daily limits.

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

<table>
  <tr>
    <td width="33%" align="center" valign="top">
      <h3>🖥️ <a href="web"><code>web/</code></a></h3>
      <b>Website and API</b><br>
      <sub>Next.js dashboard, landing page and REST API, with Prisma</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <h3>📱 <a href="app"><code>app/</code></a></h3>
      <b>Phone app</b><br>
      <sub>Expo (React Native) for managers, workers and vendors</sub>
    </td>
    <td width="33%" align="center" valign="top">
      <h3>🧠 <a href="ai"><code>ai/</code></a></h3>
      <b>AI service</b><br>
      <sub>FastAPI: map from photos, picking route, misplaced-item search</sub>
    </td>
  </tr>
</table>

## 🏆 Built in 24 hours

Inventrix was built at **Srujan 2026**, the hackathon at B. K. Birla College, Kalyan, associated with L&T EduTech.

**Team:** Harsh Shirke · Kritika Singh · Ishika Belel · Prabhat Singh

<br>

<p align="center">
  <img src=".github/readme/footer.svg" alt="Intelligence behind every inventory. Built for Srujan 2026." width="100%">
</p>

<p align="center">
  <a href="https://inventrix-nu.vercel.app"><img src="https://img.shields.io/badge/Open_the_live_app-DA1B2C?style=for-the-badge" alt="Open the live app"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/MIT_License-111A2E?style=for-the-badge" alt="MIT License"></a>
</p>
