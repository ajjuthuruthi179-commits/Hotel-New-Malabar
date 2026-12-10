const db = connect();
let items = [], tab = "Drinks", role = null;

async function refresh() {
  const data = await loadMenu(db);
  if (data) { items = data; draw(); }
}
async function done(result, text) {
  const { data, error } = await result;
  if (error) return say("Not saved. " + error.message);
  if (Array.isArray(data) && !data.length) return say("Not saved. You may not have permission.");
  say(text);
  await refresh();
}
const change = (item, values) => done(db.from("menu_items").update(values).eq("id", item.id).select(), item.name + " saved.");

// Makes phone photos small so they load fast and use little storage.
async function shrink(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(image.width, image.height));
  const canvas = el("canvas", { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((ok) => canvas.toBlob(ok, "image/jpeg", 0.8));
}
async function upload(item, file) {
  if (!file) return;
  say("Uploading photo.");
  try {
    const path = item.id + "-" + Date.now() + ".jpg";
    const { error } = await db.storage.from("photos").upload(path, await shrink(file), { contentType: "image/jpeg" });
    if (error) return say("Photo not saved. " + error.message);
    await change(item, { photo_url: db.storage.from("photos").getPublicUrl(path).data.publicUrl });
  } catch (e) {
    say("This photo could not be read. Try a JPG photo.");
  }
}

function card(item) {
  const sold = el("button", {
    textContent: item.sold_out ? "Make Available" : "Mark Sold Out",
    className: item.sold_out ? "" : "plain",
    onclick: () => done(db.rpc("set_sold_out", { item_id: item.id, value: !item.sold_out }), item.name + " updated.")
  });
  const box = el("div", { className: "card" },
    el("div", { className: "row" }, photo(item), el("strong", { textContent: item.name })),
    item.sold_out && el("div", { className: "sold", textContent: "Sold Out" }),
    sold);
  if (role !== "owner") return box;

  const nameBox = el("input", { value: item.name, maxLength: 60 });
  const known = sectionValues(item.category).includes(item.grp);
  const section = el("select", {}, ...(known ? [] : [el("option", { value: item.grp, textContent: "Other" })]),
    ...sectionValues(item.category).map((v) => el("option", { value: v, textContent: v, selected: v === item.grp })));
  const inputs = item.rates.map(([size, price]) => el("input", { type: "number", min: 1, value: price }));
  let sure = false;
  box.append(
    el("label", { textContent: "Change Photo" },
      el("input", { type: "file", accept: "image/*", onchange: (e) => upload(item, e.target.files[0]) })),
    el("label", { textContent: "Name" }, nameBox),
    el("label", { textContent: "Section" }, section),
    el("div", { className: "tabs" }, ...item.rates.map(([size], k) => el("label", { textContent: size }, inputs[k]))),
    el("button", { textContent: "Save Changes", onclick: () => {
      if (!nameBox.value.trim()) return say("Enter a name.");
      if (inputs.some((i) => !(Number(i.value) > 0))) return say("Enter a rate above zero.");
      change(item, { name: nameBox.value.trim(), grp: section.value, rates: item.rates.map(([size], k) => [size, Number(inputs[k].value)]) });
    } }),
    el("button", { textContent: "Delete", className: "danger", onclick: (e) => {
      if (!sure) { sure = true; e.target.textContent = "Press Again to Delete"; return; }
      done(db.from("menu_items").delete().eq("id", item.id).select(), item.name + " deleted.");
    } }));
  return box;
}
function draw() {
  drawTabs(tab, (c) => { tab = c; draw(); });
  drawSubs(items, tab, draw);
  const pick = $("newSection");
  if (pick) {
    const old = pick.value;
    pick.replaceChildren(...sectionValues(tab).map((v) => el("option", { value: v, textContent: v })));
    if (sectionValues(tab).includes(old)) pick.value = old;
  }
  $("list").replaceChildren(...visibleItems(items, tab).map(card));
}
async function show() {
  const { data: { session } } = await db.auth.getSession();
  role = null;
  if (session) {
    const { data, error } = await db.from("staff").select("role").maybeSingle();
    if (error) say("Could not check your access. " + error.message);
    else if (!data) say("This login has no staff access.");
    role = data && ["owner", "kitchen"].includes(data.role) ? data.role : null;
    if (data && !role) say("Waiters use the Waiter Orders page.");
  }
  $("login").hidden = !!role;
  $("panel").hidden = !role;
  $("add").hidden = role !== "owner";
  // Adds the accounts button even if an older staff.html is still loaded.
  if (!$("accounts")) {
    $("tabs").before(el("a", { id: "accounts", href: "accounts.html", textContent: "Open Accounts and Bills",
      style: "display:block;text-align:center;padding:12px;border-radius:8px;background:#14532d;color:#fff;font-weight:700;text-decoration:none" }));
  }
  $("accounts").hidden = true;
  if (role) drawNav(role);
  if (role) {
    $("who").textContent = role === "owner" ? "Owner" : "Kitchen Staff";
    await refresh();
  }
}
if (db) {
  $("login").onsubmit = async (e) => {
    e.preventDefault();
    say("");
    const { error } = await db.auth.signInWithPassword({ email: $("email").value, password: $("password").value });
    if (error) return say("Login failed. " + error.message);
    $("password").value = "";
    show();
  };
  $("logout").onclick = async () => { await db.auth.signOut(); say(""); show(); };
  $("add").onsubmit = async (e) => {
    e.preventDefault();
    const name = $("newName").value.trim();
    if (!name) return;
    await done(db.from("menu_items").insert({ category: tab, grp: $("newSection") ? $("newSection").value : "", name, rates: [["Rate", Number($("newRate").value)]] }).select(), name + " added.");
    e.target.reset();
  };
  show();
}
