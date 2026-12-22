// =====================================================================
// 財富管理知識庫 — Google 帳號登入與 Supabase 權限管理模組
// 管理者：davidyeh51@gmail.com；其他 Google 登入者：user 使用者
// =====================================================================
(function () {
  const CFG = window.WMKB_CONFIG;
  let sbClient = null;
  let currentUser = null;

  function getSupabase() {
    if (!sbClient && window.supabase && CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY) {
      sbClient = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY);
    }
    return sbClient;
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
    } catch (e) {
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

  function saveLocalUser(user) {
    currentUser = user;
    if (user) {
      localStorage.setItem(CFG.STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(CFG.STORAGE_KEY);
    }
    window.dispatchEvent(new CustomEvent("wmkb:auth-changed", { detail: user }));
  }

  function loadLocalUser() {
    try {
      const raw = localStorage.getItem(CFG.STORAGE_KEY);
      if (!raw) return null;
      return normalizeUser(JSON.parse(raw));
    } catch (e) {
      return null;
    }
  }

  async function initAuth() {
    // 1. Check existing Supabase OAuth session first
    const sb = getSupabase();
    if (sb) {
      try {
        const { data: { session } } = await sb.auth.getSession();
        if (session && session.user && session.user.email) {
          const u = normalizeUser({
            email: session.user.email,
            name: session.user.user_metadata?.full_name || session.user.user_metadata?.name,
            picture: session.user.user_metadata?.avatar_url,
            provider: "supabase-google"
          });
          saveLocalUser(u);
        }
      } catch (e) {
        console.warn("Supabase session check skipped:", e.message);
      }
      sb.auth.onAuthStateChange((_event, session) => {
        if (session && session.user && session.user.email) {
          saveLocalUser(
            normalizeUser({
              email: session.user.email,
              name: session.user.user_metadata?.full_name || session.user.user_metadata?.name,
              picture: session.user.user_metadata?.avatar_url,
              provider: "supabase-google"
            })
          );
        }
      });
    }

    // 2. Fallback to stored Google Identity Services session
    if (!currentUser) {
      currentUser = loadLocalUser();
    }
    renderAuthUI();
    initGoogleButton();
    return currentUser;
  }

  function initGoogleButton() {
    const btnWrap = document.getElementById("gis-button-wrap");
    if (!btnWrap) return;
    if (!window.google || !window.google.accounts || !window.google.accounts.id) {
      // Retry briefly while GSI script loads
      setTimeout(initGoogleButton, 400);
      return;
    }
    try {
      window.google.accounts.id.initialize({
        client_id: CFG.GOOGLE_CLIENT_ID,
        callback: handleGoogleCredential,
        auto_select: false,
        cancel_on_tap_outside: true
      });
      btnWrap.innerHTML = "";
      window.google.accounts.id.renderButton(btnWrap, {
        theme: "filled_blue",
        size: "large",
        text: "signin_with",
        shape: "rectangular",
        locale: "zh_TW",
        width: 300
      });
    } catch (e) {
      console.warn("GIS init warning:", e);
    }
  }

  async function handleGoogleCredential(response) {
    const payload = decodeJwtPayload(response.credential);
    if (!payload || !payload.email) {
      alert("無法解析 Google 登入憑證，請重試。");
      return;
    }
    const user = normalizeUser({
      email: payload.email,
      name: payload.name,
      picture: payload.picture,
      provider: "google-gis"
    });

    // Try exchanging ID token with Supabase Auth if supported
    const sb = getSupabase();
    if (sb) {
      try {
        await sb.auth.signInWithIdToken({
          provider: "google",
          token: response.credential
        });
      } catch (e) {
        // Non-fatal: still allow local verified GIS session for read-only knowledge base
        console.warn("Supabase ID token exchange notice:", e.message);
      }
    }

    saveLocalUser(user);
    closeAuthModal();
    renderAuthUI();
  }

  async function signInWithSupabaseOAuth() {
    const sb = getSupabase();
    if (!sb) {
      alert("Supabase 尚未載入完成，請稍後再試。");
      return;
    }
    const redirectTo = window.location.origin + window.location.pathname;
    const { error } = await sb.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo }
    });
    if (error) {
      alert("Google OAuth 啟動失敗：" + error.message);
    }
  }

  async function signOut() {
    const sb = getSupabase();
    if (sb) {
      try { await sb.auth.signOut(); } catch (_e) {}
    }
    if (window.google && window.google.accounts && window.google.accounts.id) {
      try { window.google.accounts.id.disableAutoSelect(); } catch (_e) {}
    }
    saveLocalUser(null);
    renderAuthUI();
  }

  function openAuthModal() {
    const modal = document.getElementById("auth-modal");
    if (modal) {
      modal.classList.remove("hidden");
      initGoogleButton();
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
      document.getElementById("btn-logout")?.addEventListener("click", signOut);
      if (adminSection) {
        adminSection.classList.toggle("hidden", !isAdmin);
      }
    } else {
      slot.innerHTML = `
        <button type="button" class="btn btn-primary btn-sm" id="btn-open-login">Google 帳號登入</button>
      `;
      document.getElementById("btn-open-login")?.addEventListener("click", openAuthModal);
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
