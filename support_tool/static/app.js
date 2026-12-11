// Support desk page. All data is inserted with textContent (never innerHTML): ticket messages are customer-written.
const $ = (id) => document.getElementById(id);

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

async function api(path, options) {
  const res = await fetch(path, options);
  return { ok: res.ok, data: await res.json() };
}

// Inside the one-site demo the tool is served under /support/: show the menu to the store and results.
if (location.pathname.startsWith("/support/")) $("demo-nav").hidden = false;

const fmt = (iso) => (iso ? iso.replace("T", " ").slice(0, 16) : "—");
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");
const badge = (text, cls) => el("span", text, `badge ${cls}`);

let tickets = [];          // last loaded open tickets
let filter = "all";        // all | late | repeat

/** A button that looks like a link and opens that customer in the search panel. */
function customerLink(text, query) {
  const b = el("button", text, "link");
  b.type = "button";
  b.title = `Show all orders for ${query}`;
  b.addEventListener("click", () => showCustomer(query));
  return b;
}

function ordersTable(orders, { linkPhone = false } = {}) {
  const wrap = el("div", null, "table-wrap");
  const table = el("table");
  const head = table.createTHead().insertRow();
  const cols = ["Order", "Created", "Shipped", "Status", "Courier / AWB", "Items", "Total"];
  if (linkPhone) cols.splice(1, 0, "Customer");
  cols.forEach((h) => head.append(el("th", h)));
  const body = table.createTBody();
  for (const o of orders) {
    const tr = body.insertRow();
    if (o.late) tr.className = "late";
    tr.append(el("td", o.order_id, "mono"));
    if (linkPhone) {
      const td = el("td");
      td.append(customerLink(o.customer_name, o.customer_phone));
      tr.append(td);
    }
    tr.append(el("td", fmt(o.created_at)), el("td", fmt(o.shipped_at)));
    const st = el("td");
    st.append(badge(o.status, o.status));
    if (o.late) st.append(" ", badge("late", "flag"));
    tr.append(st, el("td", o.awb ? `${o.courier} · ${o.awb}` : "—"), el("td", o.items), el("td", inr(o.total), "num"));
  }
  wrap.append(table);
  return wrap;
}

/** Search panel: a customer summary card, then all their orders, newest first. */
async function showCustomer(query) {
  $("q").value = query;
  const out = $("search-result");
  out.replaceChildren(el("p", "Searching…", "muted"));
  $("search-h").scrollIntoView({ behavior: "smooth", block: "start" });
  const { ok, data } = await api(`api/search?q=${encodeURIComponent(query)}`);
  out.replaceChildren();
  if (!ok) return out.append(el("p", data.error, "error"));

  const card = el("div", null, "customer");
  const who = el("div");
  who.append(el("p", data.name, "customer-name"), el("p", `+91 ${data.phone}`, "muted mono"));
  const facts = el("dl", null, "facts");
  const spend = data.orders.reduce((s, o) => s + o.total, 0);
  for (const [k, v] of [["Orders", data.orders.length], ["Total spent", inr(spend)], ["Open tickets", data.open_tickets]]) {
    const d = el("div");
    d.append(el("dt", k), el("dd", String(v)));
    facts.append(d);
  }
  card.append(who, facts);
  const flags = el("p", null, "customer-flags");
  if (data.open_tickets > 1) flags.append(badge(`${data.open_tickets} open tickets`, "flag"));
  const late = data.orders.filter((o) => o.late).length;
  if (late) flags.append(" ", badge(`${late} late shipment${late > 1 ? "s" : ""}`, "flag"));
  if (flags.childNodes.length) card.append(flags);
  out.append(card, el("p", "Orders, newest first", "table-title"), ordersTable(data.orders));
}

async function loadFlags() {
  const { data } = await api("api/flags");
  $("today").textContent = `today is ${data.today} (fixed demo date)`;
  $("stat-late").textContent = data.late_shipments.length;
  $("stat-repeat").textContent = data.multi_ticket_customers.length;

  const box = $("flags");
  box.replaceChildren();
  const late = el("details");
  late.open = true;
  late.append(el("summary", `${data.late_shipments.length} orders shipped more than ${data.late_after_days} days ago and still not delivered`));
  late.append(ordersTable(data.late_shipments.map((o) => ({ ...o, late: true })), { linkPhone: true }));

  const multi = el("details");
  multi.open = true;
  multi.append(el("summary", `${data.multi_ticket_customers.length} customers with more than 1 open ticket`));
  const ul = el("ul", null, "people");
  for (const c of data.multi_ticket_customers) {
    const li = el("li");
    li.append(customerLink(c.name ?? "Unknown customer", c.phone), ` · ${c.phone} · `, badge(`${c.open_tickets} open tickets`, "flag"));
    ul.append(li);
  }
  multi.append(ul);
  box.append(late, multi);
}

function ticketCard(t) {
  const card = el("article", null, "ticket");
  const head = el("header");
  head.append(el("strong", t.ticket_id, "mono"), el("span", `${t.channel} · ${fmt(t.created_at)}`, "muted"));
  head.append(customerLink(t.latest_order?.customer_name ?? t.customer_phone, t.customer_phone));
  if (t.customer_open_tickets > 1) head.append(badge(`${t.customer_open_tickets} open tickets`, "flag"));
  if (t.late_order) head.append(badge("late shipment", "flag"));
  card.append(head, el("blockquote", t.message));

  const o = t.latest_order;
  const latest = el("p", null, "latest");
  if (o) {
    latest.append("Latest order ", el("strong", o.order_id, "mono"), " ", badge(o.status, o.status),
      ` ${o.items} · ${inr(o.total)}` + (o.awb ? ` · ${o.courier} ${o.awb}` : ""));
  } else latest.append("No orders found for this phone number.");
  card.append(latest);

  const id = `reply-${t.ticket_id}`;
  const label = el("label", "Suggested reply (edit before sending)");
  label.htmlFor = id;
  const area = el("textarea");
  area.id = id;
  area.rows = 3;
  area.value = t.suggested_reply;
  const actions = el("div", null, "actions");
  const btn = el("button", "Send reply");
  const reset = el("button", "Reset", "secondary");
  reset.type = "button";
  reset.addEventListener("click", () => { area.value = t.suggested_reply; });
  const status = el("span", "", "send-status");
  status.setAttribute("aria-live", "polite");
  btn.addEventListener("click", async () => {
    if (!area.value.trim()) { status.textContent = "Reply is empty."; return; }
    btn.disabled = true;
    const { ok, data } = await api(`api/tickets/${encodeURIComponent(t.ticket_id)}/send`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reply: area.value }),
    });
    if (!ok) { status.textContent = data.error; btn.disabled = false; return; }
    status.textContent = "✓ Sent · ticket closed";
    area.disabled = true; reset.disabled = true;
    card.classList.add("done");
    tickets = tickets.filter((x) => x.ticket_id !== t.ticket_id);
    $("stat-open").textContent = tickets.length;
    $("ticket-count").textContent = `(${tickets.length})`;
    loadFlags();
  });
  actions.append(btn, reset, status);
  card.append(label, area, actions);
  return card;
}

function renderTickets() {
  const shown = tickets.filter((t) => filter === "all"
    || (filter === "late" && t.late_order) || (filter === "repeat" && t.customer_open_tickets > 1));
  document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.filter === filter)));
  $("tickets").replaceChildren(...(shown.length ? shown.map(ticketCard) : [el("p", "No tickets match this filter.", "muted")]));
}

async function loadTickets() {
  const { data } = await api("api/tickets");
  tickets = data.tickets;
  $("stat-open").textContent = tickets.length;
  $("ticket-count").textContent = `(${tickets.length})`;
  renderTickets();
}

function setFilter(f) { filter = f; renderTickets(); }

$("search-form").addEventListener("submit", (e) => { e.preventDefault(); if ($("q").value.trim()) showCustomer($("q").value.trim()); });
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => setFilter(b.dataset.filter)));
document.querySelectorAll(".stat").forEach((b) => b.addEventListener("click", () => {
  setFilter(b.dataset.filter);
  $(b.dataset.jump).scrollIntoView({ behavior: "smooth", block: "start" });
}));
loadFlags();
loadTickets();
