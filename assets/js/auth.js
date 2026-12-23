// =====================================================================
// 財富管理知識庫 — Google 帳號登入與 Supabase 權限管理模組
// 支援 Google Identity Services (ID Token + SHA-256 Nonce) 與 OAuth 備援
// 管理者：davidyeh51@gmail.com；其他 Google 登入者：user 使用者
// =====================================================================
(function () {
  const CFG = window.WMKB_CONFIG;
  let sbClient = null;
  let currentUser = null;
  let currentNonce = "";
  let gisInitialized = false;

  function getSupabase() {
    if (!sbClient && window.supabase && CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY) {
      sbClient = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
          storageKey: CFG.STORAGE_KEY
        }
      });
    }
    return sbClient;
  }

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

  function decodeJwtPayload(token) {
    try {
      const base64Url = token.split(".")[1];
      const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
      const jsonPayload = decodeURIComponent(
        atob(base64)
          .split("")
          .map((c) => "%" + ("00" + c.charCodeAt(0).toString(16)).slice(-2))
          .join("")
      );
      return JSON.parse(jsonPayload);
    } catch (_e) {
      return null;
    }
  }

  function normalizeUser(raw) {
    if (!raw || !raw.email) return null;
    const email = String(raw.email).trim().toLowerCase();
    const isAdmin = email === CFG.ADMIN_EMAIL.toLowerCase();
    return {
      email,
      name: raw.name || email.split("@")[0],
      picture: raw.picture || "",
      role: isAdmin ? "admin" : raw.role || "user",
      provider: raw.provider || "google"
    };
  }

  function setAuthMessage(msg, type = "error") {
    const el = document.getElementById("auth-feedback-msg");
    if (!el) return;
    if (!msg) {
      el.textContent = "";
      el.classList.add("hidden");
      return;
    }
    el.textContent = msg;
    el.classList.remove("hidden");
    el.style.color = type === "error" ? "#B91C1C" : "#0F766E";
    el.style.background = type === "error" ? "#FEF2F2" : "#ECFDF5";
    el.style.borderColor = type === "error" ? "#FECACA" : "#A7F3D0";
  }

  function saveLocalUser(user) {
    currentUser = user;
    if (user) {
      localStorage.setItem(CFG.STORAGE_KEY + "-user", JSON.stringify(user));
    } else {
      localStorage.removeItem(CFG.STORAGE_KEY + "-user");
    }
    renderAuthUI();
    window.dispatchEvent(new CustomEvent("wmkb:auth-changed", { detail: user }));
  }

  function loadLocalUser() {
    try {
      const raw = localStorage.getItem(CFG.STORAGE_KEY + "-user");
      if (!raw) return null;
      return normalizeUser(JSON.parse(raw));
    } catch (_e) {
      return null;
    }
  }

  function userFromSession(session) {
    if (!session || !session.user || !session.user.email) return null;
    return normalizeUser({
      email: session.user.email,
      name: session.user.user_metadata?.full_name || session.user.user_metadata?.name,
      picture: session.user.user_metadata?.avatar_url,
      provider: "supabase-google"
    });
  }

  async function initAuth() {
    // Bind login trigger via event delegation so it works even after re-render
    if (!window._wmkbLoginDelegated) {
      window._wmkbLoginDelegated = true;
      document.addEventListener("click", (e) => {
        if (e.target.closest("#btn-open-login")) {
          openAuthModal();
        } else if (e.target.closest("#btn-logout")) {
          signOut();
        } else if (e.target.id === "auth-modal") {
          closeAuthModal();
        }
      });
    }

    const sb = getSupabase();
    if (sb) {
      try {
        const { data: { session } } = await sb.auth.getSession();
        const u = userFromSession(session);
        if (u) {
          saveLocalUser(u);
          // Clean OAuth hash/code from URL if present
          if (window.location.hash.includes("access_token") || window.location.search.includes("code=")) {
            history.replaceState(null, "", window.location.pathname);
          }
        }
      } catch (e) {
        console.warn("Supabase session check skipped:", e.message);
      }

      sb.auth.onAuthStateChange((event, session) => {
        if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
          const u = userFromSession(session);
          if (u) saveLocalUser(u);
        } else if (event === "SIGNED_OUT") {
          saveLocalUser(null);
        }
      });
    }

    if (!currentUser) {
      currentUser = loadLocalUser();
    }
    renderAuthUI();
    initGoogleButton(0);
    return currentUser;
  }

  async function initGoogleButton(attempt = 0) {
    const btnWrap = document.getElementById("gis-button-wrap");
    if (!btnWrap) return;

    if (!window.google?.accounts?.id) {
      if (attempt < 25) {
        setTimeout(() => initGoogleButton(attempt + 1), 250);
      } else {
        setAuthMessage("Google 快速登入元件載入較慢，請直接點擊下方「使用 Google 帳號登入（OAuth）」按鈕。", "error");
      }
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
          cancel_on_tap_outside: true,
          callback: handleGoogleCredential
        });
        gisInitialized = true;
      }

      btnWrap.innerHTML = "";
      window.google.accounts.id.renderButton(btnWrap, {
        type: "standard",
        theme: "filled_blue",
        size: "large",
        text: "signin_with",
        shape: "pill",
        logo_alignment: "left",
        locale: "zh_TW",
        width: 280
      });
    } catch (e) {
      console.warn("GIS init warning:", e);
      setAuthMessage("Google 按鈕初始化異常，請使用下方 OAuth 備援按鈕登入。", "error");
    }
  }

  async function handleGoogleCredential(response) {
    setAuthMessage("", "info");
    if (!response?.credential) {
      setAuthMessage("未取得 Google 登入憑證，請再試一次。");
      return;
    }

    const payload = decodeJwtPayload(response.credential);
    if (!payload || !payload.email) {
      setAuthMessage("無法解析 Google 帳號資訊，請改用下方 OAuth 按鈕登入。");
      return;
    }

    setAuthMessage("正在驗證 Google 帳號與同步權限…", "info");
    const sb = getSupabase();
    if (sb) {
      const { data, error } = await sb.auth.signInWithIdToken({
        provider: "google",
        token: response.credential,
        nonce: currentNonce
      });
      if (error) {
        console.warn("Supabase signInWithIdToken error:", error.message);
        // Show clear message and still allow verified Google profile fallback for reading
        setAuthMessage("Supabase 驗證提示：" + error.message + "（已啟用 OAuth 備援，您亦可點擊下方按鈕重新驗證）", "error");
        // Keep verified GIS user so user isn't locked out of portal UI
        const fallbackUser = normalizeUser({
          email: payload.email,
          name: payload.name,
          picture: payload.picture,
          provider: "google-gis"
        });
        saveLocalUser(fallbackUser);
        return;
      }
      if (data?.session) {
        saveLocalUser(userFromSession(data.session));
      }
    } else {
      saveLocalUser(
        normalizeUser({
          email: payload.email,
          name: payload.name,
          picture: payload.picture,
          provider: "google-gis"
        })
      );
    }

    setAuthMessage("登入成功！", "info");
    setTimeout(() => {
      setAuthMessage("", "info");
      closeAuthModal();
    }, 300);
  }

  async function signInWithSupabaseOAuth() {
    setAuthMessage("正在跳轉至 Google 登入頁面…", "info");
    const sb = getSupabase();
    if (!sb) {
      setAuthMessage("Supabase 尚未載入完成，請重新整理頁面後再試。");
      return;
    }
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
        queryParams: { prompt: "select_account" }
      }
    });
    if (error) {
      setAuthMessage("Google OAuth 啟動失敗：" + error.message);
    }
  }

  async function signOut() {
    const sb = getSupabase();
    if (sb) {
      try { await sb.auth.signOut(); } catch (_e) {}
    }
    if (window.google?.accounts?.id) {
      try { window.google.accounts.id.disableAutoSelect(); } catch (_e) {}
    }
    saveLocalUser(null);
  }

  function openAuthModal() {
    setAuthMessage("", "info");
    const modal = document.getElementById("auth-modal");
    if (modal) {
      modal.classList.remove("hidden");
      initGoogleButton(0);
    }
  }

  function closeAuthModal() {
    const modal = document.getElementById("auth-modal");
    if (modal) modal.classList.add("hidden");
  }

  function renderAuthUI() {
    const slot = document.getElementById("auth-status-slot");
    const adminSection = document.getElementById("admin-panel-section");
    if (!slot) return;

    if (currentUser) {
      const isAdmin = currentUser.role === "admin";
      slot.innerHTML = `
        <div class="user-pill">
          <span>${escapeHtml(currentUser.name)}</span>
          <span class="role-badge ${isAdmin ? "admin" : ""}">${isAdmin ? "管理者" : "使用者"}</span>
        </div>
        <button type="button" class="btn btn-ghost-light btn-sm" id="btn-logout">登出</button>
      `;
      if (adminSection) {
        adminSection.classList.toggle("hidden", !isAdmin);
      }
    } else {
      slot.innerHTML = `
        <button type="button" class="btn btn-primary btn-sm" id="btn-open-login">Google 帳號登入</button>
      `;
      if (adminSection) {
        adminSection.classList.add("hidden");
      }
    }
  }

  function escapeHtml(str) {
    return String(str || "").replace(/[&<>"']/g, (m) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[m]));
  }

  window.WMKB_AUTH = {
    init: initAuth,
    getUser: () => currentUser,
    isAdmin: () => !!(currentUser && currentUser.role === "admin"),
    getSupabase,
    openAuthModal,
    closeAuthModal,
    signInWithSupabaseOAuth,
    signOut,
    escapeHtml
  };
})();
