// =====================================================================
// 財富管理知識庫 — 10 分鐘簡報播放器、書籤與家庭共讀筆記
// =====================================================================
(function () {
  const CFG = window.WMKB_CONFIG;
  let slides = [];
  let current = 0;
  let timerSec = 600;
  let timerId = null;
  const bookId = document.body.dataset.bookId || "bk01";

  async function boot() {
    await window.WMKB_AUTH.init();
    slides = Array.from(document.querySelectorAll(".slide"));
    if (slides.length === 0) return;

    buildDots();
    bindNav();
    bindTimer();
    bindNotes();

    const hashMatch = window.location.hash.match(/slide-(\d+)/);
    const startIdx = hashMatch ? Math.min(Math.max(parseInt(hashMatch[1], 10) - 1, 0), slides.length - 1) : 0;
    goTo(startIdx);

    window.addEventListener("wmkb:auth-changed", loadNotes);
    loadNotes();
  }

  function buildDots() {
    const strip = document.getElementById("dot-strip");
    if (!strip) return;
    strip.innerHTML = slides
      .map((_, i) => `<button type="button" class="dot-btn" data-idx="${i}">${i + 1}</button>`)
      .join("");
    strip.querySelectorAll(".dot-btn").forEach((btn) => {
      btn.addEventListener("click", () => goTo(parseInt(btn.dataset.idx, 10)));
    });
  }

  function goTo(idx) {
    current = Math.min(Math.max(idx, 0), slides.length - 1);
    slides.forEach((s, i) => s.classList.toggle("active", i === current));
    document.querySelectorAll(".dot-btn").forEach((b, i) => b.classList.toggle("active", i === current));

    const counter = document.getElementById("slide-counter");
    if (counter) counter.textContent = `第 ${current + 1} / ${slides.length} 頁`;
    const fill = document.getElementById("progress-fill");
    if (fill) fill.style.width = `${((current + 1) / slides.length) * 100}%`;

    const prev = document.getElementById("btn-prev");
    const next = document.getElementById("btn-next");
    if (prev) prev.disabled = current === 0;
    if (next) next.disabled = current === slides.length - 1;

    history.replaceState(null, "", `#slide-${current + 1}`);
    window.scrollTo({ top: 0, behavior: "smooth" });
    updateBookmarkButton();
    renderNotesForSlide();
  }

  function bindNav() {
    document.getElementById("btn-prev")?.addEventListener("click", () => goTo(current - 1));
    document.getElementById("btn-next")?.addEventListener("click", () => goTo(current + 1));
    document.getElementById("btn-bookmark")?.addEventListener("click", toggleBookmark);

    document.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") goTo(current + 1);
      if (e.key === "ArrowLeft" || e.key === "PageUp") goTo(current - 1);
    });
  }

  function bindTimer() {
    const disp = document.getElementById("deck-timer");
    const toggle = document.getElementById("btn-timer");
    if (!disp || !toggle) return;

    function fmt(s) {
      const m = Math.floor(s / 60);
      const r = s % 60;
      return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
    }
    disp.textContent = fmt(timerSec);
    toggle.addEventListener("click", () => {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
        toggle.textContent = "開始 10 分鐘計時";
      } else {
        toggle.textContent = "暫停計時";
        timerId = setInterval(() => {
          if (timerSec > 0) timerSec -= 1;
          disp.textContent = fmt(timerSec);
        }, 1000);
      }
    });
  }

  function getLocalBookmarks() {
    try { return JSON.parse(localStorage.getItem(CFG.LOCAL_BOOKMARKS_KEY) || "[]"); }
    catch (_e) { return []; }
  }
  function saveLocalBookmarks(list) {
    localStorage.setItem(CFG.LOCAL_BOOKMARKS_KEY, JSON.stringify(list));
  }
  function isBookmarked(slideNo) {
    return getLocalBookmarks().some((b) => b.book_id === bookId && b.slide_no === slideNo);
  }
  function updateBookmarkButton() {
    const btn = document.getElementById("btn-bookmark");
    if (!btn) return;
    const marked = isBookmarked(current + 1);
    btn.textContent = marked ? "★ 已收藏本頁" : "☆ 收藏本頁";
  }
  async function toggleBookmark() {
    const slideNo = current + 1;
    let list = getLocalBookmarks();
    const exists = list.some((b) => b.book_id === bookId && b.slide_no === slideNo);
    if (exists) {
      list = list.filter((b) => !(b.book_id === bookId && b.slide_no === slideNo));
    } else {
      list.push({ book_id: bookId, slide_no: slideNo, label: `第 ${slideNo} 頁` });
    }
    saveLocalBookmarks(list);
    updateBookmarkButton();

    const sb = window.WMKB_AUTH.getSupabase();
    const u = window.WMKB_AUTH.getUser();
    if (sb && u) {
      try {
        if (exists) {
          await sb.from("wmkb_bookmarks").delete().eq("user_email", u.email).eq("book_id", bookId).eq("slide_no", slideNo);
        } else {
          await sb.from("wmkb_bookmarks").upsert([{ user_email: u.email, book_id: bookId, slide_no: slideNo, label: `第 ${slideNo} 頁` }]);
        }
      } catch (_e) {}
    }
  }

  let cachedNotes = [];
  async function loadNotes() {
    try {
      cachedNotes = JSON.parse(localStorage.getItem(CFG.LOCAL_NOTES_KEY) || "[]");
    } catch (_e) { cachedNotes = []; }

    const sb = window.WMKB_AUTH.getSupabase();
    const u = window.WMKB_AUTH.getUser();
    if (sb && u) {
      try {
        const { data, error } = await sb
          .from("wmkb_notes")
          .select("*")
          .eq("book_id", bookId)
          .order("created_at", { ascending: false });
        if (!error && Array.isArray(data)) {
          cachedNotes = data;
        }
      } catch (_e) {}
    }
    renderNotesForSlide();
  }

  function renderNotesForSlide() {
    const listEl = document.getElementById("slide-notes-list");
    if (!listEl) return;
    const slideNo = current + 1;
    const rows = cachedNotes.filter((n) => n.book_id === bookId && Number(n.slide_no) === slideNo);
    if (rows.length === 0) {
      listEl.innerHTML = `<p style="font-size:12.5px;color:#64748B;margin:6px 0 0;">本頁尚無家庭共讀筆記。歡迎在上方寫下心得或行動紀錄。</p>`;
      return;
    }
    listEl.innerHTML = rows
      .map(
        (n) => `
        <div style="border-bottom:1px solid #E2E8F0;padding:8px 0;font-size:13px;">
          <strong style="color:#0B1F3A;">${window.WMKB_AUTH.escapeHtml(n.author_name || n.author_email || "家庭成員")}</strong>
          <span style="color:#94A3B8;font-size:11.5px;margin-left:8px;">${new Date(n.created_at || Date.now()).toLocaleDateString("zh-TW")}</span>
          <div style="color:#334155;margin-top:3px;">${window.WMKB_AUTH.escapeHtml(n.content)}</div>
        </div>
      `
      )
      .join("");
  }

  function bindNotes() {
    const form = document.getElementById("slide-note-form");
    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ta = document.getElementById("slide-note-input");
      const content = ta.value.trim();
      if (!content) return;
      const u = window.WMKB_AUTH.getUser();
      const note = {
        book_id: bookId,
        slide_no: current + 1,
        author_email: u ? u.email : "local@family",
        author_name: u ? u.name : "本機預覽（未登入）",
        content,
        created_at: new Date().toISOString()
      };

      const sb = window.WMKB_AUTH.getSupabase();
      if (sb && u) {
        try {
          await sb.from("wmkb_notes").insert([{
            book_id: note.book_id,
            slide_no: note.slide_no,
            author_email: note.author_email,
            author_name: note.author_name,
            content: note.content
          }]);
        } catch (_e) {}
      }
      cachedNotes.unshift(note);
      localStorage.setItem(CFG.LOCAL_NOTES_KEY, JSON.stringify(cachedNotes.slice(0, 100)));
      ta.value = "";
      renderNotesForSlide();
    });
  }

  document.addEventListener("DOMContentLoaded", boot);
})();
