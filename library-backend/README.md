## 1.去env：把 DB_PASSWORD 設成你本機 PostgreSQL（通常使用者是 postgres）的密碼。

## 2. 建立資料庫與資料表

請先確認 **PostgreSQL 已安裝且服務已啟動**。

在終端機進入本專案目錄（`library-backend`），依序執行（會刪除並重建 `library_system` 資料庫，僅適合本機開發）：

```bash
psql -U postgres -f library_system.sql
psql -U postgres -d library_system -f library_data.sql
```

若 Windows 出現編碼錯誤，可先執行：`chcp 65001` 與 `set PGCLIENTENCODING=UTF8` 再跑上面指令。

## 3. 安裝依賴並啟動 Node

```bash
npm install
npm start
```

## 4. 開啟網站

瀏覽器打開：**http://localhost:3000**
"# LibraryHybridApp" 
