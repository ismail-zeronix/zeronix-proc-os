// Zeronix picture helper: one button on the shop's product page. A click sends this page's first 4 gallery pictures to
// Zeronix OS (background.js). Nothing happens without a click, and only on the page you opened.
(() => {
  if (document.getElementById("zeronix-picture-helper")) return;
  const MAX = 4;

  /** The product's own gallery: the zoom links in page order (same rule as galleryLinks in the portal). */
  function galleryLinks() {
    const out = [];
    for (const a of document.querySelectorAll("a.lightbox-opener")) {
      const href = a.getAttribute("href") || "";
      if (/^https:\/\/[^"]+\.(?:jpe?g|png|webp)$/i.test(href) && !out.includes(href)) out.push(href);
      if (out.length >= MAX) break;
    }
    return out;
  }

  const host = document.createElement("div");
  host.id = "zeronix-picture-helper";
  host.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:2147483647";
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `
    <style>
      .box{font:13px/1.4 system-ui,sans-serif;background:#0b1530;color:#fff;border-radius:12px;padding:10px 12px;box-shadow:0 6px 24px rgba(0,0,0,.25);max-width:320px;display:grid;gap:8px}
      button{font:inherit;border:0;border-radius:8px;padding:7px 12px;cursor:pointer;background:#4ff0b4;color:#0b1530;font-weight:600}
      button[disabled]{opacity:.6;cursor:default}
      .row{display:flex;gap:8px;align-items:center}
      .msg{color:#d7def0}
      .ok{color:#4ff0b4}
      .err{color:#ffb4a8}
      a{color:#4ff0b4}
      .x{background:transparent;color:#9aa6c4;padding:2px 6px;margin-left:auto}
    </style>
    <div class="box">
      <div class="row"><b>Zeronix</b><button class="x" title="Hide">✕</button></div>
      <div class="msg"></div>
      <div class="row"><button class="send">Send pictures to Zeronix</button></div>
    </div>`;
  const msg = root.querySelector(".msg");
  const send = root.querySelector(".send");
  root.querySelector(".x").addEventListener("click", () => host.remove());

  const found = galleryLinks().length;
  msg.textContent = found ? `${found} picture(s) on this page will be sent.` : "No gallery pictures found on this page.";
  if (!found) send.disabled = true;

  function show(text, cls, next) {
    msg.className = `msg ${cls || ""}`;
    msg.textContent = text;
    if (next?.pageUrl) {
      const a = document.createElement("a");
      a.href = next.pageUrl;
      a.textContent = `Open next: ${next.name}`;
      msg.append(document.createElement("br"), a);
    }
  }

  send.addEventListener("click", () => {
    send.disabled = true;
    show(`Sending ${found} picture(s)…`);
    chrome.runtime.sendMessage({ type: "send", pageUrl: location.href, title: document.title, links: galleryLinks() }, (res) => {
      if (!res) {
        send.disabled = false;
        return show("The helper did not answer. Reload the page and try again.", "err");
      }
      if (res.ok) {
        send.textContent = "Sent ✓";
        return show(`${res.saved} picture(s) saved for ${res.product.name}.`, "ok", res.next);
      }
      send.disabled = false;
      show(res.error || "Something went wrong.", "err", res.next);
      if (res.needsKey) {
        const b = document.createElement("button");
        b.textContent = "Open settings";
        b.addEventListener("click", () => chrome.runtime.sendMessage({ type: "open-options" }));
        msg.append(document.createElement("br"), b);
      }
    });
  });

  document.documentElement.append(host);
})();
