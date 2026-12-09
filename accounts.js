const db = connect();
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
const rs = (n) => "Rs " + Number(n);
const line = (left, right) => el("div", { className: "line" }, el("span", { textContent: left }), el("span", { textContent: right }));
const label = (x) => x.name + (x.size === "Rate" ? "" : " " + x.size);
let items = [], shop = {}, tab = "Drinks", view = "tables", cart = new Map(), report = null, busy = false;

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
function printBill(b) {
  printNow(...printHead(b.cancelled ? "CANCELLED BILL" : ""),
    line("Bill number " + b.id, b.table_no ? "Table " + b.table_no : "Parcel"),
    el("div", { textContent: new Date(b.created_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: true }) }),
    el("hr"),
    ...b.items.flatMap((x) => [line(label(x), rs(x.amount)), el("div", { textContent: x.qty + " quantity, rate " + x.rate })]),
    el("hr"), line("Total", rs(b.total)), line("Paid by", b.pay), el("hr"),
    el("div", { className: "center", textContent: shop.footer }));
}

function drawBill() {
  drawTabs(tab, (c) => { tab = c; drawBill(); });
  $("list").replaceChildren(...items.filter((i) => i.category === tab).map((item) =>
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

function show(next) {
  view = next;
  say("");
  $("views").replaceChildren(...[["tables", "Table Bills"], ["bill", "Counter Bill"], ["report", "Day Report"], ["expense", "Expenses"], ["details", "Bill Details"]].map(([id, text]) =>
    el("button", { textContent: text, className: id === view ? "" : "plain", onclick: () => show(id) })));
  ["tables", "bill", "report", "expense", "details"].forEach((id) => { $(id).hidden = id !== view; });
  if (view === "tables") loadTables();
  if (view === "report") loadReport();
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
