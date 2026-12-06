// Zeronix picture helper: fetches the pictures of the product page you clicked on, with your own browser, and sends
// them to Zeronix OS (/api/website/picture-drop). Nothing runs unless you click "Send pictures to Zeronix" on the page.

const PORTALS = ["https://zeronixos.online", "http://localhost:3100"];
const PICTURE_HOSTS = ["cdn.microless.com", "uae.microless.com"];
const MAX_FILES = 4;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type === "open-options") {
    chrome.runtime.openOptionsPage();
    return false;
  }
  if (msg?.type !== "send") return false;
  send(msg)
    .then(reply)
    .catch((e) => reply({ ok: false, error: e?.message || String(e), next: null }));
  return true; // the answer comes later
});

async function send({ pageUrl, title, links }) {
  const { portal = PORTALS[0], key = "" } = await chrome.storage.local.get(["portal", "key"]);
  if (!key) return { ok: false, needsKey: true, error: "Paste your helper key first: click the helper's icon › Options.", next: null };
  if (!PORTALS.includes(portal)) return { ok: false, needsKey: true, error: "Choose the portal address in the helper's Options.", next: null };

  const list = [...new Set(links || [])]
    .filter((l) => {
      try {
        const u = new URL(l);
        return u.protocol === "https:" && PICTURE_HOSTS.includes(u.hostname);
      } catch {
        return false;
      }
    })
    .slice(0, MAX_FILES);
  if (!list.length) return { ok: false, error: "No product pictures were found on this page.", next: null };

  const form = new FormData();
  form.append("pageUrl", pageUrl);
  form.append("title", title || "");
  let n = 0;
  for (const link of list) {
    if (n) await wait(1000 + Math.random() * 1000); // a calm pace, like a person saving pictures
    const res = await fetch(link, { credentials: "include" });
    if (res.headers.get("cf-mitigated") || res.status === 403) {
      return { ok: false, error: "The shop asked your browser for a check. Reload the page, let it finish, then click again.", next: null };
    }
    const type = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!res.ok || !TYPES.includes(type)) continue;
    const blob = await res.blob();
    if (blob.size < 1000) continue;
    n++;
    form.append("file", blob, `picture-${n}.${type.split("/")[1].replace("jpeg", "jpg")}`);
  }
  if (!n) return { ok: false, error: "None of the pictures could be downloaded.", next: null };

  const res = await fetch(`${portal}/api/website/picture-drop`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form });
  const body = await res.json().catch(() => null);
  if (!body) return { ok: false, error: `Zeronix OS answered ${res.status}. Try again in a minute.`, next: null };
  return { ...body, needsKey: res.status === 401, portal };
}
