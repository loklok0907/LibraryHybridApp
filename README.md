# Library backend

**Requires:** Node.js 18+, PostgreSQL (service running).

---

## English

### 1. Create `.env` (next to `package.json`)

Set at least: `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET` (any long random string).  
`DB_NAME` must match the database you create (often `library_system`).

### 2. Create DB and load data (from `library-backend`)

Adjust the `psql` path if needed. This recreates `library_system` locally — dev only.

```bash
psql -U postgres -d postgres -f library_system.sql
psql -U postgres -d library_system -f library_data.sql
```

### 3. Install, build, run

```bash
cd library-backend
npm install
cd client && npm install && npm run build && cd ..
npm start
```

Open **http://localhost:3000** in your browser.

**This is the React app.** The `npm run build` step produces `client/dist/`; the Node server on **3000** serves that build **and** the `/api` backend in one place. **5173** is only for local Vite dev (`npm run dev` inside `client`) — not what you share with others. To show someone on the same Wi‑Fi, use the URL printed in the terminal (e.g. `http://192.168.x.x:3000`).

---

## 中文

### 1. 設定 `.env`（與 `package.json` 同層）

至少要有：`DB_NAME`、`DB_USER`、`DB_PASSWORD`、`JWT_SECRET`（任意長隨機字串）。  
資料庫名稱需與你接下來建立的資料庫一致（範例常用 `library_system`）。

### 2. 建立資料庫與資料（專案目錄 `library-backend` 下執行）

依你的環境調整 `psql` 路徑；會重建本機 `library_system`，僅適合開發用。

```bash
psql -U postgres -d postgres -f library_system.sql
psql -U postgres -d library_system -f library_data.sql
```

### 3. 安裝、建置、啟動

```bash
cd library-backend
npm install
cd client && npm install && npm run build && cd ..
npm start
```

瀏覽器開啟：**http://localhost:3000**

**你給別人看的畫面就是 React。** `npm run build` 會產生 `client/dist/`，後端在 **3000** 埠同時提供「建置後的 React 網頁」和 **API**，所以用 3000 才對。**5173** 只有本機用 Vite 開發（`client` 裡 `npm run dev`）時才會用到，不是給別人試用的正式網址。同一區網要給別人開，請用終端機印出的區網 IP（例如 `http://192.168.x.x:3000`）。

---

### More

- If the catalog is empty, run `npm run seed` from `library-backend` (adds sample books when `resources` is empty).  
  首頁沒有書、顯示 0 本：在 `library-backend` 執行 `npm run seed`。
- Legacy UI: **http://localhost:3000/classic** — 舊版介面同上。
- Dev with HMR: second terminal `cd client && npm run dev` → **http://localhost:5173** (keep backend `npm run dev` or `npm start` running).  
  開發時前端熱重載：另開終端 `cd client && npm run dev`，開 **http://localhost:5173**（後端需同時跑）。
