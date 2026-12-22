# 財富管理知識庫 (`wealth-management-kb`)

> 對象：自己與家庭團隊成員 ｜ 架構：麥肯錫金字塔 10 分鐘完整簡報 × 7 張原創重繪 SVG × 全域關鍵字檢索 × Google 帳號登入（管理者：`davidyeh51@gmail.com`／一般使用者）× Supabase RLS × GitHub Pages

## 🌐 線上網址
- 首頁知識庫門戶：https://davidyeh51.github.io/wealth-management-kb/
- BK01《巴菲特之道（30週年全新升級版）》10 分鐘簡報：https://davidyeh51.github.io/wealth-management-kb/decks/bk01-buffett-way.html

## ✨ 核心特色
1. **可擴充多書單元架構**（`data/books.json` + Supabase `wmkb_books`）：
   - **BK01（已上線）**：《巴菲特之道（30週年全新升級版）》（15 頁・10 分鐘・7 張原創重繪 SVG・含蘋果案例與金錢心智）
   - **BK02–BK05（預留擴充）**：《快樂性感的百萬富翁》《主街百萬富翁》《張瀟雨·個人投資課》《李璞·給忙碌者的個人保險課》
2. **全域關鍵字即時搜尋**：跨投影片結論句、內文、關鍵字與名詞詞典即時檢索，點擊直跳對應頁碼。
3. **Google 帳號登入與角色控管**：
   - 支援 Google Identity Services（ID Token）與 Supabase Google OAuth。
   - 主管理者：`davidyeh51@gmail.com`（顯示「管理者」徽章並開啟成員管理中心）；其他 Google 登入者預設為「使用者」。
4. **Supabase RLS 資料同步**：
   - 完整 SQL 腳本位於 [`supabase/schema.sql`](./supabase/schema.sql)，含 `wmkb_members`、`wmkb_books`、`wmkb_notes`、`wmkb_bookmarks`、`wmkb_audit_logs` 五張資料表與嚴格 RLS 行級安全策略。
   - 前端僅使用公開 `anon key`，絕不含 `service_role key` 或任何私鑰。

## 🔒 安全提醒
- 請勿將任何 `.env`、服務金鑰或私鑰提交至此公開儲存庫。
