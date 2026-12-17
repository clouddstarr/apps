(() => {
  // web/safety.js
  var sensitive = /rechnung|invoice|zahlung|quittung|beleg|vertrag|verträge|kündigung|mahnung|versicherung|steuer|gehalt|kontoauszug|banking|passwort|sicherheit|anmeldung|bestätigungscode|verification code|password|security|arzt|termin|rezept|buchungsbestätigung|ticket|garantie|verifikationscode|wiederherstellung/i;
  var campaigns = /* @__PURE__ */ new Set(["news", "promo", "social", "old"]);
  function protection(m) {
    if (m.cat === "bills") return "Rechnung oder Beleg";
    if (m.cat === "personal") return "Pers\xF6nliche Nachricht";
    if (m.cat === "notif") return "Konto oder System";
    if (!m.fromAddr?.includes("@") || !m.subject || m.subject === "(kein Betreff)") return "Unvollst\xE4ndige Angaben";
    if (sensitive.test(m.subject)) return "Wichtiger Betreff";
    return "";
  }
  function eligible(m, kind) {
    if (kind === "keep" || kind === "arch") return true;
    if (protection(m)) return false;
    if (kind === "uns") return Boolean(m.unsub) && campaigns.has(m.cat);
    return kind === "del";
  }

  // lib/classify.js
  var SOCIAL = [
    "facebookmail.com",
    "facebook.com",
    "instagram.com",
    "linkedin.com",
    "twitter.com",
    "x.com",
    "pinterest.com",
    "xing.com",
    "tiktok.com",
    "reddit.com",
    "youtube.com",
    "snapchat.com",
    "meetup.com",
    "nebenan.de"
  ];
  var SHIP_DOMAINS = [
    "dhl.de",
    "dhl.com",
    "deutschepost.de",
    "myhermes.de",
    "hermesworld.com",
    "dpd.de",
    "dpd.com",
    "gls-group.eu",
    "gls-pakete.de",
    "ups.com",
    "fedex.com",
    "amazon.de"
  ];
  var BRANDS = {
    sparkasse: ["sparkasse.de", "s-"],
    paypal: ["paypal."],
    dhl: ["dhl.", "deutschepost."],
    amazon: ["amazon."],
    telekom: ["telekom.", "t-online."],
    volksbank: ["volksbank", "vr.de"],
    postbank: ["postbank."],
    commerzbank: ["commerzbank."],
    netflix: ["netflix."],
    apple: ["apple.com", "icloud.com"],
    microsoft: ["microsoft.", "outlook.", "live."],
    vodafone: ["vodafone."],
    "web.de": ["web.de"],
    gmx: ["gmx."]
  };
  var RX = {
    bill: /rechnung|invoice|zahlungsbest|zahlungseingang|quittung|beleg|receipt|abrechnung|kontoauszug|lastschrift|ihre zahlung|payment (received|confirmation)|gutschrift/i,
    ship: /sendung|paket|zustellung|zugestellt|versand|tracking|lieferung|shipped|delivered|unterwegs/i,
    promo: /rabatt|%|angebot|sale\b|deal|gutschein|gratis|kostenlos|sparen|spare |nur (heute|noch)|black friday|cyber|exklusiv|coupon|aktion/i,
    notif: /anmeld|sicherheit|security|passwort|password|verif|best[äa]tig|code|login|sign[- ]?in|konto|account|speicher/i,
    phish: /gesperrt|suspend|verifizieren sie|dringend|ungewöhnliche aktivit|zollgebühr|gewonnen|lottery|bitcoin/i
  };
  var AUTO_LOCAL = /(^|[-_.])(no-?reply|do-?not-?reply|donotreply)([-_.]|$)|^(notification|notifications|info|news|newsletter|service|mailer|automated|alert|alerts|support|hello|team|marketing|angebote|kundenservice|bounce|auto-confirm|confirm|order|orders|bestellung|shipment|versand|rechnung|rechnungen|billing|invoice|security|account|digest|updates|mailing|post|kontakt)/i;
  var has = (domain, list2) => list2.some((d) => domain === d || domain.endsWith("." + d));
  function classify(m, now = Date.now()) {
    const addr = (m.fromAddr || "").toLowerCase();
    const [local = "", domain = ""] = addr.split("@");
    const name = (m.fromName || "").toLowerCase();
    const subj = m.subject || "";
    const h = m.headers || {};
    const bulk = !!(h["list-unsubscribe"] || h["list-id"] || /bulk|list/i.test(h["precedence"] || ""));
    const auto = bulk || AUTO_LOCAL.test(local) || !!h["auto-submitted"] && h["auto-submitted"] !== "no";
    let cat2;
    for (const [brand, doms] of Object.entries(BRANDS)) {
      if (name.includes(brand) && !doms.some((d) => domain.includes(d.replace(/\.$/, "")))) {
        cat2 = "spam";
        break;
      }
    }
    if (!cat2 && RX.phish.test(subj) && !bulk && auto) cat2 = "spam";
    if (!cat2 && m.size > 8 * 1024 * 1024) cat2 = "big";
    if (!cat2 && has(domain, SOCIAL)) cat2 = "social";
    if (!cat2 && (RX.bill.test(subj) && (auto || m.pdf || m.attach) || m.pdf && /rechnung|invoice|billing|buchhaltung/i.test(local + subj))) cat2 = "bills";
    if (!cat2 && auto && (has(domain, SHIP_DOMAINS) && RX.ship.test(subj) || RX.ship.test(subj) && /dhl|hermes|dpd|gls|ups/i.test(addr + subj))) cat2 = "ship";
    if (!cat2 && bulk) cat2 = RX.promo.test(subj) ? "promo" : "news";
    if (!cat2 && auto) cat2 = RX.promo.test(subj) ? "promo" : "notif";
    if (!cat2) cat2 = "personal";
    const THREE_Y = 3 * 365 * 864e5;
    if (["news", "promo", "social", "ship", "notif"].includes(cat2) && m.date && now - m.date > THREE_Y) cat2 = "old";
    return cat2;
  }

  // web/model.js
  var categories = [
    ["news", "Newsletter", "#387665", 1240, "Wanderlust|Stadtmagazin|Die Morgenpost|Gartenzeit|B\xFCcherinsel|Wochenblick", "Dein Wochenbrief|Neues f\xFCr den Sonntag|Die sch\xF6nsten Ausfl\xFCge"],
    ["promo", "Werbung & Angebote", "#c07042", 968, "Nordmarkt|Lichtblick|Papierhaus|Laufwerk|Kaffeekiste", "Heute 20 % sparen|Dein Gutschein wartet|Die neuen Angebote"],
    ["social", "Soziale Netzwerke", "#8765a9", 736, "Freundeskreis|Bilderwand|Jobnetz|Ideenboard", "Du hast neue Nachrichten|Ein neuer Beitrag|Dein Wochenr\xFCckblick"],
    ["ship", "Bestellungen & Versand", "#426fa4", 564, "Paketpost|Nordversand|Versandwerk|Stadtkurier", "Paket unterwegs|Deine Lieferung ist da|Bestellung best\xE4tigt"],
    ["bills", "Rechnungen", "#aa7a20", 422, "Stadtwerke|Mobilnetz|Wolkenraum|Bahnreisen", "Deine Rechnung|Zahlung erhalten|Dein Beleg"],
    ["notif", "System & Konten", "#467c87", 352, "Kalender|Cloudbox|Datenwerk", "Neue Anmeldung|Speicher\xFCbersicht|Kontohinweis"],
    ["personal", "Pers\xF6nlich", "#be637b", 289, "Lena Bauer|Felix Klein|Mia Berger|Jonas Beck", "Wochenendpl\xE4ne|Fotos vom Ausflug|Kaffee am Freitag?"],
    ["old", "\xC4lter als 3 Jahre", "#847462", 208, "Reisefieber|Messeforum|Kulturverein", "R\xFCckblick im Juni|Termine f\xFCr den Herbst|Dein Programm"],
    ["big", "Gro\xDFe Anh\xE4nge", "#6673aa", 156, "Designb\xFCro|Fotostudio|Druckhaus", "Deine Fotos als ZIP|Unterlagen zum Download|Entw\xFCrfe im Anhang"],
    ["spam", "Spam-Verdacht", "#bc5142", 65, "Bonusaktion|Kontocheck|Gewinnspiel", "Dringende Pr\xFCfung|Sie haben gewonnen|Konto gesperrt"]
  ].map(([id, label, color, count, names2, subjects]) => ({ id, label, color, count, names: names2.split("|"), subjects: subjects.split("|") }));
  var category = Object.fromEntries(categories.map((c) => [c.id, c]));
  function sample(seed = 0) {
    const mails = [], now = Date.now();
    for (const c of categories) {
      for (let i = 0; i < c.count; i++) {
        const j = (i + seed) % 100;
        const k = Math.floor((j / 100) ** 1.55 * c.names.length);
        const name = c.names[k], account = ["Gmail", "Outlook", "Yahoo"][(k + c.label.length + seed) % 3];
        const days = c.id === "old" ? 1200 + i : Math.floor(i * 0.81) + seed;
        mails.push({
          cat: c.id,
          account,
          fromName: name,
          fromAddr: "post@" + name.toLowerCase().replace(/[^a-z]/g, "") + ".invalid",
          subject: c.subjects[(i + seed) % 3],
          date: now - days * 864e5 - i * 6e4,
          size: (c.id === "big" ? 1e7 : 25e3) + i * 1631 % 8e4,
          read: i % 11 <= k,
          unsub: ["news", "promo", "social"].includes(c.id)
        });
      }
    }
    return mails;
  }
  function normalize(mails, account) {
    return mails.map((m, i) => ({
      ...m,
      id: i,
      cat: m.cat || classify(m),
      account: account || m.account,
      fromName: m.fromName?.split("<")[0].trim() || m.fromAddr
    }));
  }
  function groups(mails) {
    const set = /* @__PURE__ */ new Map();
    for (const m of mails) {
      const key2 = JSON.stringify([m.account, m.cat, m.fromAddr.toLowerCase()]);
      if (!set.has(key2)) set.set(key2, { key: key2, cat: m.cat, name: m.fromName, addr: m.fromAddr, account: m.account, items: [], size: 0, latest: 0 });
      const g = set.get(key2);
      g.items.push(m);
      g.size += m.size || 0;
      g.latest = Math.max(g.latest, m.date || 0);
    }
    return [...set.values()].sort((a, b) => b.items.length - a.items.length);
  }
  function record(state2, items, kind) {
    if (!items.length || items.some((m) => m.action) || !["del", "arch", "keep", "uns"].includes(kind)) return;
    if (items.some((m) => !eligible(m, kind))) return;
    items.forEach((m) => m.action = kind);
    state2.history.unshift({ kind, items, time: Date.now() });
  }
  function undo(state2, index = 0) {
    const [step] = state2.history.splice(index, 1);
    if (step) step.items.forEach((m) => delete m.action);
  }

  // web/plan.js
  function bytes(items) {
    return items.reduce((sum, m) => sum + (m.size || 0), 0);
  }
  function suggest(g, now = Date.now()) {
    const { items, cat: cat2 } = g;
    const important = items.find(protection);
    if (important) return { rank: 0, text: protection(important) + " \xB7 einzeln pr\xFCfen oder behalten" };
    if (cat2 === "spam") return { rank: 0, text: "Verd\xE4chtige Nachricht \xB7 keine Links \xF6ffnen oder Abmeldung versuchen" };
    if (cat2 === "big") return { rank: 2, text: "Gro\xDFe Nachrichten einzeln pr\xFCfen. Ablegen spart keinen Speicher." };
    const n = items.length;
    const old = items.every((m) => m.date > 0 && now - m.date > 180 * 864e5);
    const seldom = items.every((m) => typeof m.read === "boolean") && items.filter((m) => m.read).length / n < 0.15;
    if (campaigns.has(cat2) && n >= 5) {
      if (seldom) return { rank: 6, text: "Weniger als 15 % gelesen \xB7 Abo pr\xFCfen" };
      if (old) return { rank: 5, text: "Alle \xE4lter als sechs Monate \xB7 Auswahl pr\xFCfen" };
      return { rank: 4, text: "H\xE4ufiger Versand \xB7 nach Betreff durchsehen" };
    }
    if (old) return { rank: 3, text: "\xC4lter als sechs Monate \xB7 pr\xFCfen, was du noch brauchst" };
    return { rank: 1, text: "Erst Betreff und Absender pr\xFCfen" };
  }
  function prioritize(list2) {
    const ranked = list2.map((g) => ({ g, rank: suggest(g).rank }));
    return ranked.sort((a, b) => b.rank - a.rank || b.g.items.length - a.g.items.length).map((x) => x.g);
  }
  function analyze(rows) {
    const protectedRows = [], free = [], known = [], subs = [];
    for (const mail of rows) {
      if (protection(mail)) protectedRows.push(mail);
      else free.push(mail);
      if (mail.size > 0) known.push(mail);
      if (eligible(mail, "uns")) subs.push(mail);
    }
    return {
      ideas: prioritize(groups(free)).filter((g) => suggest(g).rank >= 3),
      space: groups(known).sort((a, b) => b.size - a.size),
      subs: groups(subs),
      safe: groups(protectedRows),
      known: known.length,
      total: bytes(known)
    };
  }

  // web/analysis-view.js
  var labels = { ideas: "Vorschl\xE4ge", space: "Speicher", subs: "Abos", safe: "Gesch\xFCtzt" };
  var fmt = (n) => n.toLocaleString("de-DE");
  function planView(rows, tab, mode2, { btn: btn2, chip: chip2, esc: esc2, icon: icon2, size: size2, accountFilter: accountFilter2 }) {
    const plan = analyze(rows), list2 = plan[tab];
    const count = list2.reduce((n, g) => n + g.items.length, 0);
    const share = plan.known === rows.length ? "" : " \xB7 " + fmt(rows.length - plan.known) + " ohne Gr\xF6\xDFenangabe";
    const tops = list2.slice(0, 5).reduce((n, g) => n + g.items.length, 0);
    const hints = {
      ideas: "Porto sortiert lokal nach H\xE4ufigkeit und Alter. In der Demo z\xE4hlt auch die Leserate. Gesch\xFCtzte Mails werden ausgelassen.",
      space: "Gr\xF6\xDFe der offenen Nachrichten einschlie\xDFlich Anh\xE4ngen. Bei Gmail sind es Sch\xE4tzwerte. Ablegen oder Vormerken gibt keinen Speicher frei.",
      subs: "Nur Nachrichten mit Abmeldehinweis. Bei echten Mails kannst du die Abmeldung vormerken und im Postfach beim Anbieter selbst pr\xFCfen. Porto \xF6ffnet keine Abmeldelinks.",
      safe: "Diese Mails sind vom schnellen L\xF6schen und Abmelden ausgenommen. Die Erkennung nach Gruppe und Betreff kann wichtige Mails \xFCbersehen."
    };
    const intro = {
      ideas: tops ? "Mit " + Math.min(5, list2.length) + " Gruppen pr\xFCfst du " + fmt(tops) + " Mails" : "Keine weiteren Empfehlungen",
      space: plan.known ? size2(plan.total) + " in " + fmt(plan.known) + " Mails" + share : "Keine Gr\xF6\xDFenangaben verf\xFCgbar",
      subs: fmt(list2.length) + " m\xF6gliche Abos",
      safe: fmt(count) + " gesch\xFCtzte Mails"
    };
    const missing = tab === "space" || tab === "subs";
    const extra = mode2 === "Outlook" ? "Outlook liefert mit den aktuellen Rechten keine Gr\xF6\xDFen oder Abmeldehinweise." : mode2 === "Gmail" ? "W\xE4hle f\xFCr eine neue Sitzung die zus\xE4tzliche Gmail-Analyse, wenn du diese Angaben einbeziehen m\xF6chtest." : "";
    const html = `<div class="line spread">${btn2("home", "\u2190 \xDCbersicht", "flat")}${accountFilter2()}</div>
 <div class="section"><h2>Dein Aufr\xE4umplan</h2></div>
 <div class="plan-tabs">${Object.entries(labels).map(([k, t]) => btn2("plan:" + k, t, tab === k ? "primary" : "", 'aria-pressed="' + (k === tab) + '"')).join("")}</div>
 <section class="plan-intro"><h3>${intro[tab]}</h3><p>${hints[tab]}</p>
 ${!list2.length && missing ? "<p>" + extra + "</p>" : ""}
 ${tab === "ideas" && list2.length ? btn2("round", icon2("bolt") + "Erste " + Math.min(5, list2.length) + " pr\xFCfen", "primary") : ""}
 </section>
 <div class="plan-list">${list2.map((g, i) => {
      const fraction = tab === "space" ? g.size / plan.total : g.items.length / Math.max(count, 1);
      const c = category[g.cat];
      const note = tab === "space" ? Math.round(100 * fraction) + " % des erfassten Volumens" : tab === "subs" ? mode2 === "Demo" ? "Demo-Abo" : g.items.every((m) => m.oneClick) ? "Ein-Klick-Hinweis vorhanden" : "Abmeldehinweis vorhanden" : suggest(g).text;
      return btn2("group:" + i, chip2(c) + '<span class="grow"><b>' + esc2(g.name) + "</b><small>" + esc2(g.account) + " \xB7 " + c.label + " \xB7 " + fmt(g.items.length) + ' Mails</small><span class="why">' + note + "</span>" + (tab === "space" ? '<span class="track"><i style="--c:' + c.color + ";width:" + fraction * 100 + '%"></i></span>' : "") + "</span>" + (tab === "space" ? "<b>" + size2(g.size) + "</b>" : "") + icon2("right"), "rowcard");
    }).join("")}</div>`;
    return { html, list: list2 };
  }

  // web/icons.js
  var ICON = {
    news: '<path d="M4 5h13v14H6a2 2 0 0 1-2-2z"/><path d="M17 9h3v8a2 2 0 0 1-2 2"/><path d="M8 9h5M8 13h5M8 16h3"/>',
    bills: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6M9 15h4"/>',
    promo: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
    social: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    ship: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/>',
    notif: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    personal: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    old: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
    big: '<path d="M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7"/>',
    spam: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4M12 17h.01"/>',
    del: '<path d="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>',
    uns: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
    arch: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M12 10v6M9.5 13.5 12 16l2.5-2.5"/>',
    keep: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    inbox: '<path d="M3 13h5l1.5 2.5h5L16 13h5"/><path d="M5 5h14l2 8v6H3v-6z"/>',
    bolt: '<path d="M13 3 5 13h6l-1 8 8-10h-6z"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9V16h7v-2.1A6 6 0 0 0 12 3z"/>',
    drive: '<rect x="3" y="13" width="18" height="7" rx="2"/><path d="M5 13 7 5h10l2 8M7 16.5h.01"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    clip: '<path d="M20 11.5 12 19.5a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.2a1.7 1.7 0 0 1-2.4-2.4L15 7"/>',
    done: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.5 2.5 2.5 4.5-5"/>',
    chev: '<path d="m6 9 6 6 6-6"/>',
    swap: '<path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7"/>',
    refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/>'
  };

  // web/coast.svg
  var coast_default = '<svg viewBox="0 0 640 260" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">\n<defs>\n <filter id="paper"><feTurbulence type="fractalNoise" baseFrequency=".54" numOctaves="3" stitchTiles="stitch"/></filter>\n <path id="gull" d="M0 0Q9-2 14 5Q17-3 27-4Q17 0 14 9Q9 2 0 0" fill="#204b42"/>\n <path id="pine" d="M0 0L6-23H2L9-39H6L13-58L20-39H17L24-23H20L27 0Z"/>\n <g id="boat"><path d="M0 0H44L36 7H8Z" fill="#224c47"/><path d="M24-49V-3H0Z" fill="#fffdf3"/><path d="M27-37V-3H43Z" fill="#c78555"/><path d="M25-52V0" stroke="#285852" stroke-width="1.5"/></g>\n</defs>\n<circle cx="372" cy="94" r="63" fill="#f3c27b"/>\n<g fill="#fffdf3" opacity=".8"><path d="M215 79q7-7 22-7q13-19 34-6q16-10 27 5q16 0 26 8Z"/><path d="M509 55q12-9 29-8q21-24 44-5q17-5 24 6l18 7Z"/><path d="M345 112q10-6 20-6q13-13 34-3q14-4 23 5l19 4Z"/></g>\n<use href="#gull" transform="translate(165 83) rotate(7) scale(.8)"/><use href="#gull" transform="translate(195 52) scale(1.05)"/><use href="#gull" transform="translate(236 39) scale(.56)"/><use href="#gull" transform="translate(347 59) rotate(-8) scale(.6)"/>\n<path fill="#bdd5c7" d="M0 162Q43 150 77 156T142 150Q196 124 257 145T348 148Q390 133 424 141L510 130L640 100V230H0Z"/>\n<path fill="#8fb9ad" d="M0 172L100 157Q149 144 205 161L264 168L323 159L373 157L471 140L540 128L640 98V229H0Z"/>\n<path fill="#6ba299" d="M0 169H640V260H0Z"/>\n<path fill="#a2c9bb" d="M0 170H422L318 178L351 183L248 189L357 194L182 205L348 211L96 232L0 250Z"/>\n<g stroke="#eaf1dc" stroke-linecap="round" fill="none" opacity=".9"><path d="M56 185H142M0 203H87M100 203H124M296 172H387M324 177H365M185 179H230M224 197H294M154 219H242M212 224H255M23 249H126M275 237H370M343 243H384M173 252H214M301 211H329M296 216H312M110 191H169M0 235H51M75 235H94M227 241H250"/><path d="M315 186H407M350 191H377M336 199H400M334 202H351M292 228H400" stroke-width="2"/></g>\n<use href="#boat" transform="translate(190 205) scale(1.1)"/><use href="#boat" transform="translate(283 184) scale(.46)"/>\n<path d="M315 224L339 215L348 198L390 179L403 164L456 145L509 140L580 165L640 150V260H505L457 240L378 239Z" fill="#29594f"/>\n<path d="M356 223L371 204L413 193L386 213L381 230ZM418 227L428 196L468 183L451 209L445 228ZM485 211L505 183L532 191L523 211Z" fill="#4a7864"/>\n<path d="M358 198Q423 139 485 145Q555 159 640 114V183L510 179L459 169Z" fill="#729670"/>\n<path d="M392 180Q447 139 519 154L489 159L457 157Z" fill="#b9bb78"/>\n<g transform="translate(466 31)">\n <path d="M-21 124L-12 40H12L21 124Z" fill="#fff9df"/>\n <path d="M-16 74L-14 54H14L16 74ZM-20 112L-18 91H18L20 112Z" fill="#c65f3c"/>\n <path d="M4 41H12L21 124H6Z" fill="#173f39" opacity=".19"/>\n <path d="M-17 36H17V42H-17ZM-13 16H13V34H-13ZM-16 16L0 4L16 16Z" fill="#1e4942"/>\n <path d="M-9 19H9V32H-9Z" fill="#ffda8e"/><path d="M0 4V-3M-4 18V32M4 18V32M-20 37V29H20V37" stroke="#20463e" stroke-width="1.6" fill="none"/>\n <path d="M-3 79H3V87H-3ZM-3 47H3V53H-3ZM-4 124V115Q0 110 4 115V124Z" fill="#1f4943"/>\n</g>\n<path d="M485 154V136H539V158Z" fill="#fff3cf"/><path d="M481 137L493 124H532L544 138Z" fill="#bb5e3b"/><path d="M507 125V118H514V125M494 151V142H501V152M519 154V142H526V155" fill="#254c42"/>\n<g fill="#316558"><use href="#pine" x="540" y="158"/><use href="#pine" transform="translate(566 158) scale(1.45)"/><use href="#pine" x="591" y="142"/></g>\n<path d="M384 260Q421 224 470 224Q511 182 573 180L640 154V260Z" fill="#8b9d65"/><path d="M440 260Q506 222 584 206L640 178V260Z" fill="#386752"/>\n<path d="M448 260Q609 188 510 176Q567 179 640 142V156Q582 177 553 180Q604 202 496 260" fill="#efcf90"/>\n<g fill="#143f38"><use href="#pine" transform="translate(600 214) scale(2.15)"/><use href="#pine" transform="translate(575 231) scale(1.35)"/><path d="M508 260Q522 240 544 246Q554 220 577 226Q618 184 640 207V260Z"/></g>\n<path d="M0 0H640V260H0Z" filter="url(#paper)" opacity=".12"/>\n</svg>\n';

  // web/app.js
  var planTab = "ideas";
  Object.assign(ICON, {
    home: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    senders: '<circle cx="9" cy="8" r="4"/><path d="M2 20v-1a7 5 0 0 1 14 0v1M16 4q6 4 0 8m2 3q4 1 4 5"/>',
    history: '<path d="M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l4 2"/>',
    arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
    sort: '<path d="M7 20V4m-4 4 4-4 4 4m6-4v16m-4-4 4 4 4-4"/>',
    right: '<path d="m9 6 6 6-6 6"/>'
  });
  var $3 = (id) => document.getElementById(id);
  var esc = (value) => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
  var fmt2 = (n) => n.toLocaleString("de-DE");
  var icon = (n) => '<svg class="i" aria-hidden="true" viewBox="0 0 24 24">' + ICON[n] + "</svg>";
  var btn = (a, t, c = "", attr = "") => '<button class="' + c + '" data-do="' + a + '" ' + attr + ">" + t + "</button>";
  var chip = (c) => '<span class="chip" style="--c:' + c.color + '">' + icon(c.id) + "</span>";
  var date = (m) => Number.isFinite(m.date) ? new Date(m.date).toLocaleDateString("de-DE") : "Ohne Datum";
  var size = (n) => n ? n < 1048576 ? Math.ceil(n / 1024) + " KiB" : (n / 1048576).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " MiB" : "";
  var select = (id, options, value, label) => '<select aria-label="' + label + '" id="' + id + '">' + options.map(([v, t]) => '<option value="' + v + '" ' + (v === value ? "selected" : "") + ">" + esc(t) + "</option>").join("") + "</select>";
  var modal = $3("modal");
  var view = $3("view");
  var profiles = /* @__PURE__ */ new Map();
  var labels2 = { keep: "Behalten", arch: "Ablegen", uns: "Abmelden & l\xF6schen", del: "Papierkorb" };
  var tabs = { home: "\xDCbersicht", senders: "Absender", history: "Verlauf" };
  var accounts = ["Gmail", "Outlook", "Yahoo"];
  var state;
  var mode = "";
  var profile = "Alex";
  var page = "home";
  var filter = "";
  var cat = "";
  var query = "";
  var sort = "count";
  var order = "volume";
  var generation = 0;
  var list = [];
  var queue = [];
  var position = 0;
  var detail = [];
  var selection = /* @__PURE__ */ new Set();
  var pending;
  var timer;
  function reset() {
    generation++;
    state = null;
    mode = "";
    filter = cat = query = "";
    page = "home";
    modal.close();
    modal.replaceChildren();
    view.replaceChildren();
    $3("toast").hidden = true;
    $3("user").replaceChildren();
    $3("tabs").replaceChildren();
    list = [];
    queue = [];
    detail = [];
    selection.clear();
    pending = null;
  }
  function demo(name) {
    reset();
    profile = name;
    mode = "Demo";
    if (!profiles.has(name)) profiles.set(name, { mails: normalize(sample(profiles.size)), history: [] });
    state = profiles.get(name);
    render();
  }
  function show(mails, account = "Dateien") {
    mode = account;
    state = { mails: normalize(mails, account), history: [] };
    render();
  }
  function open(title, body) {
    modal.innerHTML = '<div class="line spread"><h3>' + esc(title) + "</h3>" + btn("close", icon("x"), "", 'aria-label="Schlie\xDFen"') + "</div>" + body;
    if (!modal.open) modal.showModal();
    modal.scrollTop = 0;
  }
  function active() {
    return state.mails.filter((m) => !filter || m.account === filter);
  }
  function visible() {
    return active().filter((m) => !m.action);
  }
  function render() {
    if (!state) return;
    $3("tabs").innerHTML = Object.entries(tabs).map(([id, t]) => btn(id, icon(id) + t, page === id ? "active" : "")).join("");
    const name = mode === "Demo" ? profile : mode;
    $3("user").innerHTML = '<span class="badge">' + (mode === "Demo" ? "Demomodus" : "Nur lesen") + "</span>" + btn("profile", '<span class="avatar">' + esc(name[0].toUpperCase()) + '</span><span class="name">' + esc(name) + "</span>" + icon("chev"), "profile", 'aria-label="Profil und Postf\xE4cher"');
    const rows = visible();
    list = groups(rows);
    if (page === "home") dashboard(rows);
    if (page === "plan") {
      const result = planView(rows, planTab, mode, { btn, chip, esc, icon, size, accountFilter });
      list = result.list;
      view.innerHTML = result.html;
    }
    if (page === "senders") senders();
    if (page === "history") historyView();
    if (page === "quick") quick();
    view.insertAdjacentHTML("beforeend", "<footer>" + icon("lock") + (mode === "Demo" ? " Beispieldaten \xB7 Alle Aktionen sind simuliert. Beim Neuladen beginnt die Demo von vorn." : " Nur Lesezugriff \xB7 Entscheidungen gelten nur in dieser Ansicht.") + "</footer>");
  }
  function accountFilter() {
    return mode === "Demo" ? '<div class="select">' + icon("inbox") + select("account", [["", "Alle Postf\xE4cher"], ...accounts.map((a) => [a, a])], filter, "Postfach") + "</div>" : "";
  }
  function row(g, i) {
    return btn("group:" + i, chip(category[g.cat]) + '<span class="grow"><b>' + esc(g.name) + "</b><small>" + esc(g.account) + " \xB7 " + category[g.cat].label + (g.size ? " \xB7 " + size(g.size) : "") + "</small></span><b>" + fmt2(g.items.length) + "</b>" + icon("right"), "rowcard");
  }
  function dashboard(rows) {
    const all = active(), total = all.length, done = total - rows.length;
    const counts = categories.map((c) => ({ ...c, n: rows.filter((m) => m.cat === c.id).length }));
    if (order === "volume") counts.sort((a, b) => b.n - a.n);
    if (order === "alpha") counts.sort((a, b) => a.label.localeCompare(b.label, "de"));
    const max = Math.max(1, ...counts.map((c) => c.n));
    const potential = rows.filter((m) => !protection(m) && ["news", "promo", "social", "old"].includes(m.cat)).length;
    const percent = done === total && total ? 100 : Math.min(99, Math.round(done / Math.max(1, total) * 100));
    const score = rows.length ? Math.round(100 - rows.filter((m) => ["news", "promo", "social", "old", "ship", "spam"].includes(m.cat)).length / rows.length * 100) : 100;
    view.innerHTML = `<section class="hero">${coast_default}<h1>${mode === "Demo" ? "Hallo, " + esc(profile) + "!" : "Dein Posteingang"}</h1>
 <div class="stats"><span><b>${fmt2(rows.length)}</b> offene Mails</span><span><b>${list.length}</b> Absender</span><span><b>${done.toLocaleString("de-DE")}</b> sortiert</span></div>
 ${btn("quick", icon("bolt") + "Schnell-Sortierer starten", "primary", rows.some((m) => !protection(m)) ? "" : "disabled")}${btn("plan:ideas", icon("bulb") + "Aufr\xE4umplan", "plan-link")}</section>
 <div class="section"><h2>Deine Mailgruppen</h2><div class="tool">${accountFilter()}<div class="select">${icon("sort")}${select("order", [["volume", "Nach Anzahl"], ["alpha", "Nach Name"], ["default", "Standard"]], order, "Reihenfolge")}</div></div></div>
 <div class="grid">${counts.map((c) => btn("cat:" + c.id, `<span class="line">${chip(c)}${icon("right")}</span><span class="num">${fmt2(c.n)}</span><span class="label">${c.label}</span><span class="track"><i style="--c:${c.color};width:${100 * c.n / max}%"></i></span>`, "tile")).join("")}</div>
 <div class="lower"><section class="panel"><div class="line spread"><h3>H\xE4ufigste Absender</h3>${btn("senders", "Alle ansehen " + icon("arrow"), "flat")}</div>
 ${list.slice(0, 4).map(row).join("") || "<p>Keine offenen Mails.</p>"}</section>
 <section class="panel"><h3>Dein Fortschritt</h3><div class="line meter"><div class="ring" style="--p:${percent}%"><div>${percent} %</div></div><div><b>${fmt2(done)} von ${fmt2(total)} sortiert</b><p>${fmt2(potential)} Mails aus Newslettern, Werbung, sozialen Netzwerken und \xE4lteren Gruppen lassen sich geb\xFCndelt pr\xFCfen.</p></div></div>
 <small>Ordnung \xB7 ${score} von 100 Punkten nach Anteil der offenen Mails au\xDFerhalb von Werbung, Newslettern, sozialen Netzwerken, Versand, alten Mails und Spam-Verdacht.</small>
 <p>${btn("profile", "Demoprofil wechseln " + icon("swap"), "flat")}</p></section></div>`;
  }
  function senders() {
    view.innerHTML = `<div class="line spread">${btn("home", "\u2190 \xDCbersicht", "flat")}${accountFilter()}</div>
 <div class="section"><h2>${category[cat]?.label || "Alle Absender"}</h2>${btn("quick", icon("bolt") + "Schnell-Sortierer", "primary")}</div>
 <div class="filter"><input type="search" id="search" placeholder="Name, Adresse oder Betreff" aria-label="Suche" value="${esc(query)}">
 ${select("category", [["", "Alle Gruppen"], ...categories.map((c) => [c.id, c.label])], cat, "Gruppe")}
 ${select("sort", [["count", "Meiste Mails"], ["name", "Name A\u2013Z"], ["date", "Neueste zuerst"], ["size", "Gr\xF6\xDFe"]], sort, "Sortierung")}</div><div id="results"></div>`;
    results();
  }
  function results() {
    const q = query.toLowerCase().trim();
    list = groups(visible().filter((m) => (!cat || cat === m.cat) && [m.fromName, m.fromAddr, m.subject].some((v) => v.toLowerCase().includes(q))));
    if (sort === "name") list.sort((a, b) => a.name.localeCompare(b.name, "de"));
    if (sort === "date") list.sort((a, b) => b.latest - a.latest);
    if (sort === "size") list.sort((a, b) => b.size - a.size);
    const mails = list.flatMap((g) => g.items);
    view.querySelector("[data-do=quick]").disabled = !mails.some((m) => !protection(m));
    $3("results").innerHTML = '<p class="sub">' + list.length + " Absendergruppen \xB7 " + fmt2(mails.length) + " Mails " + size(mails.reduce((a, m) => a + (m.size || 0), 0)) + "</p>" + (list.length ? '<div class="actions">' + btn("bulk:arch", icon("arch") + "Alle ablegen") + btn("bulk:del", icon("del") + "Alle in den Papierkorb", "red") + (mails.some((m) => eligible(m, "uns")) ? btn("bulk:uns", "Abos pr\xFCfen") : "") + "</div>" : "<p>Keine passenden offenen Mails.</p>") + list.map(row).join("");
  }
  function historyView() {
    view.innerHTML = '<div class="section"><h2>Verlauf</h2>' + btn("home", "Zur \xDCbersicht", "flat") + '</div><p class="sub">Alle Postf\xE4cher dieses Profils \xB7 ' + (mode === "Demo" ? "Demo" : "lokale Vorschl\xE4ge") + "</p>" + (state.history.map(({ kind, items, time }, i) => '<div class="rowcard"><div class="grow"><b>' + (kind === "uns" && mode !== "Demo" ? "Abmeldung" : labels2[kind]) + " \xB7 " + fmt2(items.length) + " Mails</b><small>" + esc(items[0].fromName) + (groups(items).length > 1 ? " und weitere" : "") + " \xB7 " + new Date(time).toLocaleTimeString("de-DE") + "</small></div>" + btn("undo:" + i, icon("undo") + "R\xFCckg\xE4ngig") + "</div>").join("") || '<div class="panel">Noch keine Entscheidungen. Starte den Schnell-Sortierer oder \xF6ffne eine Mailgruppe.</div>');
  }
  function actions(prefix, items) {
    return '<div class="actions">' + Object.entries(labels2).filter(([id]) => items.some((m) => eligible(m, id))).map(([id, t]) => btn(prefix + ":" + id, icon(id) + (id === "uns" && mode !== "Demo" ? "Abo vormerken" : t), id === "del" ? "red" : "")).join("") + "</div>";
  }
  function inspect(items, selected = null) {
    detail = items;
    selection = selected || new Set(items.map((m) => m.id));
    const first = items[0], read = items.filter((m) => m.read).length;
    open(first.fromName, `<small>${esc(first.fromAddr)} \xB7 ${esc(first.account)} \xB7 ${category[first.cat].label}</small>
 <p>${items.length} Mails \xB7 ${size(items.reduce((a, m) => a + (m.size || 0), 0))}${mode === "Demo" ? " \xB7 " + Math.round(100 * read / items.length) + " % gelesen" : ""}</p>
 ${items.some(protection) ? '<p class="notice">Gesch\xFCtzte Mails lassen sich nur behalten oder ablegen.</p>' : ""}
 <div class="line spread">${btn("toggle", "Auswahl umkehren", "flat")}<b id="num">${selection.size} ausgew\xE4hlt</b></div>
 <div class="mailbox">${items.map((m, i) => '<div class="mail"><input aria-label="Mail ' + (i + 1) + ' ausw\xE4hlen" type="checkbox" data-id="' + m.id + '" ' + (selection.has(m.id) ? "checked" : "") + ">" + btn("preview:" + i, '<span class="grow">' + esc(m.subject) + "<small>" + (protection(m) ? "Gesch\xFCtzt \xB7 " : "") + date(m) + (m.size ? " \xB7 " + size(m.size) : "") + "</small></span>" + icon("eye"), "grow") + "</div>").join("")}</div>
 ${actions("selected", items)}`);
    updateSelection();
  }
  function updateSelection() {
    $3("num").textContent = selection.size + " ausgew\xE4hlt";
    modal.querySelectorAll(".actions button").forEach((b) => b.disabled = !detail.some((m) => selection.has(m.id) && eligible(m, b.dataset.do.split(":")[1])));
  }
  function preview(m) {
    open("Mailvorschau", "<p>" + esc(m.fromName) + " \xB7 " + date(m) + "</p><b>" + esc(m.subject) + '</b><p class="notice">' + (mode === "Demo" ? "Hallo " + esc(profile) + ",<br><br>" + esc(m.subject) + ". " + ({
      news: "In dieser Ausgabe findest du drei Ideen f\xFCr dein Wochenende und unsere Lesetipps.",
      promo: "Diese Woche gibt es ausgew\xE4hlte Artikel zum Sonderpreis.",
      ship: "Dein Paket wurde an den Zustelldienst \xFCbergeben.",
      bills: "Anbei erh\xE4ltst du die Abrechnung f\xFCr den letzten Monat.",
      personal: "Hast du am Samstag Zeit f\xFCr einen gemeinsamen Spaziergang?",
      spam: "Dies ist eine simulierte verd\xE4chtige Nachricht. \xD6ffne keine unbekannten Links."
    }[m.cat] || "Dies ist eine Beispielnachricht aus deinem Demo-Postfach.") + "<br><br>Viele Gr\xFC\xDFe<br>" + esc(m.fromName) : "Porto hat nur Kopfzeilen gelesen. Zum Lesen des Inhalts \xF6ffne die Mail direkt beim Anbieter.") + "</p>" + btn("backDetail", "Zur\xFCck zur Auswahl"));
  }
  function confirmAction(kind, items, from) {
    if (!items.length) return;
    const before = items.length;
    items = items.filter((m) => eligible(m, kind));
    const excluded = before - items.length;
    if (!items.length) {
      open("Auswahl gesch\xFCtzt", "<p>Porto hat alle gew\xE4hlten Mails von dieser Aktion ausgenommen.</p>" + btn("close", "Verstanden"));
      return;
    }
    pending = { items, kind, from };
    const bundle = groups(items);
    open(kind === "uns" && mode !== "Demo" ? "Abmeldung vormerken?" : labels2[kind] + "?", `${excluded ? '<p class="notice">' + fmt2(excluded) + " gesch\xFCtzte oder ungeeignete Mails bleiben unber\xFChrt.</p>" : ""}<p><b>${fmt2(items.length)} Mails</b> aus ${bundle.length} Absendergruppen</p>
 <div class="mailbox">${bundle.map((g) => '<div class="row"><span class="grow">' + esc(g.name) + "<small>" + esc(g.account) + " \xB7 " + category[g.cat].label + (g.size ? " \xB7 " + size(g.size) : "") + "</small></span>" + g.items.length + "</div>").join("")}</div>
 ${items.some(protection) ? '<p class="red">Die Auswahl enth\xE4lt gesch\xFCtzte Mails. Bitte einzeln pr\xFCfen.</p>' : ""}
 <p class="notice">${mode !== "Demo" ? "Nur als Vorschlag in dieser Ansicht. Dein echtes Postfach bleibt unver\xE4ndert." : { del: "In den Demo-Papierkorb verschieben. Nichts wird endg\xFCltig gel\xF6scht.", arch: "In der Demo unter \u201EAufger\xE4umt\u201C nach Mailgruppe ablegen.", keep: "Diese Mails bleiben im Posteingang und verschwinden aus den offenen Aufgaben.", uns: "Abmeldung und Papierkorb werden simuliert. Es wird keine Anfrage versendet." }[kind]}</p>
 <div class="actions">${btn("cancel", "Abbrechen")}${btn("apply", mode === "Demo" ? "Best\xE4tigen" : "Vorschlag merken", "primary")}</div>`);
  }
  function quick() {
    const g = queue[position];
    if (!g) {
      view.innerHTML = '<div class="panel center"><h2>Runde abgeschlossen</h2><p>\xDCbersprungene Gruppen bleiben offen.</p>' + btn("home", "Zur \xDCbersicht", "primary") + "</div>";
      return;
    }
    const items = g.items, c = category[g.cat];
    const remaining = queue.slice(position).reduce((n, g2) => n + g2.items.length, 0);
    view.innerHTML = `${btn("home", "\u2190 \xDCbersicht", "flat")}<div class="panel center">
 <small>Schnell-Sortierer \xB7 ${position + 1} von ${queue.length} \xB7 noch ${fmt2(remaining)} Mails</small><span class="track"><i style="--c:var(--green);width:${100 * position / queue.length}%"></i></span>
 ${chip(c)}<h2>${esc(g.name)}</h2><p>${items.length} Mails \xB7 ${esc(g.account)} \xB7 ${c.label}</p>
 <p class="notice">Vorschlag \xB7 ${suggest(g).text}</p>
 ${items.slice(0, 3).map((m, i) => btn("sample:" + i, '<span class="grow">' + esc(m.subject) + "</span><small>" + date(m) + "</small>", "row")).join("")}
 ${btn("details", "Alle Mails ansehen", "flat")}${actions("quickAct", items)}
 <p>${queue.slice(0, position).some((g2) => g2.items.length) ? btn("previous", "\u2190 Zur\xFCck", "flat") + " \xB7 " : ""}${btn("skip", "\xDCberspringen \u2192", "flat")}</p><small class="keys">\u2190 Papierkorb \xB7 \u2191 Ablegen \xB7 \u2192 Behalten \xB7 Leertaste \xFCberspringt</small><small class="touch">Nach links wischen f\xFCr Papierkorb, nach rechts f\xFCr Behalten. Du best\xE4tigst jede Aktion.</small></div>`;
  }
  function navigate(target, retain = false) {
    modal.close();
    $3("toast").hidden = true;
    if (!retain) cat = query = "";
    page = target;
    render();
    window.scrollTo(0, 0);
  }
  function toast(text) {
    clearTimeout(timer);
    $3("toast").innerHTML = esc(text) + btn("undo:0", "R\xFCckg\xE4ngig");
    $3("toast").hidden = false;
    timer = setTimeout(() => $3("toast").hidden = true, 5500);
  }
  function menu() {
    open("Profil und Postf\xE4cher", "<p>" + (mode === "Demo" ? "Beispielprofile in diesem Tab. Jeder Wechsel bewahrt die bisherigen Demo-Entscheidungen." : "Beim Wechsel endet die aktuelle Sitzung.") + "</p>" + (mode === "Demo" ? ["Alex", "Lea", ...Array.from(profiles.keys()).filter((n) => !["Alex", "Lea"].includes(n))].map((n) => btn("profilePick", '<span class="avatar">' + esc(n[0]) + "</span>" + esc(n) + (n === profile ? icon("keep") : ""), "row", 'data-name="' + esc(n) + '"')).join("") + '<form id="new"><input required maxlength="24" placeholder="Name f\xFCr Demo-Profil" aria-label="Profilname"><button>Anlegen</button></form>' + btn("restart", "Demo zur\xFCcksetzen") : "") + '<div class="actions">' + btn("close", "Zurück", "primary") + "</div>");
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-do]");
    if (!button) return;
    if (button.dataset.do === "close") {
      modal.close();
      return;
    }
    if (!state) return;
    const [a, v] = button.dataset.do.split(":");
    if (a === "plan") {
      planTab = v;
      navigate("plan");
    }
    if (a === "round") {
      queue = list.slice(0, 5).map((g) => ({ ...g }));
      position = 0;
      navigate("quick");
    }
    if (a === "profile") menu();
    if (a === "profilePick") demo(button.dataset.name);
    if (a === "restart") open("Demo zur\xFCcksetzen?", "<p>Alle Entscheidungen f\xFCr dieses Beispielprofil verwerfen?</p>" + btn("close", "Abbrechen") + " " + btn("restartYes", "Zur\xFCcksetzen", "primary"));
    if (a === "restartYes") {
      profiles.delete(profile);
      demo(profile);
    }
    if (Object.hasOwn(tabs, a)) navigate(a);
    if (a === "cat") {
      cat = v;
      query = "";
      navigate("senders", true);
    }
    if (a === "group") inspect(list[v].items);
    if (a === "toggle") inspect(detail, new Set(detail.filter((m) => !selection.has(m.id)).map((m) => m.id)));
    if (a === "preview") preview(detail[v]);
    if (a === "backDetail") inspect(detail, selection);
    if (a === "selected") confirmAction(v, detail.filter((m) => selection.has(m.id)), a);
    if (a === "bulk") confirmAction(v, list.flatMap((g) => g.items).filter((m) => v !== "uns" || m.unsub), a);
    if (a === "cancel") {
      if (pending.from === "selected") inspect(detail, selection);
      else modal.close();
    }
    if (a === "apply" && pending) {
      const { items, kind } = pending;
      record(state, items, kind);
      pending = null;
      modal.close();
      if (page === "quick") {
        queue[position].items = queue[position].items.filter((m) => !m.action);
        if (!queue[position].items.length) position++;
      }
      render();
      if (page === "quick") window.scrollTo(0, 0);
      toast(fmt2(items.length) + " Mails \xB7 " + (kind === "uns" && mode !== "Demo" ? "Abmeldung" : labels2[kind]) + (mode === "Demo" ? "" : " vorgemerkt"));
    }
    if (a === "undo") {
      undo(state, Number(v));
      $3("toast").hidden = true;
      if (page === "quick") navigate("home");
      else render();
    }
    if (a === "quick") {
      queue = prioritize(groups(list.flatMap((g) => g.items).filter((m) => !protection(m))));
      position = 0;
      navigate("quick");
    }
    if (a === "quickAct") confirmAction(v, queue[position].items, a);
    if (a === "details") inspect(queue[position].items);
    if (a === "sample") {
      detail = queue[position].items;
      selection = new Set(detail.map((m) => m.id));
      preview(detail[v]);
    }
    if (a === "skip") {
      position++;
      render();
      window.scrollTo(0, 0);
    }
    if (a === "previous") {
      do {
        position--;
      } while (position >= 0 && !queue[position].items.length);
      if (position < 0) position = queue.findIndex((g) => g.items.length);
      render();
    }
  });
  document.addEventListener("submit", (e) => {
    if (e.target.id !== "new") return;
    e.preventDefault();
    const name = e.target.querySelector("input").value.trim();
    if (name) demo(name);
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "search") {
      query = e.target.value;
      results();
    }
  });
  document.addEventListener("change", (e) => {
    const { id, value, dataset, checked } = e.target;
    if (dataset.id) {
      selection[checked ? "add" : "delete"](Number(dataset.id));
      updateSelection();
      return;
    }
    if (id === "account") filter = value;
    else if (id === "category") cat = value;
    else if (id === "sort") sort = value;
    else if (id === "order") order = value;
    else return;
    render();
  });
  document.addEventListener("keydown", (e) => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || modal.open || page !== "quick" || !queue[position]) return;
    const kind = { ArrowLeft: "del", ArrowUp: "arch", ArrowRight: "keep" }[e.key];
    if (kind) {
      e.preventDefault();
      confirmAction(kind, queue[position].items, "quickAct");
    }
    if (e.key === " " && e.target === document.body) {
      e.preventDefault();
      position++;
      render();
    }
  });
  demo("Alex");
  var touch;
  view.addEventListener("touchstart", (e) => {
    touch = page === "quick" && e.target.closest(".center") && e.touches.length === 1 ? e.touches[0] : null;
  }, { passive: true });
  view.addEventListener("touchcancel", () => touch = null);
  view.addEventListener("touchend", (e) => {
    const start = touch;
    touch = null;
    if (!start || page !== "quick" || modal.open || !queue[position]) return;
    const dx = e.changedTouches[0].clientX - start.clientX, dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 75 && Math.abs(dx) > 2 * Math.abs(dy)) {
      if (e.cancelable) e.preventDefault();
      confirmAction(dx > 0 ? "keep" : "del", queue[position].items, "quickAct");
    }
  }, { passive: false });
})();
