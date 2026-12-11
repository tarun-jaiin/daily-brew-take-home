// All data is inserted with textContent (never innerHTML): ticket messages are customer-written.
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

const fmt = (iso) => (iso ? iso.replace("T", " ").slice(0, 16) : "—");
const inr = (n) => "₹" + Number(n).toLocaleString("en-IN");

function ordersTable(orders) {
  const table = el("table");
  const head = table.createTHead().insertRow();
  ["Order", "Created", "Shipped", "Status", "Courier / AWB", "Items", "Total"].forEach((h) => head.append(el("th", h)));
  const body = table.createTBody();
  for (const o of orders) {
    const tr = body.insertRow();
    if (o.late) tr.className = "late";
    tr.append(el("td", o.order_id), el("td", fmt(o.created_at)), el("td", fmt(o.shipped_at)));
    const st = el("td");
    st.append(el("span", o.status, `badge ${o.status}`));
    if (o.late) st.append(el("span", " late", "badge flag"));
    tr.append(st, el("td", o.awb ? `${o.courier} · ${o.awb}` : "—"), el("td", o.items), el("td", inr(o.total)));
  }
  return table;
}

async function search(e) {
  e.preventDefault();
  const out = $("search-result");
  out.replaceChildren(el("p", "Searching…"));
  const { ok, data } = await api(`/api/search?q=${encodeURIComponent($("q").value)}`);
  out.replaceChildren();
  if (!ok) return out.append(el("p", data.error, "error"));
  const h = el("p");
  h.append(el("strong", data.name), ` · ${data.phone} · ${data.orders.length} orders (newest first)`);
  if (data.open_tickets > 1) h.append(" ", el("span", `${data.open_tickets} open tickets`, "badge flag"));
  out.append(h, ordersTable(data.orders));
}

async function loadFlags() {
  const { data } = await api("/api/flags");
  $("today").textContent = `Today (demo date): ${data.today}`;
  const box = $("flags");
  box.replaceChildren();
  const late = el("details");
  late.open = true;
  late.append(el("summary", `${data.late_shipments.length} orders shipped more than ${data.late_after_days} days ago, not delivered`));
  late.append(ordersTable(data.late_shipments.map((o) => ({ ...o, late: true }))));
  const multi = el("details");
  multi.append(el("summary", `${data.multi_ticket_customers.length} customers with more than 1 open ticket`));
  const ul = el("ul");
  data.multi_ticket_customers.forEach((c) => ul.append(el("li", `${c.name ?? "Unknown"} · ${c.phone} · ${c.open_tickets} open tickets`)));
  multi.append(ul);
  box.append(late, multi);
}

function ticketCard(t) {
  const card = el("article", null, "ticket");
  const head = el("header");
  head.append(el("strong", t.ticket_id), ` · ${t.channel} · ${fmt(t.created_at)} · ${t.customer_phone}`);
  if (t.customer_open_tickets > 1) head.append(" ", el("span", `${t.customer_open_tickets} open tickets`, "badge flag"));
  if (t.late_order) head.append(" ", el("span", "late shipment", "badge flag"));
  card.append(head, el("blockquote", t.message));

  const o = t.latest_order;
  card.append(el("p", o ? `Latest order: ${o.order_id} · ${o.status} · ${o.items} · ${inr(o.total)}` + (o.awb ? ` · ${o.courier} ${o.awb}` : "")
                       : "No orders found for this phone number.", "latest"));

  const id = `reply-${t.ticket_id}`;
  const label = el("label", "Suggested reply (edit before sending)");
  label.htmlFor = id;
  const area = el("textarea");
  area.id = id;
  area.rows = 4;
  area.value = t.suggested_reply;
  const btn = el("button", "Send");
  const status = el("span", "", "send-status");
  status.setAttribute("aria-live", "polite");
  btn.addEventListener("click", async () => {
    btn.disabled = true;
    const { ok, data } = await api(`/api/tickets/${encodeURIComponent(t.ticket_id)}/send`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reply: area.value }),
    });
    status.textContent = ok ? "Sent · ticket closed" : data.error;
    if (ok) { area.disabled = true; card.classList.add("done"); loadFlags(); } else btn.disabled = false;
  });
  card.append(label, area, btn, status);
  return card;
}

async function loadTickets() {
  const { data } = await api("/api/tickets");
  $("ticket-count").textContent = `(${data.tickets.length})`;
  $("tickets").replaceChildren(...data.tickets.map(ticketCard));
}

$("search-form").addEventListener("submit", search);
loadFlags();
loadTickets();
