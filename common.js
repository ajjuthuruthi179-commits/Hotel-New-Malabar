const CATEGORIES = ["Drinks", "Curry and Fry", "Foods"];
const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}
function say(text) { $("message").textContent = text || ""; }
function connect() {
  if (SUPABASE_URL.startsWith("PASTE") || SUPABASE_KEY.startsWith("PASTE")) {
    say("Setup is not finished. Add your values in config.js.");
    return null;
  }
  if (!window.supabase) { say("No internet connection. Reload the page."); return null; }
  return window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
}
function drawTabs(current, pick) {
  $("tabs").replaceChildren(...CATEGORIES.map((c) =>
    el("button", { textContent: c, className: c === current ? "" : "plain", onclick: () => pick(c) })));
}
function photo(item) {
  return item.photo_url
    ? el("img", { className: "photo", src: item.photo_url, alt: item.name })
    : el("div", { className: "photo", textContent: "Photo" });
}
async function loadMenu(db) {
  const { data, error } = await db.from("menu_items").select("*").order("id");
  if (error) { say("Could not load the menu. " + error.message); return null; }
  return data;
}

// ---- Added for waiter orders ----
const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const since = () => new Date(new Date(istToday() + "T00:00:00+05:30").getTime() - 86400000).toISOString();
const money = (n) => "Rs " + Number(n);
const tableText = (n) => (n ? "Table " + n : "Parcel");
const itemText = (x) => x.name + (x.size === "Rate" ? "" : " " + x.size) + ", quantity " + x.qty;
const timeText = (t) => new Date(t).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: true });

// Shows the login form. Calls ready(role) when a person with an allowed job is logged in.
function startPage(db, allowed, ready) {
  async function check() {
    const { data: { session } } = await db.auth.getSession();
    let role = null;
    if (session) {
      const { data, error } = await db.from("staff").select("role").maybeSingle();
      if (error) say("Could not check your access. " + error.message);
      else if (!data) say("This login has no staff access.");
      else if (!allowed.includes(data.role)) say("This login cannot open this page.");
      else role = data.role;
    }
    $("login").hidden = !!role;
    $("panel").hidden = !role;
    if (role) { drawNav(role); ready(role); }
  }
  $("login").onsubmit = async (e) => {
    e.preventDefault();
    say("");
    const { error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
    if (error) return say("Login failed. " + error.message);
    $("password").value = "";
    check();
  };
  $("logout").onclick = async () => { await db.auth.signOut(); location.href = "login.html"; };
  check();
}

// Links between pages. Only the owner needs them.
function drawNav(role) {
  if (role !== "owner") return;
  const links = [["Accounts and Bills", "accounts.html"], ["Menu Editing", "staff.html"], ["Waiter Orders", "waiter.html"], ["Kitchen", "kitchen.html"], ["Customer Menu", "index.html"]];
  let nav = $("nav");
  if (!nav) { nav = el("div", { id: "nav" }); document.querySelector("main").prepend(nav); }
  nav.style.cssText = "display:flex;flex-wrap:wrap;gap:8px";
  nav.replaceChildren(...links.map(([text, href]) => el("a", { textContent: text, href,
    style: "padding:10px 12px;border:2px solid #14532d;border-radius:8px;color:#14532d;font-weight:700;text-decoration:none;background:#fff" })));
}

// Sound. A phone only allows sound after a button press, so each page has a Turn On Sound button.
let audioCtx = null, soundOn = false, wakeLock = null;
async function turnOnSound() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    await audioCtx.resume();
    soundOn = true;
  } catch (e) { return false; }
  try { if (navigator.wakeLock) wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
  return true;
}
function playTone(notes) {
  if (!soundOn || !audioCtx) return;
  let t = audioCtx.currentTime;
  for (const [hz, length] of notes) {
    const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
    osc.type = "square";
    osc.frequency.value = hz;
    gain.gain.value = 0.2;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(t);
    osc.stop(t + length);
    t += length + 0.08;
  }
}
function ringTone() {
  playTone([[880, 0.25], [660, 0.25], [880, 0.25], [660, 0.25], [880, 0.4]]);
  try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) {}
}
function pingTone() { playTone([[1046, 0.15], [1318, 0.3]]); }
function setupSound(after) {
  const button = $("sound");
  button.onclick = async () => {
    if (!(await turnOnSound())) return say("Sound could not start on this phone.");
    button.textContent = "Sound is On";
    button.className = "plain";
    if (after) after();
  };
}
document.addEventListener("visibilitychange", async () => {
  if (!document.hidden && soundOn && navigator.wakeLock) {
    try { wakeLock = await navigator.wakeLock.request("screen"); } catch (e) {}
  }
});
