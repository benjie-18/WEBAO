type Row = Record<string, any>;
type Call = (path: string, opts?: { method?: string; body?: unknown }) => Promise<Row>;
export function accounts(root: HTMLElement, api: Call, esc: (v: unknown) => string, fr: boolean) {
  const tr = (en: string, f: string) => (fr ? f : en);
  const money = (n: number, currency = "CAD") =>
    new Intl.NumberFormat(fr ? "fr-CA" : "en-CA", { style: "currency", currency }).format(n / 100);
  const date = (n: number) => new Date(n).toLocaleDateString(fr ? "fr-CA" : "en-CA", { dateStyle: "medium" });
  const endpoint = "/api/admin/account";
  const search = root.querySelector<HTMLInputElement>("[data-account-search]")!;
  const totals = root.querySelector<HTMLElement>("[data-account-stats]")!;
  function filter() {
    const query = search.value.trim().toLowerCase();
    for (const card of root.querySelectorAll<HTMLElement>("[data-client-id]"))
      card.hidden = !(
        (card.querySelector(".form-card-head")?.textContent || "") +
        " " +
        card.dataset.clientId
      )
        .toLowerCase()
        .includes(query);
  }
  search.oninput = filter;
  async function overview() {
    try {
      const d = await api(endpoint);
      const metrics = [
        [tr("Paid orders", "Commandes payées"), d.orders],
        [tr("Gross sales · CAD", "Ventes brutes · CAD"), money(d.gross)],
        [tr("Live offers", "Offres actives"), d.live],
        [tr("Offer purchases", "Offres achetées"), d.converted || 0],
        [tr("Failed emails", "Courriels échoués"), d.failed || 0],
      ];
      totals.innerHTML =
        '<div class="ac-metrics">' +
        metrics.map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join("") +
        "</div>" +
        (d.webhook ? "<p>Stripe webhook · " + esc(d.webhook.status) + " · " + date(d.webhook.checked) + "</p>" : "") +
        `<details><summary>${tr("Recent payments", "Paiements récents")}</summary>${d.latest.map((r: Row) => `<p>${date(r.created)} · <button class="admin-ghost-btn" data-find="${esc(r.email)}">${esc(r.email)}</button> · ${money(r.total)} · ${esc(r.mail)}</p>`).join("")}</details>`;
    } catch {
      totals.textContent = tr("Sales temporarily unavailable", "Ventes indisponibles");
    }
  }
  totals.onclick = (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>("[data-find]");
    if (button) {
      search.value = button.dataset.find!;
      root.querySelector<HTMLButtonElement>("[data-lookup]")!.click();
    }
  };
  const btn = (action: string, title: string, id = "") =>
    `<button type="button" class="admin-ghost-btn" data-ac="${action}" data-item="${esc(id)}">${title}</button>`;
  function draw(panel: HTMLElement, d: Row) {
    const active = (e: Row) => e.state === "active" && (!e.expires || e.expires > Date.now());
    panel.innerHTML = `<div class="ac-line"><b>${d.hasPassword ? tr("Password set", "Mot de passe créé") : tr("Setup pending", "Activation en attente")}</b>${btn("invite", tr("Send setup / reset", "Envoyer le lien"))}${btn("signout", tr("Sign out all devices", "Déconnecter les appareils"))}</div>
 <h4>${tr("Current services", "Services actuels")}</h4><p>${d.services.map((s: Row) => esc(s.title) + (s.legacy ? " *" : "")).join(" · ") || "—"}</p>
 <div class="ac-line">${btn("offer", tr("＋ Create offer", "＋ Créer une offre"))}${btn("grant", tr("＋ Add item · no charge", "＋ Ajouter sans frais"))}${d.linked ? btn("sync", tr("Sync Stripe history", "Synchroniser l’historique Stripe")) : ""}${btn("import", tr("Import Stripe order", "Importer une commande Stripe"))}</div>
 <form hidden class="ac-edit">
 <h4></h4><label>${tr("Linked service", "Service associé")}<select name="product"><option value="">${tr("Custom item", "Sur mesure")}</option>${Object.entries(
   d.products,
 )
   .map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`)
   .join("")}</select></label>
 <label>${tr("Client-facing name", "Nom visible par le client")}<input name="title" required maxlength="100"></label>
 <label class="ac-wide">${tr("Benefit or delivery details", "Avantage ou détails de livraison")}<textarea name="detail" maxlength="600"></textarea></label>
 <label data-sale>${tr("Price · CAD", "Prix · CAD")}<input name="amount" type="number" step="0.01" min="0.50" max="999999.99"></label>
 <label data-sale>${tr("Billing", "Facturation")}<select name="term"><option value="onetime">${tr("Once", "Une fois")}</option><option value="month">${tr("Monthly", "Mensuel")}</option><option value="year">${tr("Yearly", "Annuel")}</option></select></label>
 <label>${tr("Expires · optional", "Expiration facultative")}<input name="expires" type="date"></label>
 <label>${tr("Internal note", "Note interne")}<input name="reason" maxlength="220"></label>
 <p data-prvw class="ac-wide"></p><div class="ac-line ac-wide"><button type="submit" class="admin-ghost-btn" data-save></button><button type="submit" class="admin-ghost-btn" data-sale data-draft>${tr("Save draft", "Brouillon")}</button>${btn("cancel", tr("Cancel", "Annuler"))}</div>
 </form>
 <h4>${tr("Manual items & private offers", "Articles et offres privées")}</h4>
 ${
   d.entries
     .map(
       (
         e: Row,
       ) => `<div class="ac-record"><b>${esc(e.title)}</b> · ${e.kind === "grant" ? tr("No charge", "Sans frais") : money(e.cents) + " / " + esc(e.term)} · ${e.state === "active" && !active(e) ? tr("Expired", "Expiré") : esc(e.state)} ${e.expires ? " · " + date(e.expires) : ""}<p>${esc(e.detail)}</p>
 ${["purchased", "revoked"].includes(e.state) ? "" : (e.kind === "offer" ? (active(e) ? btn("pause", tr("Pause", "Suspendre"), e.id) : btn("publish", tr("Publish", "Publier"), e.id)) : "") + btn("revoke", tr("Withdraw", "Retirer"), e.id) + btn("copy", tr("Duplicate", "Dupliquer"), e.id)}</div>`,
     )
     .join("") || "—"
 }
 <p>${tr("Visible suggestions", "Suggestions visibles")} · ${d.offers.map((o: Row) => esc(o.title)).join(" · ") || "—"} ${d.hidden.includes("automatic") ? "" : btn("hide-auto", tr("Pause automatic suggestions", "Suspendre les suggestions automatiques"))} ${d.hidden.length ? btn("restore", tr("Restore dismissed", "Rétablir les suggestions")) : ""}</p>
 <details><summary>${tr("Orders & email delivery", "Commandes et courriels")} (${d.history.length})</summary>
 ${d.history.map((o: Row) => `<div class="ac-record">${date(o.created)} · <b>${money(o.total, o.currency)}</b> · ${o.lines.map((l: Row) => esc(l.title)).join(", ")} · ${esc(o.status || "")} ${o.refunded ? " − " + money(o.refunded, o.currency) : ""}<br>${esc(o.id || "")} · ${esc(o.mail || "")} ${o.mail === "failed" ? btn("retry", tr("Retry", "Réessayer"), o.id) : ""}</div>`).join("")}</details>
 <details><summary>${tr("Activity", "Activité")}</summary>${d.activity.map((a: Row) => `<p>${date(a.at)} · ${esc(a.action)} · ${esc(a.item)}</p>`).join("")}</details>`;
    const form = panel.querySelector("form")!,
      field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
    function preview() {
      form.querySelector("[data-prvw]")!.textContent = [
        field("title").value,
        field("detail").value,
        form.dataset.kind === "offer"
          ? money(Math.round(Number(field("amount").value) * 100)) + " · " + (field("term") as unknown as HTMLSelectElement).selectedOptions[0].text
          : tr("Included at no charge", "Sans frais"),
      ].filter(Boolean).join(" · ");
    }
    form.oninput = preview;
    field("product").onchange = () => {
      if (field("product").value) field("title").value = d.products[field("product").value];
      preview();
    };
    function edit(kind: string, entry?: Row) {
      form.reset();
      form.hidden = false;
      form.dataset.kind = kind;
      form.dataset.id = crypto.randomUUID();
      const sale = kind === "offer";
      form.querySelector("h4")!.textContent = sale
        ? tr("Private offer", "Offre privée")
        : tr("Manual service", "Service manuel");
      form.querySelector("[data-save]")!.textContent = sale
        ? tr("Publish to portal", "Publier au portail")
        : tr("Add without billing", "Ajouter sans facturer");
      for (const label of form.querySelectorAll<HTMLElement>("[data-sale]")) label.hidden = !sale;
      field("amount").required = sale;
      if (entry) {
        for (const k of ["product", "title", "detail", "term"]) field(k).value = entry[k];
        if (sale) field("amount").value = String(entry.cents / 100);
      }
      preview();
      field("title").focus();
    }
    panel.onclick = (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-ac]");
      if (!b) return;
      const action = b.dataset.ac!,
        item = b.dataset.item;
      if (action === "cancel") {
        form.hidden = true;
        return;
      }
      if (action === "offer" || action === "grant") return edit(action);
      if (action === "copy") {
        const entry = d.entries.find((x: Row) => x.id === item);
        return edit(entry.kind, entry);
      }
      if (action === "import") {
        const session = prompt(tr("Paid Stripe checkout session ID", "Identifiant de session Stripe payée"));
        if (session) void load(panel, { action, item: session.trim() });
        return;
      }
      const reason = action === "revoke" ? prompt(tr("Reason for withdrawal", "Raison du retrait")) : "";
      if (action === "revoke" && !reason) return;
      if (
        confirm(
          b.textContent +
            " · " +
            panel.closest("[data-client-id]")?.querySelector(".form-card-head strong")?.textContent +
            "?",
        )
      )
        void load(panel, { action, item, reason });
    };
    form.onsubmit = (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      void load(panel, {
        ...values,
        action: form.dataset.kind,
        item: form.dataset.id,
        cents: Math.round(Number(values.amount) * 100),
        expires: values.expires ? new Date(values.expires + "T23:59:59").getTime() : 0,
        draft: e.submitter?.hasAttribute("data-draft"),
      });
    };
  }
  async function load(panel: HTMLElement, body?: Row) {
    if (panel.ariaBusy === "true") return;
    const id = panel.closest<HTMLElement>("[data-client-id]")!.dataset.clientId;
    const msg = panel.parentElement!.querySelector<HTMLElement>("[data-account-msg]")!;
    panel.ariaBusy = "true";
    panel.inert = true;
    msg.textContent = tr("Working…", "En cours…");
    try {
      const url = endpoint + "?client=" + encodeURIComponent(id!);
      let result = await api(url, body ? { method: "POST", body } : {});
      let count = 0;
      while (result.next) {
        count += result.imported;
        msg.textContent = tr("Importing orders…", "Importation des commandes…") + " " + count;
        result = await api(url, { method: "POST", body: { action: "sync", item: result.next } });
      }
      draw(panel, result);
      msg.textContent =
        body?.action === "sync"
          ? tr("Orders imported", "Commandes importées") + " · " + (count + result.imported)
          : body
            ? tr("Saved", "Enregistré")
            : "";
      if (body) void overview();
    } catch (error) {
      msg.textContent = error instanceof Error ? error.message : tr("Try again", "Réessayez");
    } finally {
      panel.inert = false;
      panel.ariaBusy = "false";
    }
  }
  root.addEventListener("click", (event) => {
    const toggle = (event.target as HTMLElement).closest<HTMLButtonElement>("[data-ac-open]");
    if (!toggle) return;
    const panel = toggle.parentElement!.querySelector<HTMLElement>("[data-account-panel]")!;
    panel.hidden = !panel.hidden;
    toggle.setAttribute("aria-expanded", String(!panel.hidden));
    if (!panel.hidden) void load(panel);
  });
  return { filter, overview };
}
