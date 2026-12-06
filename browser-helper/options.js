const keyInput = document.getElementById("key");
const status = document.getElementById("status");

chrome.storage.local.get(["portal", "key"]).then(({ portal = "https://zeronixos.online", key = "" }) => {
  const radio = document.querySelector(`input[name="portal"][value="${portal}"]`) || document.getElementById("p1");
  radio.checked = true;
  keyInput.value = key;
});

document.getElementById("save").addEventListener("click", async () => {
  const key = keyInput.value.trim();
  if (key && !key.startsWith("zph_")) {
    status.style.color = "#b3261e";
    status.textContent = "That is not a helper key (it starts with zph_).";
    return;
  }
  const portal = document.querySelector('input[name="portal"]:checked')?.value || "https://zeronixos.online";
  await chrome.storage.local.set({ portal, key });
  status.style.color = "#0a7a52";
  status.textContent = "Saved.";
});
