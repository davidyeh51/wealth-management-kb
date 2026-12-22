# =====================================================================
# 財富管理知識庫 (wealth-management-kb) — 公開客戶端設定
# 安全原則：僅含公開 Supabase URL / Publishable Anon Key 與 Google Client ID
# 絕對不包含 service_role key 或任何後端私鑰；權限由 Supabase RLS 把關。
# =====================================================================
window.WMKB_CONFIG = {
  APP_NAME: "財富管理知識庫",
  SUBTITLE: "家庭團隊共享｜麥肯錫 10 分鐘結構化簡報",
  SUPABASE_URL: "https://cowljafosekwvxithwjd.supabase.co",
  SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNvd2xqYWZvc2Vrd3Z4aXRod2pkIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg2NTYzODcsImV4cCI6MjA5NDIzMjM4N30.c8YXP7EXDeTOw-mJEmnYZ_DJeZv6Qt6HVDzEf8J2K_I",
  GOOGLE_CLIENT_ID: "383996846126-nnif0oek12u5iat0j61tst9hfsulv2t4.apps.googleusercontent.com",
  ADMIN_EMAIL: "davidyeh51@gmail.com",
  STORAGE_KEY: "wealth-management-kb-auth",
  LOCAL_NOTES_KEY: "wealth-management-kb-notes",
  LOCAL_BOOKMARKS_KEY: "wealth-management-kb-bookmarks"
};
