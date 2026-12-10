const db = connect();
let items = [], tab = "Drinks";
function draw() {
  drawTabs(tab, (c) => { tab = c; draw(); });
  drawSubs(items, tab, draw);
  $("list").replaceChildren(...visibleItems(items, tab).map((item) =>
    el("div", { className: "card" },
      el("div", { className: "row" }, photo(item),
        el("div", {}, el("strong", { textContent: item.name }), el("div", { className: "small", textContent: sectionText(item.grp) }))),
      item.sold_out
        ? el("div", { className: "sold", textContent: "Sold Out" })
        : el("div", { textContent: item.rates.map(([s, p]) => (s === "Rate" ? "" : s + " ") + "Rs " + p).join(",  ") }))));
}
async function refresh() {
  const data = await loadMenu(db);
  if (data) { items = data; say(""); draw(); }
}
if (db) {
  refresh();
  setInterval(refresh, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}
