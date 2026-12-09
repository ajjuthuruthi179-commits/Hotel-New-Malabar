const db = connect();
let orders = [], items = [], view = "orders", tab = "Drinks", lastRing = 0;
const ACTIVE = ["New", "Preparing", "Ready"];

async function move(order, to) {
  const { error } = await db.rpc("set_order_status", { p_id: order.id, p_status: to });
  say(error ? "Not changed. " + error.message : "");
  await refresh();
}
function card(order) {
  const next = order.status === "New" ? ["Accept and Prepare", "Preparing"] : order.status === "Preparing" ? ["Mark Ready", "Ready"] : null;
  const colour = order.status === "New" ? "#9a1c1c" : order.status === "Ready" ? "#14532d" : "#8a3b00";
  return el("div", { className: "card", style: "border:3px solid " + colour },
    el("div", { className: "row", style: "justify-content:space-between" },
      el("strong", { textContent: tableText(order.table_no), style: "font-size:20px" }),
      el("strong", { textContent: order.status === "New" ? "New Order" : order.status, style: "color:" + colour })),
    el("div", { className: "small", textContent: timeText(order.created_at) + (order.waiter ? ", waiter " + order.waiter : "") }),
    ...order.items.map((x) => el("div", { textContent: itemText(x), style: "font-size:17px" })),
    order.note && el("div", { className: "message", textContent: "Note: " + order.note }),
    next
      ? el("button", { textContent: next[0], onclick: () => move(order, next[1]) })
      : el("div", { className: "small", textContent: "Ready. Waiting for the waiter." }));
}
function drawOrders() {
  const active = orders.filter((o) => ACTIVE.includes(o.status));
  $("orders").replaceChildren(...(active.length ? active.map(card) : [el("div", { className: "card", textContent: "No orders now." })]));
}
function checkRing() {
  if (soundOn && orders.some((o) => o.status === "New") && Date.now() - lastRing > 5500) {
    lastRing = Date.now();
    ringTone();
  }
}
async function refresh() {
  const { data, error } = await db.from("orders").select("*").gte("created_at", since()).order("id");
  if (error) return say("Could not load orders. " + error.message);
  if ($("message").textContent.startsWith("Could not load")) say("");
  orders = data;
  drawOrders();
  checkRing();
}

function drawFood() {
  drawTabs(tab, (c) => { tab = c; drawFood(); });
  $("list").replaceChildren(...items.filter((i) => i.category === tab).map((item) =>
    el("div", { className: "card" },
      el("strong", { textContent: item.name }),
      item.sold_out && el("div", { className: "sold", textContent: "Sold Out" }),
      el("button", {
        textContent: item.sold_out ? "Make Available" : "Mark Sold Out",
        className: item.sold_out ? "" : "plain",
        onclick: async () => {
          const { error } = await db.rpc("set_sold_out", { item_id: item.id, value: !item.sold_out });
          if (error) return say("Not changed. " + error.message);
          items = (await loadMenu(db)) || items;
          drawFood();
        }
      }))));
}
function show(next) {
  view = next;
  $("views").replaceChildren(...[["orders", "Orders"], ["food", "Food List"]].map(([id, text]) =>
    el("button", { textContent: text, className: id === view ? "" : "plain", onclick: () => show(id) })));
  $("orders").hidden = view !== "orders";
  $("food").hidden = view !== "food";
  if (view === "food") drawFood();
}

if (db) startPage(db, ["kitchen", "owner"], async () => {
  items = (await loadMenu(db)) || [];
  show("orders");
  setupSound(checkRing);
  await refresh();
  db.channel("kitchen-orders").on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh).subscribe();
  setInterval(refresh, 8000);
  setInterval(checkRing, 2000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
});
