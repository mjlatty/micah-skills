// Inline comments for a visual variant lab: click any part of a variant, leave a note, and every
// note from every variant lands in one list the agent can read. Part of the variant-lab skill;
// wiring is in references/visual.md (any stack) and references/laravel.md (Blade).
//
// WARNING: this file must never contain a literal closing script tag, not even in a comment or a
// string. Projects inline it into a script element, and the first such tag ends the script there.
//
// Drop-in, no dependencies. Include it on lab pages only (never in a production build), either
// inlined or as a script element with src pointing here, plus:
//
//   data-endpoint="/__lab/comments"     where comments are stored (GET/PUT of the whole array)
//   data-skip="#lab-picker"             CSS selector for elements never commented on (default
//                                       #lab-picker); the Astro dev toolbar is always skipped
//   data-variant-params="v"             query params that name a variant, for the URL fallback
//
// - Comment mode: press C (or click "Comment"), hover to highlight, click an element, type, Save.
//   Esc leaves the mode. Cmd/Ctrl+Enter saves. Clicks on <html> or <body> are ignored.
// - Each comment is pinned to the element it was made on (CSS path + text snippet + offset), so
//   pins follow the layout across resizes and survive small markup changes.
// - Each comment records its variant. The variant is, in order: window.labCommentsVariant() if the
//   page defines it, else <meta name="lab-variant" content="...">, else the path plus the query
//   params listed in data-variant-params. Set the meta to the variant's on-screen label
//   ("B · #2 — Two columns, plan beside usage") so comments name variants the way the picker does.
// - "Comments" (or I) opens a panel with every comment across every variant, grouped by variant;
//   clicking one on another variant opens that variant and flashes its pin. "Copy as Markdown"
//   copies all of them, replies included.
// - Click a pin to read its comment, reply, resolve, edit or delete it. Replies are stored on the
//   comment as replies: [{ by, body, created }]; by is "user" from this UI, and the agent can add
//   its own with by: "agent" by editing the JSON file.
// - Storage: GET/PUT of the whole JSON array at data-endpoint (a dev-only route that writes
//   .context/lab/comments.json, so the agent reads the file directly). If the endpoint is missing,
//   comments stay in localStorage, the bar says "saved in this browser only", and "Copy as
//   Markdown" is the way to hand them over.
// UI lives in a shadow root on #lab-comments, so neither the page's styles nor a variant's can
// restyle it. Find it by that id in tests (other tools, like Astro's dev toolbar, use shadow roots
// too), and hide it in screenshots (scripts/shoot.mjs does).
(() => {
  if (window.__labComments) return;
  window.__labComments = true;

  const script = document.currentScript;
  const ENDPOINT = script?.dataset.endpoint || "/__lab/comments";
  const PARAMS = (script?.dataset.variantParams || "v")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  const STORE = "lab-comments";
  const SKIP = `${script?.dataset.skip || "#lab-picker"}, astro-dev-toolbar`;

  const variant = () => {
    if (typeof window.labCommentsVariant === "function") return String(window.labCommentsVariant());
    const meta = document.querySelector('meta[name="lab-variant"]');
    if (meta?.content) return meta.content;
    const url = new URL(location.href);
    const query = PARAMS.filter((p) => url.searchParams.has(p)).map(
      (p) => `${p}=${url.searchParams.get(p)}`,
    );
    return url.pathname + (query.length ? `?${query.join("&")}` : "");
  };
  const pageURL = () => {
    const url = new URL(location.href);
    url.hash = "";
    return url.pathname + url.search;
  };

  // ── Storage ──
  let comments = [];
  let remote = true;
  const load = async () => {
    try {
      const res = await fetch(ENDPOINT, { cache: "no-store" });
      if (!res.ok) throw new Error(res.status);
      comments = await res.json();
    } catch {
      remote = false;
      try {
        comments = JSON.parse(localStorage.getItem(STORE)) || [];
      } catch {
        comments = [];
      }
    }
  };
  const save = async () => {
    localStorage.setItem(STORE, JSON.stringify(comments));
    if (!remote) return;
    try {
      const res = await fetch(ENDPOINT, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(comments),
      });
      if (!res.ok) throw new Error(res.status);
    } catch {
      remote = false;
      render();
    }
  };

  // ── Anchoring ──
  const textOf = (el) =>
    (el.innerText || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const cssPath = (el) => {
    const parts = [];
    while (el && el.nodeType === 1 && el !== document.body) {
      if (el.id && !/^\d|astro|:/.test(el.id)) {
        parts.unshift(`#${CSS.escape(el.id)}`);
        break;
      }
      let part = el.localName;
      const parent = el.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.localName === el.localName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(el) + 1})`;
      }
      parts.unshift(part);
      el = parent;
    }
    return parts.join(" > ") || "body";
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const find = (c) => {
    let el = null;
    try {
      el = document.querySelector(c.selector);
    } catch {}
    if (el && visible(el) && (!c.text || textOf(el).startsWith(c.text.slice(0, 30)))) return el;
    if (c.text) {
      const head = c.text.slice(0, 40);
      const match = [...document.querySelectorAll(c.tag || "*")].find(
        (e) => visible(e) && textOf(e).startsWith(head),
      );
      if (match) return match;
    }
    return el && visible(el) ? el : null;
  };
  const describe = (c) => {
    const text = c.text ? `"${c.text.length > 70 ? `${c.text.slice(0, 70)}…` : c.text}"` : "";
    return [c.tag && `<${c.tag}>`, text].filter(Boolean).join(" ");
  };

  // ── UI ──
  const host = document.createElement("div");
  host.id = "lab-comments";
  host.style.cssText = "position:absolute;top:0;left:0;width:0;height:0;z-index:2147483000";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      * { box-sizing: border-box; font: 13px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
      .bar { position: fixed; left: 50%; bottom: 12px; translate: -50% 0; display: flex; gap: 4px; padding: 5px;
        border-radius: 10px; background: rgb(20 20 20 / 92%); color: #eee; box-shadow: 0 4px 16px rgb(0 0 0 / 25%); }
      button { padding: 4px 10px; border: 0; border-radius: 6px; color: #eee; background: #333; cursor: pointer; }
      button:hover { background: #444; }
      button.on { color: #111; background: #ffd166; }
      button.primary { color: #111; background: #9fd39f; }
      .warn { align-self: center; padding: 0 6px; color: #ffb4a2; font-size: 11px; }
      .outline { position: fixed; pointer-events: none; border: 2px solid #ffb703; background: rgb(255 183 3 / 10%);
        border-radius: 2px; display: none; }
      .pin { position: absolute; width: 24px; height: 24px; margin: -12px 0 0 -12px; border: 2px solid #fff;
        border-radius: 50% 50% 50% 0; background: #e85d04; color: #fff; font-size: 11px; font-weight: 700;
        display: grid; place-items: center; cursor: pointer; box-shadow: 0 2px 6px rgb(0 0 0 / 35%); }
      .pin.resolved { background: #8d99ae; }
      .pin.flash { animation: flash 0.6s ease 3; }
      @keyframes flash { 50% { scale: 1.6; } }
      .card { position: fixed; width: 300px; padding: 10px; border-radius: 10px; background: #fff; color: #111;
        box-shadow: 0 8px 30px rgb(0 0 0 / 30%); }
      .card textarea { width: 100%; min-height: 80px; padding: 6px; border: 1px solid #ccc; border-radius: 6px;
        resize: vertical; color: #111; background: #fff; }
      .card .meta { margin: 0 0 6px; color: #666; font-size: 11px; word-break: break-word; }
      .card { max-height: calc(100vh - 16px); overflow: auto; }
      .card .body { margin: 0 0 8px; white-space: pre-wrap; }
      .replies { margin: 0 0 8px; padding-left: 8px; border-left: 2px solid #eee; }
      .reply { margin: 0 0 6px; white-space: pre-wrap; }
      .reply b { font-weight: 700; }
      .card textarea.answer { min-height: 44px; }
      .panel .body { white-space: pre-wrap; }
      .panel .reply { color: #444; }
      .card .row { display: flex; justify-content: flex-end; gap: 6px; margin-top: 8px; }
      .card button { color: #111; background: #eee; }
      .card button.primary { background: #111; color: #fff; }
      .panel { position: fixed; top: 12px; right: 12px; bottom: 64px; width: 360px; overflow: auto; padding: 12px;
        border-radius: 10px; background: #fff; color: #111; box-shadow: 0 8px 30px rgb(0 0 0 / 30%); }
      .panel h3 { margin: 14px 0 6px; font-weight: 700; word-break: break-word; }
      .panel h3:first-of-type { margin-top: 0; }
      .panel .item { display: grid; grid-template-columns: 22px 1fr; gap: 6px; padding: 6px; border-radius: 6px; cursor: pointer; }
      .panel .item:hover { background: #f3f3f3; }
      .panel .item.resolved { opacity: 0.55; }
      .panel .n { font-weight: 700; color: #e85d04; }
      .panel .hint { color: #666; font-size: 11px; }
      .panel .row { display: flex; gap: 6px; position: sticky; top: -12px; padding: 0 0 8px; background: #fff; }
      .panel .row button { color: #111; background: #eee; }
      .panel .empty { color: #666; }
    </style>
    <div class="outline"></div>
    <div class="pins"></div>
    <div class="layer"></div>
    <div class="bar">
      <button type="button" data-act="mode" title="Comment mode (C)">Comment</button>
      <button type="button" data-act="panel" title="All comments (I)">Comments <span data-count></span></button>
    </div>`;
  const $ = (sel) => root.querySelector(sel);
  const outline = $(".outline");
  const pins = $(".pins");
  const layer = $(".layer");
  const modeButton = $('[data-act="mode"]');

  let mode = false;
  let hovered = null;
  let panelOpen = false;

  const setMode = (on) => {
    mode = on;
    modeButton.classList.toggle("on", on);
    modeButton.textContent = on ? "Commenting… (Esc)" : "Comment";
    document.documentElement.style.cursor = on ? "crosshair" : "";
    if (!on) outline.style.display = "none";
  };

  const ours = (event) => event.composedPath().includes(host);
  const skipped = (el) => el.closest?.(SKIP);

  const place = (card, x, y) => {
    const w = 300;
    card.style.left = `${Math.min(Math.max(8, x + 12), innerWidth - w - 8)}px`;
    card.style.top = `${Math.min(Math.max(8, y + 12), innerHeight - 220)}px`;
  };
  const closeCards = () => layer.replaceChildren();

  const compose = (el, clientX, clientY, existing) => {
    closeCards();
    const card = document.createElement("div");
    card.className = "card";
    const c = existing;
    card.innerHTML = `
      <p class="meta"></p>
      <textarea placeholder="Comment on this element"></textarea>
      <div class="row"><button type="button" data-act="cancel">Cancel</button>
      <button type="button" class="primary" data-act="save">Save</button></div>`;
    card.querySelector(".meta").textContent =
      `${variant()} · ${describe(c || { tag: el.localName, text: textOf(el) })}`;
    const area = card.querySelector("textarea");
    area.value = c?.body || "";
    const submit = async () => {
      const body = area.value.trim();
      if (!body) return;
      if (c) {
        c.body = body;
        c.updated = new Date().toISOString();
      } else {
        const r = el.getBoundingClientRect();
        comments.push({
          id: Math.random().toString(36).slice(2, 10),
          variant: variant(),
          url: pageURL(),
          selector: cssPath(el),
          tag: el.localName,
          text: textOf(el),
          x: r.width ? +((clientX - r.left) / r.width).toFixed(3) : 0.5,
          y: r.height ? +((clientY - r.top) / r.height).toFixed(3) : 0.5,
          body,
          viewport: `${innerWidth}×${innerHeight}`,
          scheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
          resolved: false,
          created: new Date().toISOString(),
        });
      }
      closeCards();
      setMode(false);
      await save();
      render();
    };
    card.querySelector('[data-act="save"]').onclick = submit;
    card.querySelector('[data-act="cancel"]').onclick = closeCards;
    area.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
      if (e.key === "Escape") closeCards();
      e.stopPropagation();
    });
    layer.append(card);
    place(card, clientX, clientY);
    area.focus();
  };

  const show = (c, clientX, clientY) => {
    closeCards();
    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `<p class="meta"></p><p class="body"></p><div class="replies" hidden></div>
      <textarea class="answer" placeholder="Reply"></textarea>
      <div class="row"><button type="button" data-act="reply">Reply</button></div>
      <div class="row"><button type="button" data-act="delete">Delete</button>
      <button type="button" data-act="resolve"></button>
      <button type="button" data-act="edit">Edit</button>
      <button type="button" class="primary" data-act="close">Close</button></div>`;
    card.querySelector(".meta").textContent = `${c.variant} · ${describe(c)}`;
    card.querySelector(".body").textContent = c.body;
    const thread = card.querySelector(".replies");
    for (const r of c.replies || []) {
      const p = document.createElement("p");
      p.className = "reply";
      p.innerHTML = "<b></b> <span></span>";
      p.querySelector("b").textContent = `${who(r)}:`;
      p.querySelector("span").textContent = r.body;
      thread.append(p);
    }
    thread.hidden = !c.replies?.length;
    const answer = card.querySelector(".answer");
    const reply = async () => {
      const body = answer.value.trim();
      if (!body) return;
      (c.replies ||= []).push({ by: "user", body, created: new Date().toISOString() });
      await save();
      render();
      show(c, clientX, clientY);
    };
    card.querySelector('[data-act="reply"]').onclick = reply;
    answer.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) reply();
      if (e.key === "Escape") closeCards();
      e.stopPropagation();
    });
    card.querySelector('[data-act="resolve"]').textContent = c.resolved ? "Reopen" : "Resolve";
    card.querySelector('[data-act="close"]').onclick = closeCards;
    card.querySelector('[data-act="edit"]').onclick = () =>
      compose(find(c) || document.body, clientX, clientY, c);
    card.querySelector('[data-act="resolve"]').onclick = async () => {
      c.resolved = !c.resolved;
      closeCards();
      await save();
      render();
    };
    card.querySelector('[data-act="delete"]').onclick = async () => {
      comments = comments.filter((other) => other !== c);
      closeCards();
      await save();
      render();
    };
    layer.append(card);
    place(card, clientX, clientY);
  };

  const who = (r) => (r.by === "agent" ? "Agent" : "You");
  const here = () => comments.filter((c) => c.variant === variant());

  const drawPins = () => {
    pins.replaceChildren();
    here().forEach((c, i) => {
      const el = find(c);
      if (!el) return;
      const r = el.getBoundingClientRect();
      const pin = document.createElement("div");
      pin.className = `pin${c.resolved ? " resolved" : ""}`;
      pin.dataset.id = c.id;
      pin.textContent = i + 1;
      pin.title = c.body;
      pin.style.left = `${r.left + scrollX + r.width * c.x}px`;
      pin.style.top = `${r.top + scrollY + r.height * c.y}px`;
      pin.onclick = (e) => show(c, e.clientX, e.clientY);
      pins.append(pin);
    });
  };

  const markdown = () => {
    const groups = {};
    for (const c of comments) (groups[c.variant] ||= []).push(c);
    return Object.entries(groups)
      .map(([v, list]) =>
        [
          `## ${v}`,
          ...list.map(
            (c, i) =>
              `${i + 1}. ${c.resolved ? "~~" : ""}${describe(c)} — ${c.body}${c.resolved ? "~~ (resolved)" : ""}` +
              (c.replies || []).map((r) => `\n   - ${who(r)}: ${r.body}`).join(""),
          ),
        ].join("\n"),
      )
      .join("\n\n");
  };

  const drawPanel = () => {
    root.querySelector(".panel")?.remove();
    if (!panelOpen) return;
    const panel = document.createElement("div");
    panel.className = "panel";
    panel.innerHTML = `<div class="row"><button type="button" data-act="copy">Copy as Markdown</button>
      <button type="button" data-act="clear">Remove resolved</button>
      <button type="button" data-act="hide">Close</button></div>`;
    const current = variant();
    const groups = {};
    for (const c of comments) (groups[c.variant] ||= []).push(c);
    const order = Object.keys(groups).sort((a, b) =>
      a === current ? -1 : b === current ? 1 : a.localeCompare(b),
    );
    if (!order.length) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = "No comments yet. Press C, then click part of the page.";
      panel.append(p);
    }
    for (const v of order) {
      const h = document.createElement("h3");
      h.textContent = v === current ? `${v} (this page)` : v;
      panel.append(h);
      groups[v].forEach((c, i) => {
        const item = document.createElement("div");
        item.className = `item${c.resolved ? " resolved" : ""}`;
        item.innerHTML =
          '<span class="n"></span><span><span class="body"></span><br><span class="hint"></span></span>';
        item.querySelector(".n").textContent = i + 1;
        item.querySelector(".body").textContent = c.body;
        for (const r of c.replies || []) {
          const line = document.createElement("span");
          line.className = "reply";
          line.textContent = `\n${who(r)}: ${r.body}`;
          item.querySelector(".body").append(line);
        }
        item.querySelector(".hint").textContent =
          describe(c) + (v === current && !find(c) ? " · element not found on this page" : "");
        item.onclick = () => {
          if (v === current) flash(c.id);
          else location.href = `${c.url}#lab-comment=${c.id}`;
        };
        panel.append(item);
      });
    }
    panel.querySelector('[data-act="hide"]').onclick = () => {
      panelOpen = false;
      drawPanel();
    };
    panel.querySelector('[data-act="copy"]').onclick = (e) => {
      navigator.clipboard.writeText(markdown());
      e.target.textContent = "Copied";
      setTimeout(() => (e.target.textContent = "Copy as Markdown"), 1200);
    };
    panel.querySelector('[data-act="clear"]').onclick = async () => {
      comments = comments.filter((c) => !c.resolved);
      await save();
      render();
    };
    root.append(panel);
  };

  const flash = (id) => {
    const pin = pins.querySelector(`[data-id="${id}"]`);
    if (!pin) return;
    scrollTo({ top: parseFloat(pin.style.top) - innerHeight / 3, behavior: "smooth" });
    pin.classList.remove("flash");
    void pin.offsetWidth;
    pin.classList.add("flash");
  };

  const render = () => {
    const count = here().length;
    root.querySelector("[data-count]").textContent =
      `${count ? `${count} here · ` : ""}${comments.length} total`;
    root.querySelector(".warn")?.remove();
    if (!remote) {
      const warn = document.createElement("span");
      warn.className = "warn";
      warn.textContent = "saved in this browser only";
      root.querySelector(".bar").append(warn);
    }
    drawPins();
    drawPanel();
  };

  // ── Events ──
  modeButton.onclick = () => setMode(!mode);
  $('[data-act="panel"]').onclick = () => {
    panelOpen = !panelOpen;
    drawPanel();
  };

  document.addEventListener(
    "mousemove",
    (e) => {
      if (!mode || ours(e)) return;
      const el = document.elementFromPoint(e.clientX, e.clientY);
      if (!el || el === document.documentElement || skipped(el)) return;
      hovered = el;
      const r = el.getBoundingClientRect();
      Object.assign(outline.style, {
        display: "block",
        left: `${r.left}px`,
        top: `${r.top}px`,
        width: `${r.width}px`,
        height: `${r.height}px`,
      });
    },
    true,
  );
  for (const type of ["pointerdown", "mousedown", "mouseup"]) {
    document.addEventListener(
      type,
      (e) => mode && !ours(e) && !skipped(e.target) && e.preventDefault(),
      true,
    );
  }
  document.addEventListener(
    "click",
    (e) => {
      if (!mode || ours(e) || skipped(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      hovered = document.elementFromPoint(e.clientX, e.clientY) || hovered;
      const el = hovered || e.target;
      if (el === document.documentElement || el === document.body) return;
      outline.style.display = "none";
      compose(el, e.clientX, e.clientY);
    },
    true,
  );
  document.addEventListener("keydown", (e) => {
    const typing = e.target.closest?.("input, textarea, select, [contenteditable]") || ours(e);
    const plain = !typing && !e.metaKey && !e.ctrlKey && !e.altKey;
    const key = e.key.toLowerCase();
    if (e.key === "Escape") {
      setMode(false);
      closeCards();
    } else if (plain && key === "c") {
      setMode(!mode);
    } else if (plain && key === "i") {
      panelOpen = !panelOpen;
      drawPanel();
    }
  });

  let raf = 0;
  const redraw = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(drawPins);
  };
  addEventListener("resize", redraw);
  new ResizeObserver(redraw).observe(document.body);
  // Re-draw when the page restyles itself without resizing (a theme or mode attribute on <html> or
  // <body>), and once images have loaded.
  const restyled = new MutationObserver(redraw);
  restyled.observe(document.documentElement, { attributes: true });
  addEventListener("load", redraw);

  const start = async () => {
    document.body.append(host);
    restyled.observe(document.body, { attributes: true });
    await load();
    render();
    const target = location.hash.match(/lab-comment=([\w-]+)/)?.[1];
    if (target) setTimeout(() => flash(target), 300);
  };
  if (document.body) start();
  else document.addEventListener("DOMContentLoaded", start);
})();
