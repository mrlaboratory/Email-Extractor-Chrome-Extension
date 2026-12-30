const $ = (id) => document.getElementById(id);
let tabId;
let generation = 0;
let emails = [];
let wasRunning = false;
let copiedTimer;

// Calls a method of window.__emailExtractor in the page and returns its result.
async function call(method, ...args) {
  const [res] = await chrome.scripting.executeScript({
    target: { tabId },
    func: (m, a) => window.__emailExtractor[m](...a),
    args: [method, args],
  });
  return res.result;
}

async function refresh() {
  const s = await call("state", generation, emails.length);
  if (s.generation !== generation) {
    generation = s.generation;
    emails = [];
    $("list").textContent = "";
  }
  const rows = document.createDocumentFragment();
  for (const email of s.emails) {
    emails.push(email);
    const li = document.createElement("li");
    li.textContent = email;
    rows.append(li);
  }
  $("list").append(rows);

  $("count").textContent = emails.length.toLocaleString("en");
  $("label").textContent = emails.length === 1 ? "email found" : "emails found";
  $("copy").disabled = $("csv").disabled = !emails.length;
  $("load").textContent = s.running ? "Stop loading" : "Auto-load all comments";
  $("rescan").disabled = s.running;
  if (s.running) $("status").textContent = "Loading more… keep this tab open in front.";
  else if (wasRunning) $("status").textContent = "Done. Nothing more is loading.";
  else if (!emails.length) $("status").textContent = "No emails visible yet. Try auto-load.";
  wasRunning = s.running;
}

async function poll() {
  try {
    await refresh();
    setTimeout(poll, 700);
  } catch {
    fail("The page changed. Close and reopen this popup.");
  }
}

function fail(message) {
  $("status").textContent = message;
  $("load").disabled = $("rescan").disabled = true;
}

$("load").onclick = async () => {
  await call(wasRunning ? "stop" : "start");
  await refresh();
};

$("rescan").onclick = async () => {
  $("status").textContent = "";
  await call("rescan");
  await refresh();
};

$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(emails.join("\n"));
    $("copy").textContent = `Copied ${emails.length.toLocaleString("en")} emails`;
  } catch {
    $("copy").textContent = "Copy failed. Click again.";
  }
  clearTimeout(copiedTimer);
  copiedTimer = setTimeout(() => ($("copy").textContent = "Copy all"), 2000);
};

$("csv").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["Email\r\n" + emails.join("\r\n")], { type: "text/csv" }));
  a.download = "emails.csv";
  a.click();
};

(async () => {
  try {
    // ?tab= lets the popup be opened as a normal page while testing.
    const forced = Number(new URLSearchParams(location.search).get("tab"));
    tabId = forced || (await chrome.tabs.query({ active: true, currentWindow: true }))[0].id;
    await chrome.scripting.executeScript({ target: { tabId }, files: ["extractor.js"] });
    await call("scan");
  } catch {
    return fail("Chrome does not allow extensions on this page. Open a normal website.");
  }
  poll();
})();
