const db = connect();
let items = [], orders = [], tab = "Drinks", view = "neworder", cart = new Map(), busy = false, sureId = 0;
let lastStatus = null;

function drawMenu() {
  drawTabs(tab, (c) => { tab = c; drawMenu(); });
  drawSubs(items, tab, drawMenu);
  $("list").replaceChildren(...visibleItems(items, tab).map((item) =>
    el("div", { className: "card" },
      el("div", { className: "row" }, photo(item), el("strong", { textContent: item.name })),
      item.sold_out
        ? el("div", { className: "sold", textContent: "Sold Out" })
        : el("div", { style: "display:flex;flex-direction:column;gap:8px" }, ...item.rates.map(([size, price]) => {
          const key = item.id + ":" + size, have = cart.get(key), qty = have ? have.qty : 0;
          const label = (size === "Rate" ? "Add" : size) + " " + money(price);
          return el("div", { className: "row", style: "gap:8px" },
            el("button", { className: qty ? "" : "plain", style: "flex:1", textContent: qty ? label + ",  " + qty + " added" : label, onclick: () => {
              cart.set(key, { id: item.id, name: item.name, size, qty: qty + 1 });
              drawMenu();
            } }),
            qty ? el("button", { className: "plain", textContent: "Less", onclick: () => {
              if (qty <= 1) cart.delete(key); else cart.get(key).qty = qty - 1;
              drawMenu();
            } }) : null);
        })))));
  drawCart();
}
function drawAlready() {
  const t = Number($("table").value);
  const open = orders.filter((o) => o.table_no === t && !o.bill_id && o.status !== "Cancelled");
  $("already").replaceChildren(...(open.length ? [el("div", { className: "card", style: "background:#e6f4ea" },
    el("strong", { textContent: tableText(t) + " already ordered" }),
    ...open.flatMap((o) => o.items.map((x) => el("div", { className: "small", textContent: itemText(x) + " (" + o.status + ")" }))),
    el("div", { className: "small", textContent: "New items below are added to the same table bill." }))] : []));
}
function updateBar() {
  const count = [...cart.values()].reduce((a, x) => a + x.qty, 0);
  $("bar").hidden = view !== "neworder" || !count;
  $("barbtn").textContent = count + (count === 1 ? " item" : " items") + " added. Review and Send";
}
function drawCart() {
  $("cart").replaceChildren(...(cart.size ? [...cart] : [[0, null]]).map(([key, x]) => {
    if (!x) return el("div", { className: "small", textContent: "No food added yet." });
    return el("div", { className: "row", style: "justify-content:space-between;margin-bottom:6px" },
      el("span", { textContent: itemText(x) }),
      el("button", { className: "plain", textContent: "Less", onclick: () => { if (--x.qty < 1) cart.delete(key); drawMenu(); } }));
  }));
  updateBar();
}
async function send() {
  if (busy) return;
  if (!cart.size) return say("Add food first.");
  busy = true;
  $("send").disabled = true;
  const { error } = await db.rpc("place_order", {
    p_table: Number($("table").value),
    p_note: $("note").value.trim(),
    p_lines: [...cart.values()].map(({ id, size, qty }) => ({ id, size, qty }))
  });
  busy = false;
  $("send").disabled = false;
  if (error) return say("Order not sent. " + error.message);
  cart.clear();
  $("note").value = "";
  drawCart();
  say("Order sent to the kitchen.");
  show("myorders");
  await refresh();
}

async function act(rpcName, args, text) {
  const { error } = await db.rpc(rpcName, args);
  say(error ? "Not done. " + error.message : text);
  await refresh();
}
function orderCard(order) {
  const ready = order.status === "Ready";
  const box = el("div", { className: "card", style: ready ? "border:3px solid #14532d;background:#e6f4ea" : "" },
    el("div", { className: "row", style: "justify-content:space-between" },
      el("strong", { textContent: tableText(order.table_no) }),
      el("strong", { textContent: ready ? "Ready, please serve" : order.status })),
    el("div", { className: "small", textContent: timeText(order.created_at) + (order.waiter ? ", waiter " + order.waiter : "") }),
    ...order.items.map((x) => el("div", { textContent: itemText(x) })),
    order.note && el("div", { className: "message", textContent: "Note: " + order.note }));
  if (!order.bill_id) box.append(el("button", { className: "plain", textContent: "Add More Items to " + tableText(order.table_no),
    onclick: () => { $("table").value = order.table_no; show("neworder"); drawAlready(); window.scrollTo(0, 0); } }));
  if (ready) box.append(el("button", { textContent: "Mark Served", onclick: () => act("set_order_status", { p_id: order.id, p_status: "Served" }, "Marked served.") }));
  if (order.status === "New") box.append(el("button", { className: "danger",
    textContent: sureId === order.id ? "Press Again to Cancel" : "Cancel Order",
    onclick: () => {
      if (sureId !== order.id) { sureId = order.id; return drawOrders(); }
      sureId = 0;
      act("cancel_order", { p_id: order.id }, "Order cancelled.");
    } }));
  return box;
}
function drawOrders() {
  const shown = orders.filter((o) => o.status !== "Cancelled").reverse().slice(0, 40);
  $("orderlist").replaceChildren(...(shown.length ? shown.map(orderCard) : [el("div", { className: "card", textContent: "No orders yet." })]));
  const readyCount = orders.filter((o) => o.status === "Ready").length;
  drawViews(readyCount);
  drawAlready();
}
function drawViews(readyCount) {
  $("views").replaceChildren(...[["neworder", "New Order"], ["myorders", "Orders" + (readyCount ? ", " + readyCount + " ready" : "")]].map(([id, text]) =>
    el("button", { textContent: text, className: id === view ? "" : "plain", onclick: () => show(id) })));
}
async function refresh() {
  const { data, error } = await db.from("orders").select("*").gte("created_at", since()).order("id");
  if (error) return say("Could not load orders. " + error.message);
  if ($("message").textContent.startsWith("Could not load")) say("");
  // A short sound when the kitchen marks an order ready.
  const now = Object.fromEntries(data.map((o) => [o.id, o.status]));
  if (lastStatus && data.some((o) => o.status === "Ready" && lastStatus[o.id] && lastStatus[o.id] !== "Ready")) pingTone();
  lastStatus = now;
  orders = data;
  drawOrders();
}
function show(next) {
  view = next;
  $("neworder").hidden = view !== "neworder";
  $("myorders").hidden = view !== "myorders";
  drawViews(orders.filter((o) => o.status === "Ready").length);
  updateBar();
}

if (db) startPage(db, ["waiter", "owner"], async () => {
  items = (await loadMenu(db)) || [];
  $("table").replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8, 0].map((n) => el("option", { value: n, textContent: tableText(n) })));
  $("send").onclick = send;
  $("barbtn").onclick = () => $("cardbox").scrollIntoView({ behavior: "smooth" });
  $("table").onchange = drawAlready;
  setupSound();
  drawMenu();
  show("neworder");
  await refresh();
  db.channel("waiter-orders").on("postgres_changes", { event: "*", schema: "public", table: "orders" }, refresh).subscribe();
  setInterval(refresh, 8000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
});
