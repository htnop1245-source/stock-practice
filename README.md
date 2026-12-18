# stock-practice：台股選股與進場價評估

Next.js（App Router）練習專案，整合台股公開資料，從基本面、技術面、籌碼面、新聞面分析個股並估算參考進場價。

## 功能

- **會員註冊／登入**：未登入無法使用；會員資料（姓名、性別、年齡）與登入狀態存在 MongoDB
- **快速選股**：上市＋上櫃全部股票，可依本益比、殖利率、淨值比、營收成長篩選
- **本週觀察族群**：綜合近一週四個面向，從三種觀點推薦族群與個股，並說明推薦原因
- **個股分析**：K 線與技術指標、財報與營收、三大法人與融資券、集保股權分散、相關新聞、進場價評估
- **我的訂閱**：訂閱有興趣的股票，設定目標價與備註

## 資料來源

臺灣證券交易所 OpenAPI、證券櫃檯買賣中心 OpenAPI、公開資訊觀測站、臺灣集中保管結算所、FinMind、Yahoo 股市與 Google 新聞 RSS。
所有分數與價格皆為規則式計算的參考值，不構成投資建議。

## 開始使用

1. 安裝套件：`npm install`
2. 在專案根目錄建立 `.env.local`（不會上傳到 Git）：

   ```
   MONGODB_URI=mongodb+srv://<帳號>:<密碼>@<叢集>/<資料庫名稱>
   FINMIND_TOKEN=<FinMind API token，可省略，但額度較少>
   ```

3. 啟動開發伺服器：`npm run dev`，開啟 http://localhost:3000

## 專案結構

- `lib/`：資料存取與分析（`twse/` 公開資料、`finmind/`、`news/`、`analysis/` 評分、`auth/` 會員）
- `src/app/(app)/`：需要登入的頁面；`src/app/(auth)/`：登入、註冊
- `src/app/api/`：API Route
- `src/proxy.ts`：登入檢查
