const db = connect();
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const rs = (n) => "Rs " + Number(n);
const line = (left, right) => el("div", { className: "line" }, el("span", { textContent: left }), el("span", { textContent: right }));
const label = (x) => x.name + (x.size === "Rate" ? "" : " " + x.size);
let chartRange = "today", items = [], shop = {}, tab = "Drinks", view = "tables", cart = new Map(), report = null, busy = false;

function printNow(...nodes) {
  $("print").replaceChildren(...nodes);
  window.print();
}
function printHead(title) {
  return [el("h2", { textContent: shop.name }),
    ...[shop.address, shop.phone && "Phone " + shop.phone, shop.gst && "GST number " + shop.gst, title]
      .filter(Boolean).map((t) => el("div", { className: "center", textContent: t })),
    el("hr")];
}
const cols = (no, a, b, c, d, bold) => el("div", { className: "cols" + (bold ? " bold" : "") },
  el("span", { textContent: no }), el("span", { textContent: a }), el("span", { textContent: b }), el("span", { textContent: c }), el("span", { textContent: d }));
function printBill(b) {
  const when = new Date(b.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true });
  const qty = b.items.reduce((t, x) => t + Number(x.qty), 0);
  printNow(...printHead(b.cancelled ? "CANCELLED BILL" : ""),
    el("div", { textContent: "Bill No: " + b.id }),
    el("div", { textContent: "Created On: " + when }),
    el("div", { textContent: "Bill To: " + (b.table_no ? "Table " + b.table_no : "Parcel") }),
    el("hr"),
    cols("Sl", "Item Name", "Qty", "Rate", "Total", true),
    el("hr"),
    ...b.items.map((x, i) => cols(i + 1, label(x), x.qty, x.rate, x.amount)),
    el("hr"),
    line("Total Items: " + b.items.length, ""),
    line("Total Quantity: " + qty, ""),
    line("Sub Total", rs(b.total)),
    el("div", { className: "grand" }, line("Total", rs(b.total))),
    el("hr"),
    line("Mode of Payment", b.pay),
    el("hr"),
    el("div", { className: "center", textContent: shop.footer }));
}

function drawBill() {
  drawTabs(tab, (c) => { tab = c; drawBill(); });
  drawSubs(items, tab, drawBill);
  $("list").replaceChildren(...visibleItems(items, tab).map((item) =>
    el("div", { className: "card" }, el("strong", { textContent: item.name }),
      item.sold_out
        ? el("div", { className: "sold", textContent: "Sold Out" })
        : el("div", { className: "tabs" }, ...item.rates.map(([size, price]) =>
          el("button", { className: "plain", textContent: (size === "Rate" ? "Add" : size) + " " + rs(price), onclick: () => {
            const key = item.id + ":" + size;
            const old = cart.get(key);
            cart.set(key, { id: item.id, name: item.name, size, price, qty: old ? old.qty + 1 : 1 });
            drawCart();
          } }))))));
  drawCart();
}
function drawCart() {
  let total = 0;
  $("cart").replaceChildren(...[...cart].map(([key, x]) => {
    total += x.qty * x.price;
    return el("div", { className: "line", style: "align-items:center;margin-bottom:6px" },
      el("span", { textContent: label(x) + ", quantity " + x.qty + ", " + rs(x.qty * x.price) }),
      el("button", { className: "plain", textContent: "Less", onclick: () => {
        if (--x.qty < 1) cart.delete(key);
        drawCart();
      } }));
  }));
  $("total").textContent = "Total " + rs(total);
}
async function saveBill() {
  if (busy) return;
  if (!cart.size) return say("Add food to the bill first.");
  busy = true;
  $("save").disabled = true;
  const { data, error } = await db.rpc("create_bill", {
    p_table: Number($("table").value), p_pay: $("pay").value,
    p_lines: [...cart.values()].map(({ id, size, qty }) => ({ id, size, qty }))
  });
  busy = false;
  $("save").disabled = false;
  if (error) return say("Bill not saved. " + error.message);
  cart.clear();
  drawCart();
  say("Bill number " + data.id + " saved.");
  printBill(data);
}

async function loadReport() {
  const day = $("day").value || today();
  report = null;
  $("summary").replaceChildren("Loading.");
  $("sold").replaceChildren();
  $("billList").replaceChildren();
  const [b, e] = await Promise.all([
    db.from("bills").select("*").eq("bill_day", day).order("id"),
    db.from("expenses").select("*").eq("spend_day", day).order("id")
  ]);
  if (b.error || e.error) return say("Could not load the report. " + (b.error || e.error).message);
  const good = b.data.filter((x) => !x.cancelled);
  const sum = (list, key) => list.reduce((t, x) => t + Number(x[key]), 0);
  const sales = sum(good, "total"), spent = sum(e.data, "amount");
  const counts = {};
  good.forEach((bill) => bill.items.forEach((x) => { counts[label(x)] = (counts[label(x)] || 0) + x.qty; }));
  const sold = Object.entries(counts).sort((a, z) => z[1] - a[1]);
  report = { day, rows: [
    ["Number of bills", good.length],
    ["Total sales", rs(sales)],
    ["Cash", rs(sum(good.filter((x) => x.pay === "Cash"), "total"))],
    ["UPI", rs(sum(good.filter((x) => x.pay === "UPI"), "total"))],
    ["Total expense", rs(spent)],
    ["Sales minus expense", rs(sales - spent)]
  ], sold, expenses: e.data };
  $("summary").replaceChildren(...report.rows.map(([l, r]) => line(l, r)));
  $("sold").replaceChildren(el("strong", { textContent: "Food sold" }), ...sold.map(([n, q]) => line(n, q)));
  $("billList").replaceChildren(...b.data.map((bill) => {
    let sure = false;
    return el("div", { className: "card" },
      line("Bill number " + bill.id, rs(bill.total)),
      el("div", { className: "small", textContent: bill.items.map((x) => label(x) + " " + x.qty).join(", ") }),
      bill.cancelled && el("div", { className: "sold", textContent: "Cancelled" }),
      el("button", { className: "plain", textContent: "Print Again", onclick: () => printBill(bill) }),
      !bill.cancelled && el("button", { className: "danger", textContent: "Cancel Bill", onclick: async (ev) => {
        if (!sure) { sure = true; ev.target.textContent = "Press Again to Cancel"; return; }
        const { error } = await db.rpc("cancel_bill", { p_id: bill.id });
        if (error) return say("Not cancelled. " + error.message);
        loadReport();
      } }));
  }));
}

async function loadExpenses() {
  const { data, error } = await db.from("expenses").select("*").eq("spend_day", today()).order("id");
  if (error) return say("Could not load expenses. " + error.message);
  $("spendList").replaceChildren(el("strong", { textContent: "Today's expenses" }), ...data.map((x) => {
    let sure = false;
    return el("div", { className: "line", style: "align-items:center" },
      el("span", { textContent: x.note + ", " + rs(x.amount) }),
      el("button", { className: "danger", textContent: "Delete", onclick: async (ev) => {
        if (!sure) { sure = true; ev.target.textContent = "Press Again"; return; }
        const result = await db.from("expenses").delete().eq("id", x.id);
        if (result.error) return say("Not deleted. " + result.error.message);
        loadExpenses();
      } }));
  }));
}

async function loadTables() {
  const { data, error } = await db.from("orders").select("*").is("bill_id", null).neq("status", "Cancelled").order("id");
  if (error) return say("Could not load orders. " + error.message);
  const byTable = new Map();
  data.forEach((o) => byTable.set(o.table_no, [...(byTable.get(o.table_no) || []), o]));
  if (!byTable.size) return $("tableList").replaceChildren(el("div", { className: "card", textContent: "No open orders now." }));
  $("tableList").replaceChildren(...[...byTable].sort((a, z) => a[0] - z[0]).map(([no, list]) => {
    const merged = new Map();
    list.forEach((o) => o.items.forEach((x) => {
      const key = x.name + "|" + x.size + "|" + x.rate, old = merged.get(key);
      merged.set(key, old ? { ...old, qty: old.qty + x.qty } : { ...x });
    }));
    const lines = [...merged.values()];
    const total = lines.reduce((t, x) => t + x.rate * x.qty, 0);
    const pay = el("select", {}, el("option", { textContent: "Cash" }), el("option", { textContent: "UPI" }));
    const button = el("button", { textContent: "Make Bill and Print" });
    button.onclick = async () => {
      button.disabled = true;
      const result = await db.rpc("create_table_bill", { p_table: no, p_pay: pay.value });
      if (result.error) { button.disabled = false; return say("Bill not made. " + result.error.message); }
      say("Bill number " + result.data.id + " saved.");
      printBill(result.data);
      loadTables();
    };
    return el("div", { className: "card" },
      el("strong", { textContent: (no ? "Table " + no : "Parcel") + ", " + list.length + (list.length === 1 ? " order" : " orders") }),
      el("div", { className: "small", textContent: "Status: " + [...new Set(list.map((o) => o.status))].join(", ") }),
      ...lines.map((x) => line(label(x) + ", quantity " + x.qty, rs(x.rate * x.qty))),
      el("strong", { textContent: "Total " + rs(total) }),
      el("label", { textContent: "Payment" }, pay),
      button);
  }));
}

// ---- Income charts ----
const SVG = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs, ...kids) {
  const n = document.createElementNS(SVG, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  n.append(...kids);
  return n;
}
function niceMax(v) {
  if (v <= 0) return 100;
  const p = Math.pow(10, Math.floor(Math.log10(v))), f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}
// groups: [{ label, values: [number, ...] }], series: [{ name, color }]
function barChart(groups, series) {
  const W = 360, H = 210, L = 46, R = 6, T = 14, B = 26, w = W - L - R, h = H - T - B;
  const max = niceMax(Math.max(0, ...groups.flatMap((g) => g.values)));
  const svg = svgEl("svg", { viewBox: "0 0 " + W + " " + H, width: "100%", role: "img" });
  [0, 0.5, 1].forEach((f) => {
    const y = T + h - h * f;
    svg.append(svgEl("line", { x1: L, x2: W - R, y1: y, y2: y, stroke: "#d5ddd8", "stroke-width": 1 }),
      Object.assign(svgEl("text", { x: L - 5, y: y + 4, "text-anchor": "end", "font-size": 10, fill: "#4b5a52" }), { textContent: Math.round(max * f) }));
  });
  const slot = w / groups.length, bw = Math.min(26, (slot * 0.8) / series.length);
  const step = groups.length > 16 ? 5 : groups.length > 9 ? 2 : 1;
  groups.forEach((g, i) => {
    const x0 = L + slot * i + (slot - bw * series.length) / 2;
    g.values.forEach((v, j) => {
      const bh = (v / max) * h;
      svg.append(svgEl("rect", { x: x0 + bw * j, y: T + h - bh, width: Math.max(bw - 1, 1), height: bh, fill: series[j].color, rx: 2 },
        Object.assign(svgEl("title", {}), { textContent: g.label + ", " + series[j].name + " " + rs(v) })));
      if (groups.length <= 8 && v > 0) svg.append(Object.assign(svgEl("text", { x: x0 + bw * j + bw / 2, y: T + h - bh - 3, "text-anchor": "middle", "font-size": 9, fill: "#14201a" }), { textContent: Math.round(v) }));
    });
    if (i % step === 0) svg.append(Object.assign(svgEl("text", { x: L + slot * i + slot / 2, y: H - 8, "text-anchor": "middle", "font-size": 10, fill: "#4b5a52" }), { textContent: g.label }));
  });
  return svg;
}
function legend(series) {
  return el("div", { className: "row", style: "gap:14px;flex-wrap:wrap" }, ...series.map((x) =>
    el("span", { className: "small" }, el("span", { style: "display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:6px;background:" + x.color }), x.name)));
}
const GREEN = "#14532d", ORANGE = "#b45309";
const hourName = (h) => (h % 12 || 12) + (h < 12 ? "am" : "pm");
const dayName = (d) => new Date(d + "T00:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const addDays = (d, n) => new Date(new Date(d + "T00:00:00Z").getTime() + n * 86400000).toISOString().slice(0, 10);

async function loadChart() {
  const end = chartRange === "today" ? ($("chartDay").value || today()) : today();
  const start = chartRange === "today" ? end : addDays(end, -(chartRange - 1));
  $("dayBox").hidden = chartRange !== "today";
  $("chartMain").replaceChildren("Loading.");
  const [b, e] = await Promise.all([
    db.from("bills").select("*").gte("bill_day", start).lte("bill_day", end).order("id"),
    db.from("expenses").select("*").gte("spend_day", start).lte("spend_day", end)
  ]);
  if (b.error || e.error) return say("Could not load the chart. " + (b.error || e.error).message);
  const good = b.data.filter((x) => !x.cancelled && x.bill_day >= start && x.bill_day <= end);
  const spends = e.data.filter((x) => x.spend_day >= start && x.spend_day <= end);
  const sum = (list, key) => list.reduce((t, x) => t + Number(x[key]), 0);
  const sales = sum(good, "total"), spent = sum(spends, "amount");

  // Summary tiles
  let best = "No sales";
  const tile = (name, value) => el("div", { className: "card", style: "gap:2px" }, el("span", { className: "small", textContent: name }), el("strong", { style: "font-size:20px", textContent: value }));

  // Main chart
  let groups, series, title;
  if (chartRange === "today") {
    const hourOf = (t) => Number(new Date(t).toLocaleString("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hour12: false })) % 24;
    const by = Array(24).fill(0);
    good.forEach((x) => { by[hourOf(x.created_at)] += Number(x.total); });
    const used = by.map((v, h) => (v > 0 ? h : -1)).filter((h) => h >= 0);
    const from = Math.min(9, ...used), to = Math.max(22, ...used);
    groups = Array.from({ length: to - from + 1 }, (_, i) => ({ label: hourName(from + i), values: [by[from + i]] }));
    series = [{ name: "Sales", color: GREEN }];
    title = "Sales by hour, " + dayName(end);
    if (used.length) best = hourName(used.reduce((a, h) => (by[h] > by[a] ? h : a), used[0]));
  } else {
    const days = Array.from({ length: chartRange }, (_, i) => addDays(start, i));
    groups = days.map((d) => ({ label: dayName(d), values: [sum(good.filter((x) => x.bill_day === d), "total"), sum(spends.filter((x) => x.spend_day === d), "amount")] }));
    series = [{ name: "Sales", color: GREEN }, { name: "Expense", color: ORANGE }];
    title = "Sales and expense, last " + chartRange + " days";
    const top = groups.reduce((a, g) => (g.values[0] > a.values[0] ? g : a), groups[0]);
    if (top.values[0] > 0) best = top.label;
  }
  $("chartTiles").replaceChildren(
    tile("Total sales", rs(sales)), tile("Total expense", rs(spent)),
    tile("Sales minus expense", rs(sales - spent)), tile("Number of bills", String(good.length)),
    tile("Average bill", good.length ? rs(Math.round(sales / good.length)) : "Rs 0"),
    tile(chartRange === "today" ? "Busiest hour" : "Best day", best));
  $("chartMain").replaceChildren(el("strong", { textContent: title }), legend(series),
    good.length || spent ? barChart(groups, series) : el("div", { className: "small", textContent: "No bills in this time yet." }));

  // Cash and UPI
  const cash = sum(good.filter((x) => x.pay === "Cash"), "total"), upi = sales - cash;
  const pct = sales ? Math.round((cash / sales) * 100) : 0;
  $("chartPay").replaceChildren(el("strong", { textContent: "Cash and UPI" }),
    el("div", { style: "display:flex;height:22px;border-radius:6px;overflow:hidden;background:#e3e9e5" },
      el("div", { style: "width:" + pct + "%;background:" + GREEN }),
      el("div", { style: "width:" + (sales ? 100 - pct : 0) + "%;background:#7aa88b" })),
    line("Cash " + pct + " percent", rs(cash)), line("UPI " + (sales ? 100 - pct : 0) + " percent", rs(upi)));

  // Top selling items
  const counts = {};
  good.forEach((bill) => bill.items.forEach((x) => { counts[label(x)] = (counts[label(x)] || 0) + x.qty; }));
  const top = Object.entries(counts).sort((a, z) => z[1] - a[1]).slice(0, 6), mostQty = top.length ? top[0][1] : 1;
  $("chartTop").replaceChildren(el("strong", { textContent: "Best selling food" }),
    ...(top.length ? top.map(([n, q]) => el("div", { style: "display:flex;flex-direction:column;gap:2px" }, line(n, q + " sold"),
      el("div", { style: "height:10px;border-radius:5px;background:" + GREEN + ";width:" + Math.max(4, (q / mostQty) * 100) + "%" })))
      : [el("div", { className: "small", textContent: "Nothing sold yet." })]));
}
function drawRanges() {
  $("ranges").replaceChildren(...[["today", "One Day"], [7, "Last 7 Days"], [30, "Last 30 Days"]].map(([id, text]) =>
    el("button", { textContent: text, className: id === chartRange ? "" : "plain", onclick: () => { chartRange = id; drawRanges(); loadChart(); } })));
}

function show(next) {
  view = next;
  say("");
  $("views").replaceChildren(...[["tables", "Table Bills"], ["bill", "Counter Bill"], ["report", "Day Report"], ["chart", "Income Chart"], ["expense", "Expenses"], ["details", "Bill Details"]].map(([id, text]) =>
    el("button", { textContent: text, className: id === view ? "" : "plain", onclick: () => show(id) })));
  ["tables", "bill", "report", "chart", "expense", "details"].forEach((id) => { $(id).hidden = id !== view; });
  if (view === "tables") loadTables();
  if (view === "report") loadReport();
  if (view === "chart") { drawRanges(); loadChart(); }
  if (view === "expense") loadExpenses();
}

async function start() {
  const { data: { session } } = await db.auth.getSession();
  if (!session) return say("Log in as owner on the Staff Login page, then open this page again.");
  const who = await db.from("staff").select("role").maybeSingle();
  if (!who.data || who.data.role !== "owner") return say("Only the owner can open accounts.");
  const info = await db.from("shop").select("*").eq("id", 1).maybeSingle();
  if (info.error || !info.data) return say("Run the accounts database code in Supabase first.");
  shop = info.data;
  items = (await loadMenu(db)) || [];
  for (const field of $("details").elements) if (field.name) field.value = shop[field.name];
  $("table").replaceChildren(...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => el("option", { value: n, textContent: n ? "Table " + n : "Parcel" })));
  $("day").value = today();
  $("day").onchange = loadReport;
  $("chartDay").value = today();
  $("chartDay").onchange = loadChart;
  $("save").onclick = saveBill;
  $("printReport").onclick = () => {
    if (!report) return;
    printNow(...printHead("Day Report " + report.day),
      ...report.rows.map(([l, r]) => line(l, r)), el("hr"),
      ...report.sold.map(([n, q]) => line(n, q)), el("hr"),
      ...report.expenses.map((x) => line(x.note, rs(x.amount))));
  };
  $("spend").onsubmit = async (e) => {
    e.preventDefault();
    const note = $("note").value.trim();
    if (!note) return;
    const { error } = await db.from("expenses").insert({ note, amount: Number($("amount").value) });
    if (error) return say("Not saved. " + error.message);
    e.target.reset();
    say("Expense saved.");
    loadExpenses();
  };
  $("details").onsubmit = async (e) => {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.target));
    const { error } = await db.from("shop").update(values).eq("id", 1);
    if (error) return say("Not saved. " + error.message);
    Object.assign(shop, values);
    say("Details saved.");
  };
  $("panel").hidden = false;
  drawNav("owner");
  show("tables");
  drawBill();
  setInterval(() => { if (view === "tables" && !document.hidden) loadTables(); }, 10000);
}
if (db) start();
