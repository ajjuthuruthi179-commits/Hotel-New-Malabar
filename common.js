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
