// =====================================================================
// 財富管理知識庫 — Google 帳號登入與 Supabase 權限管理模組
// 比照 questioning-ability-kb 架構：
//   • 可見式 #authGate 登入閘門（避免 GIS 按鈕在 display:none 容器中失效）
//   • Google Identity Services (ID Token + SHA-256 Nonce + use_fedcm_for_prompt: false)
//   • Supabase wmkb_bootstrap() SECURITY DEFINER RPC 驗證
//   • 管理者：davidyeh51@gmail.com；其他 Google 登入者：user 使用者
// =====================================================================
(function () {
  const CFG = window.WMKB_CONFIG;
  const sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: CFG.STORAGE_KEY
    }
  });

  window.WMKB_SB = sb;
  let currentUser = null;
  let currentNonce = "";
  let gisInitialized = false;

  async function generateNoncePair() {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const raw = btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    const hashed = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    return { raw, hashed };
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  function formatAuthError(msg) {
    if (!msg) return "";
    if (msg.includes("not_whitelisted")) return msg.replace(/^.*not_whitelisted:\s*/, "");
    if (msg.includes("not_authenticated")) return msg.replace(/^.*not_authenticated:\s*/, "");
    return msg;
  }

  function setAuthError(msg) {
    const el = document.getElementById("authError") || document.getElementById("auth-feedback-msg");
    if (!el) return;
    if (!msg) {
      el.textContent = "";
      el.classList.add("hidden");
      return;
    }
    el.textContent = msg;
    el.classList.remove("hidden");
    el.style.color = "#B91C1C";
    el.style.background = "#FEF2F2";
    el.style.borderColor = "#FECACA";
  }

  function setAuthLoading(show) {
    const el = document.getElementById("authLoading");
    if (el) el.classList.toggle("hidden", !show);
  }

  function showGate(show) {
    const gate = document.getElementById("authGate");
    const app = document.getElementById("appShell");
    if (gate) gate.classList.toggle("hidden", !show);
    if (app) app.classList.toggle("hidden", show);
  }

  function renderAuthHeader() {
    const slot = document.getElementById("auth-status-slot");
    const adminSection = document.getElementById("admin-panel-section");
    if (!slot) return;

    if (currentUser) {
      const isAdmin = currentUser.role === "admin";
      slot.innerHTML = `
        <div class="user-pill">
          <span>${escapeHtml(currentUser.name || currentUser.email)}</span>
          <span class="role-badge ${isAdmin ? "admin" : ""}">${isAdmin ? "管理者" : "使用者"}</span>
        </div>
        <button type="button" class="btn btn-ghost-light btn-sm" id="btn-logout">登出</button>
      `;
      if (adminSection) adminSection.classList.toggle("hidden", !isAdmin);
    } else {
      slot.innerHTML = `<button type="button" class="btn btn-primary btn-sm" id="btn-open-login">Google 帳號登入</button>`;
      if (adminSection) adminSection.classList.add("hidden");
    }
  }

  async function runBootstrap() {
    const { data: { session } } = await sb.auth.getSession();
    if (!session) {
      currentUser = null;
      renderAuthHeader();
      showGate(true);
      initGisButton(0);
      return null;
    }

    setAuthLoading(true);
    setAuthError("");
    const { data, error } = await sb.rpc("wmkb_bootstrap");
    setAuthLoading(false);

    if (error) {
      console.warn("wmkb_bootstrap error:", error.message);
      await sb.auth.signOut().catch(() => {});
      currentUser = null;
      renderAuthHeader();
      showGate(true);
      setAuthError(formatAuthError(error.message));
      initGisButton(0);
      return null;
    }

    currentUser = data.member;
    if (window.location.hash.includes("access_token") || window.location.search.includes("code=")) {
      history.replaceState(null, "", window.location.pathname);
    }

    renderAuthHeader();
    showGate(false);
    window.dispatchEvent(new CustomEvent("wmkb:auth-changed", { detail: currentUser }));
    window.dispatchEvent(new CustomEvent("wmkb:bootstrapped", { detail: data }));
    return data;
  }

  async function initGisButton(attempt = 0) {
    const wrap = document.getElementById("gis-button-wrap");
    const oauthBtn = document.getElementById("googleOauthBtn");

    if (oauthBtn && !oauthBtn.dataset.bound) {
      oauthBtn.dataset.bound = "1";
      oauthBtn.addEventListener("click", signInWithSupabaseOAuth);
    }

    if (!wrap) return;

    if (!window.google?.accounts?.id) {
      if (attempt < 25) {
        return setTimeout(() => initGisButton(attempt + 1), 200);
      }
      if (oauthBtn) oauthBtn.classList.remove("hidden");
      return;
    }

    try {
      if (!gisInitialized) {
        const pair = await generateNoncePair();
        currentNonce = pair.raw;
        window.google.accounts.id.initialize({
          client_id: CFG.GOOGLE_CLIENT_ID,
          nonce: pair.hashed,
          use_fedcm_for_prompt: false,
          auto_select: false,
          callback: async (resp) => {
            if (!resp?.credential) {
              return setAuthError("未取得 Google 登入憑證，請再試一次。");
            }
            setAuthError("");
            setAuthLoading(true);
            const { error } = await sb.auth.signInWithIdToken({
              provider: "google",
              token: resp.credential,
              nonce: currentNonce
            });
            setAuthLoading(false);
            if (error) {
              setAuthError("Google 登入驗證失敗：" + error.message);
              if (oauthBtn) oauthBtn.classList.remove("hidden");
              return;
            }
            closeAuthModal();
            await runBootstrap();
          }
        });
        gisInitialized = true;
      }

      wrap.innerHTML = "";
      window.google.accounts.id.renderButton(wrap, {
        type: "standard",
        theme: "filled_blue",
        size: "large",
        text: "signin_with",
        shape: "pill",
        logo_alignment: "left",
        locale: "zh_TW",
        width: 280
      });
      if (oauthBtn) oauthBtn.classList.remove("hidden");
    } catch (e) {
      console.warn("GIS init error:", e);
      if (oauthBtn) oauthBtn.classList.remove("hidden");
    }
  }

  async function signInWithSupabaseOAuth() {
    setAuthError("");
    setAuthLoading(true);
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: { prompt: "select_account" }
      }
    });
    if (error) {
      setAuthLoading(false);
      setAuthError("Google OAuth 啟動失敗：" + error.message);
    }
  }

  async function signOut() {
    await sb.auth.signOut().catch(() => {});
    if (window.google?.accounts?.id) {
      try { window.google.accounts.id.disableAutoSelect(); } catch (_e) {}
    }
    currentUser = null;
    gisInitialized = false;
    renderAuthHeader();
    showGate(true);
    initGisButton(0);
    window.dispatchEvent(new CustomEvent("wmkb:auth-changed", { detail: null }));
  }

  function openAuthModal() {
    const modal = document.getElementById("auth-modal");
    if (modal) {
      modal.classList.remove("hidden");
      initGisButton(0);
    }
  }

  function closeAuthModal() {
    const modal = document.getElementById("auth-modal");
    if (modal) modal.classList.add("hidden");
  }

  async function init() {
    if (!window._wmkbLoginDelegated) {
      window._wmkbLoginDelegated = true;
      document.addEventListener("click", (e) => {
        if (e.target.closest("#btn-open-login")) openAuthModal();
        else if (e.target.closest("#btn-logout")) signOut();
      });
    }
    return await runBootstrap();
  }

  window.WMKB_AUTH = {
    init,
    getUser: () => currentUser,
    isAdmin: () => !!(currentUser && currentUser.role === "admin"),
    getSupabase: () => sb,
    openAuthModal,
    closeAuthModal,
    signInWithSupabaseOAuth,
    signOut,
    escapeHtml
  };
})();
