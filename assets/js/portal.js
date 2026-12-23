// =====================================================================
// 財富管理知識庫 — 首頁門戶、全域關鍵字搜尋與管理者中心
// =====================================================================
(function () {
  let allBooks = [];
  let searchIndex = [];
  let activeCategory = "全部";

  async function boot() {
    await window.WMKB_AUTH.init();
    await loadData();
    renderCategories();
    renderBooks();
    bindSearch();
    bindAdminActions();

    window.addEventListener("wmkb:bootstrapped", (e) => {
      const payload = e.detail;
      if (payload?.books?.length) {
        allBooks = payload.books;
        renderCategories();
        renderBooks();
        updateStats();
      }
      if (payload?.members?.length) {
        renderMembersTable(payload.members);
      }
    });
    window.addEventListener("wmkb:auth-changed", () => {
      if (window.WMKB_AUTH.getUser()) {
        syncBooksFromSupabase();
        loadMembersForAdmin();
      }
    });
    if (window.WMKB_AUTH.getUser()) {
      syncBooksFromSupabase();
      loadMembersForAdmin();
    }
  }

  async function loadData() {
    try {
      const [bRes, sRes] = await Promise.all([
        fetch("data/books.json"),
        fetch("data/search-index.json")
      ]);
      allBooks = await bRes.json();
      searchIndex = await sRes.json();
    } catch (e) {
      console.error("Failed to load local JSON:", e);
      allBooks = [];
      searchIndex = [];
    }
    updateStats();
  }

  async function syncBooksFromSupabase() {
    const sb = window.WMKB_AUTH.getSupabase();
    if (!sb) return;
    try {
      const { data, error } = await sb
        .from("wmkb_books")
        .select("*")
        .order("sort_order", { ascending: true });
      if (!error && Array.isArray(data) && data.length > 0) {
        allBooks = data;
        renderCategories();
        renderBooks();
        updateStats();
      }
    } catch (_e) {}
  }

  function updateStats() {
    const pubCount = allBooks.filter((b) => b.status === "published").length;
    const planCount = allBooks.filter((b) => b.status !== "published").length;
    const slidesTotal = allBooks.reduce((acc, b) => acc + (Number(b.slides_count) || 0), 0);
    const svgTotal = allBooks.reduce((acc, b) => acc + (Number(b.svg_count) || 0), 0);
    const setText = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.textContent = v;
    };
    setText("stat-published", pubCount);
    setText("stat-planned", planCount);
    setText("stat-slides", slidesTotal);
    setText("stat-svgs", svgTotal);
  }

  function renderCategories() {
    const wrap = document.getElementById("category-filters");
    if (!wrap) return;
    const cats = ["全部", ...new Set(allBooks.map((b) => b.category).filter(Boolean))];
    wrap.innerHTML = cats
      .map(
        (c) =>
          `<button type="button" class="chip ${c === activeCategory ? "active" : ""}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`
      )
      .join("");
    wrap.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCategory = btn.dataset.cat;
        renderCategories();
        renderBooks();
      });
    });
  }

  function renderBooks() {
    const grid = document.getElementById("book-grid");
    if (!grid) return;
    const list =
      activeCategory === "全部"
        ? allBooks
        : allBooks.filter((b) => b.category === activeCategory);

    if (list.length === 0) {
      grid.innerHTML = `<p style="color:#64748B;">此分類尚無書籍。</p>`;
      return;
    }

    grid.innerHTML = list
      .map((b) => {
        const isPub = b.status === "published" && b.deck_url;
        const tagsHtml = (b.tags || [])
          .slice(0, 5)
          .map((t) => `<span class="tag">${escapeHtml(t)}</span>`)
          .join("");
        const actionHtml = isPub
          ? `<a class="btn btn-navy btn-sm" href="${escapeHtml(b.deck_url)}">開啟 10 分鐘簡報 →</a>`
          : `<span style="font-size:12px;color:#94A3B8;">預留擴充槽位</span>`;

        return `
          <article class="book-card ${isPub ? "published" : "planned"}">
            <div>
              <div class="book-top">
                <span class="book-code">${escapeHtml(b.code)} · ${escapeHtml(b.category)}</span>
                <span class="status-pill ${isPub ? "published" : "planned"}">${isPub ? "已上線" : "規劃中"}</span>
              </div>
              <h3 class="book-title">${escapeHtml(b.title)}</h3>
              <div class="book-author">作者：${escapeHtml(b.author || "—")}</div>
              <div class="book-subtitle">${escapeHtml(b.subtitle || "")}</div>
              <p class="book-summary">${escapeHtml(b.summary || "")}</p>
              <div class="tag-row">${tagsHtml}</div>
            </div>
            <div class="book-meta">
              <span>${isPub ? `${b.slides_count} 頁 · ${b.duration_min} 分鐘 · ${b.svg_count} 張 SVG` : `預計 ${b.duration_min || 10} 分鐘導讀`}</span>
              ${actionHtml}
            </div>
          </article>
        `;
      })
      .join("");
  }

  function bindSearch() {
    const input = document.getElementById("kb-search-input");
    const clearBtn = document.getElementById("kb-search-clear");
    const resultsEl = document.getElementById("kb-search-results");
    if (!input || !resultsEl) return;

    function runSearch() {
      const q = input.value.trim();
      if (!q) {
        resultsEl.innerHTML = "";
        resultsEl.classList.add("hidden");
        return;
      }
      const ql = q.toLowerCase();
      const hits = searchIndex.filter((item) => {
        const hay = `${item.book_title} ${item.section} ${item.title} ${item.keywords} ${item.snippet}`.toLowerCase();
        return hay.includes(ql);
      });

      resultsEl.classList.remove("hidden");
      if (hits.length === 0) {
        resultsEl.innerHTML = `<div style="font-size:13px;color:#64748B;">找不到與「<strong>${escapeHtml(q)}</strong>」相符的簡報內容。</div>`;
        return;
      }

      resultsEl.innerHTML =
        `<div style="font-size:12px;color:#475569;">共找到 <strong>${hits.length}</strong> 筆相關投影片：</div>` +
        hits
          .map(
            (h) => `
            <a class="search-hit" href="${escapeHtml(h.url)}">
              <div class="hit-meta">${escapeHtml(h.book_title)} · 第 ${h.slide} 頁（${escapeHtml(h.section)}）</div>
              <div class="hit-title">${highlight(h.title, q)}</div>
              <div class="hit-snippet">${highlight(h.snippet, q)}</div>
            </a>
          `
          )
          .join("");
    }

    input.addEventListener("input", runSearch);
    clearBtn?.addEventListener("click", () => {
      input.value = "";
      runSearch();
      input.focus();
    });

    document.querySelectorAll("[data-quick-query]").forEach((chip) => {
      chip.addEventListener("click", () => {
        input.value = chip.dataset.quickQuery;
        runSearch();
      });
    });
  }

  function highlight(text, query) {
    const safe = escapeHtml(text);
    const qSafe = escapeHtml(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return safe.replace(new RegExp(`(${qSafe})`, "gi"), "<mark>$1</mark>");
  }

  function escapeHtml(s) {
    return window.WMKB_AUTH.escapeHtml(s);
  }

  function renderMembersTable(data) {
    const tbody = document.getElementById("admin-members-tbody");
    if (!tbody) return;
    tbody.innerHTML = (data || [])
      .map(
        (m) => `
        <tr>
          <td>${escapeHtml(m.email)}</td>
          <td>${escapeHtml(m.name)}</td>
          <td><span class="role-badge ${m.role === "admin" ? "admin" : ""}">${m.role === "admin" ? "管理者" : "使用者"}</span></td>
          <td>${m.active ? "啟用" : "停用"}</td>
        </tr>
      `
      )
      .join("");
  }

  async function loadMembersForAdmin() {
    if (!window.WMKB_AUTH.isAdmin()) return;
    const tbody = document.getElementById("admin-members-tbody");
    const sb = window.WMKB_AUTH.getSupabase();
    if (!tbody || !sb) return;
    try {
      const { data, error } = await sb
        .from("wmkb_members")
        .select("*")
        .order("created_at", { ascending: true });
      if (error) {
        tbody.innerHTML = `<tr><td colspan="4" style="color:#64748B;">尚未連線或尚未執行 schema.sql（${escapeHtml(error.message)}）。預設管理者：davidyeh51@gmail.com</td></tr>`;
        return;
      }
      renderMembersTable(data);
    } catch (_e) {}
  }

  function bindAdminActions() {
    const form = document.getElementById("admin-add-member-form");
    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!window.WMKB_AUTH.isAdmin()) return alert("僅管理者可新增成員。");
      const email = document.getElementById("member-email-input").value.trim().toLowerCase();
      const name = document.getElementById("member-name-input").value.trim();
      const role = document.getElementById("member-role-select").value;
      const sb = window.WMKB_AUTH.getSupabase();
      if (!sb || !email) return;
      const { error } = await sb.from("wmkb_members").upsert([{ email, name, role, active: true }]);
      if (error) return alert("儲存失敗：" + error.message);
      form.reset();
      loadMembersForAdmin();
    });
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
