## English

### 1. Environment

In `.env`, set `DB_PASSWORD` to your local PostgreSQL password (the user is often `postgres`).

### 2. Create the database and tables

Make sure **PostgreSQL is installed and the service is running**.

In a terminal, go to this project directory (`library-backend`) and run the following **in order** (this **drops and recreates** the `library_system` database—**local development only**). Pick **Windows** or **macOS** below.

#### Windows (Command Prompt)

```bat
cd /d d:\LibraryHybridApp\library-backend
"C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d postgres -f library_system.sql
cd /d d:\LibraryHybridApp\library-backend
chcp 65001
set PGCLIENTENCODING=UTF8
"C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d library_system -f library_data.sql
```

Adjust the `psql.exe` path and project folder if yours differ.

#### macOS (Terminal)

```bash
cd /path/to/LibraryHybridApp/library-backend

export PGCLIENTENCODING=UTF8
export LANG=en_US.UTF-8

psql -U postgres -d postgres -f library_system.sql
psql -U postgres -d library_system -f library_data.sql
```

If `psql` asks for a password, use the same two commands with `-W` on **both** lines (do not run the scripts twice):

```bash
psql -U postgres -d postgres -W -f library_system.sql
psql -U postgres -d library_system -W -f library_data.sql
```

If `psql` is not in your `PATH`, use the full path (e.g. Homebrew: `/opt/homebrew/bin/psql` on Apple Silicon, or `/usr/local/bin/psql` on Intel).

If you only created tables and **did not load sample books**, the home page will show **0** items. After `.env` is configured and the app can connect to the database, run from `library-backend`:

```bash
npm run seed
```

This inserts the same **6 sample books** as in `library_data.sql` when the `resources` table is empty (no users or loan records). For full demo accounts and loan data, run the full `library_data.sql` with `psql`.

### 3. Install dependencies and start Node

```bash
npm install
npm start
```

### 4. Open the site

Open **http://localhost:3000** in your browser. Do not open `index.html` via File Explorer using `file://`, or `/api` will not work. If you must work offline from files, set the backend URL in `public/index.html` inside `<meta name="api-base" content="http://127.0.0.1:3000" />`.

---

## 中文

### 1. 在 `.env`：把 `DB_PASSWORD` 設成你本機 PostgreSQL（通常使用者是 postgres）的密碼。

### 2. 建立資料庫與資料表

請先確認 **PostgreSQL 已安裝且服務已啟動**。

在終端機進入本專案目錄（`library-backend`），**依序**執行下列指令（會刪除並重建 `library_system` 資料庫，僅適合本機開發）。請依你的系統選 **Windows** 或 **macOS**。

#### Windows（命令提示字元）

```bat
cd /d d:\LibraryHybridApp\library-backend
"C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d postgres -f library_system.sql
cd /d d:\LibraryHybridApp\library-backend
chcp 65001
set PGCLIENTENCODING=UTF8
"C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -d library_system -f library_data.sql
```

請依實際安裝路徑調整 `psql.exe` 與專案資料夾路徑。

#### macOS（終端機）

```bash
cd /path/to/LibraryHybridApp/library-backend

export PGCLIENTENCODING=UTF8
export LANG=en_US.UTF-8

psql -U postgres -d postgres -f library_system.sql
psql -U postgres -d library_system -f library_data.sql
```

若登入 `postgres` 需要輸入密碼，請在**兩行** `psql` 都加上 `-W`（不要另外再跑一輪無 `-W` 的版本）：

```bash
psql -U postgres -d postgres -W -f library_system.sql
psql -U postgres -d library_system -W -f library_data.sql
```

若找不到 `psql`，請用完整路徑（例如 Homebrew：Apple Silicon 常為 `/opt/homebrew/bin/psql`，Intel 常為 `/usr/local/bin/psql`）。

若你只建了資料表、**忘了載入示範書籍**，首頁館藏會一直是 **0**。在設定好 `.env` 並能連上資料庫後，可在 `library-backend` 目錄執行：

```bash
npm run seed
```

此指令會在 `resources` 表為空時寫入與 `library_data.sql` 相同的 **6 本示範書**（不含使用者／借閱紀錄）。若要完整示範帳號與借閱資料，仍請用 `psql` 執行整份 `library_data.sql`。

### 3. 安裝依賴並啟動 Node

```bash
npm install
npm start
```

### 4. 開啟網站

瀏覽器打開：**http://localhost:3000**（請勿用檔案總管雙擊 `index.html` 以 `file://` 開啟，否則無法呼叫 `/api`。若必須離線開檔，請在 `public/index.html` 的 `<meta name="api-base" content="http://127.0.0.1:3000" />` 填入後端網址。）
