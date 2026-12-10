const db = connect();
let items = [], cat = null, query = "";

function pic(item) {
  return item.photo_url ? el("img", { className: "pic", src: item.photo_url, alt: item.name, loading: "lazy" }) : el("div", { className: "pic", textContent: "Photo" });
}
function dish(item, showCat) {
  const small = showCat ? item.category + (sectionText(item.grp) ? ", " + sectionText(item.grp) : "") : sectionText(item.grp);
  return el("div", { className: "dish" + (item.sold_out ? " out" : "") },
    pic(item),
    el("div", { className: "mid" }, el("b", { textContent: item.name }), small && el("small", { textContent: small })),
    item.sold_out
      ? el("div", { className: "outtag", textContent: "Sold Out" })
      : el("div", { className: "prices" }, ...item.rates.map(([size, price]) =>
        el("span", { className: "pill", textContent: (size === "Rate" ? "" : size + " ") + "Rs " + price }))));
}
function drawChips() {
  $("chips").replaceChildren(...[["All categories", null], ...CATEGORIES.map((c) => [c, c])].map(([text, value]) =>
    el("button", { className: "chip" + (value === cat && !query ? " on" : ""), textContent: text, onclick: () => { cat = value; query = ""; $("search").value = ""; draw(); window.scrollTo(0, 0); } })));
}
function draw() {
  drawChips();
  const box = $("subtabs");
  if (box) box.replaceChildren();
  if (query) {
    const found = items.filter((i) => i.name.toLowerCase().includes(query));
    $("head").replaceChildren(el("h2", { textContent: "Search" }), el("div", { className: "sub", textContent: found.length + (found.length === 1 ? " item found" : " items found") }));
    return $("list").replaceChildren(...(found.length ? found.map((i) => dish(i, true)) : [el("div", { className: "empty", textContent: "Nothing found. Try another name." })]));
  }
  if (!cat) {
    $("head").replaceChildren(el("h2", { textContent: "Our menu" }), el("div", { className: "sub", textContent: "Pick a category" }));
    const cards = CATEGORIES.map((c) => {
      const mine = items.filter((i) => i.category === c), withPhoto = mine.find((i) => i.photo_url);
      return el("button", { className: "cat", style: withPhoto ? "background-image:url('" + withPhoto.photo_url.replace(/'/g, "%27") + "'),linear-gradient(135deg,#14532d,#2f7a45)" : "", onclick: () => { cat = c; draw(); window.scrollTo(0, 0); } },
        el("div", {}, el("b", { textContent: c }), el("span", { textContent: mine.length + (mine.length === 1 ? " item" : " items") })));
    });
    return $("list").replaceChildren(el("div", { className: "grid" }, ...cards));
  }
  const shown = visibleItems(items, cat);
  $("head").replaceChildren(el("h2", { textContent: cat }), el("div", { className: "sub", textContent: shown.length + (shown.length === 1 ? " item" : " items") }));
  drawSubs(items, cat, draw);
  $("list").replaceChildren(...(shown.length ? shown.map((i) => dish(i, false)) : [el("div", { className: "empty", textContent: "No items here yet." })]));
}
async function refresh() {
  const data = await loadMenu(db);
  if (data) { items = data; say(""); draw(); }
}
if (db) {
  $("search").oninput = (e) => { query = e.target.value.trim().toLowerCase(); draw(); };
  draw();
  refresh();
  setInterval(refresh, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}
