const $ = (s) => document.querySelector(s),
  all = (s) => [...document.querySelectorAll(s)];
const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (x) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        x
      ],
  );
const ic = (n, size = 19) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${(
    glyphs[n] || glyphs.ReceiptText
  )
    .map(
      ([tag, attrs]) =>
        "<" +
        tag +
        " " +
        Object.entries(attrs)
          .map(([k, v]) => k + '="' + v + '"')
          .join(" ") +
        "/>",
    )
    .join("")}</svg>`;
const money = (n) => "Rp" + Math.abs(n).toLocaleString("id-ID"),
  signed = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + money(n);
const date = (d, year = true) =>
  new Date(d + "T12:00:00").toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  });
const today = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
function range(g) {
  if (g.couple) return "Pasangan · Sejak " + date(g.start);
  return g.start === g.end
    ? date(g.start)
    : (g.start.slice(0, 7) === g.end.slice(0, 7)
        ? +g.start.slice(8)
        : date(g.start)) +
        " – " +
        date(g.end);
}
const btn = (action, text, icon = "", cls = "", title = "") =>
  `<button type="button" data-act="${action}" class="${cls}" ${title ? 'title="' + esc(title) + '" aria-label="' + esc(title) + '"' : ""}>${icon ? ic(icon) : ""}${text}</button>`;
const imgBtn = (a, icon, title) => btn(a, "", icon, "plain square", title);
const nav = (a, label, icon, on) =>
  btn(a, label, icon, "nav " + (on ? "selected" : ""));
const stateName = { active: "Aktif", settlement: "Pelunasan", done: "Selesai" };
const stage = (g) =>
  `<span class="status ${g.stage}">${stateName[g.stage]}</span>`;
const avatar = (i, name = group.people[i]) =>
  `<span class="avatar c${Math.abs(i) % 5}">${esc(name?.trim().slice(0, 1).toUpperCase() || "?")}</span>`;
const modes = {
  equal: "Bagi rata",
  custom: "Nominal",
  items: "Scan struk",
};
const key = "lunas-se-preview-3";
let data,
  localOK = true;
try {
  data = JSON.parse(localStorage.getItem(key));
} catch {
  localOK = false;
}
const placeholder = { ...seed()[0], id: "none", expenses: [] };
let groups = data?.groups || seed(),
  group = groups.find((g) => g.id === data?.last) || groups[0] || placeholder,
  page = location.hash === "#home" || !groups.length ? "home" : "group",
  tab = "overview",
  actor = 0,
  viewer = "",
  query = "",
  filter = "all",
  timer,
  edit = null;
if (data?.groups && !data.v && !groups.some((g) => g.id === "duo")) {
  groups.push(seed()[1]);
  save();
}
const me = () => (actor === -1 ? "Pengunjung" : group.people[actor]),
  role = () => (actor === 0 ? "Organizer" : actor < 0 ? "Viewer" : "Member");
const isOwner = () => actor === 0;
const editable = (e) =>
  (group.stage === "active" || (group.couple && !e.name)) &&
  actor >= 0 &&
  (isOwner() || e.author === actor);
function save() {
  try {
    localStorage.setItem(key, JSON.stringify({ groups, last: group.id, v: 2 }));
    localOK = true;
  } catch {
    localOK = false;
  }
}
function notify(t) {
  $("#toast").textContent = t;
  $("#toast").classList.add("show");
  clearTimeout(timer);
  timer = setTimeout(() => $("#toast").classList.remove("show"), 3500);
}
function done(t) {
  $("#sheet").close();
  save();
  render();
  if (
    page === "home" &&
    !sessionStorage.getItem("installSeen") &&
    !matchMedia("(display-mode: standalone)").matches
  ) {
    sessionStorage.setItem("installSeen", "1");
    installHelp();
  }
  if (t)
    notify(
      localOK ? t : "Penyimpanan penuh. Perubahan hanya tersedia di sesi ini.",
    );
}
function modal(title, html, wide = false, submit = "") {
  const d = $("#sheet");
  d.className = wide ? "wide" : "";
  d.innerHTML = `<form id="form"><header><h2>${title}</h2>${imgBtn("close", "X", "Tutup")}</header><section class="inner">${html}<p id="error" role="alert"></p></section>${submit ? `<footer>${btn("close", "Batal")}<button class="primary" type="submit">${submit}</button></footer>` : ""}</form>`;
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  $(".inner").scrollTop = 0;
}
function error(t) {
  if ($("#error") && ($("#sheet").open || $("#billPage"))) {
    $("#error").textContent = t;
    $("#error").scrollIntoView({ block: "nearest" });
  } else notify(t);
}
function ask(title, text, label, callback, danger = false) {
  modal(title, `<p>${text}</p>`, false, label);
  if (danger) $("dialog .primary").classList.add("danger");
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    try {
      callback();
    } catch (err) {
      error(err.message);
    }
  };
}
function empty(t) {
  return `<div class="empty">${t}</div>`;
}
const tone = {
  Fuel: "teal",
  Utensils: "orange",
  BedDouble: "lavender",
  CarFront: "blue",
  Ticket: "gold",
  ShoppingBag: "pink",
  Coffee: "gold",
  Plane: "blue",
  ReceiptText: "teal",
};
function txRow(e) {
  const i = group.expenses.indexOf(e);
  return `<button class="tx row" data-act="detail:${i}"><span class="tile ${tone[e.icon]}">${ic(e.icon, 20)}</span><span class="grow"><strong>${esc(e.name)}</strong><small>${esc(group.people[e.by])} <span>·</span> ${date(e.date, group.end.slice(0, 4) !== e.date.slice(0, 4))}</small></span><b>${money(e.amount)}</b>${ic("ChevronRight", 16)}</button>`;
}
const recent = () =>
  group.expenses.slice().sort((a, b) => b.date.localeCompare(a.date));
function balanceRow(r) {
  return `<div class="row">${avatar(r.i)}<span class="grow">${esc(r.name)}${r.i === actor ? "<em> (kamu)</em>" : ""}</span><b class="${r.net > 0 ? "pos" : r.net < 0 ? "neg" : ""}">${signed(r.net)}</b></div>`;
}
function groupAction() {
  if (actor === -1)
    return btn("request", "Minta akses", "UserRoundPlus", "primary");
  if (group.couple)
    return btn("expense", "Tambah pengeluaran", "Plus", "primary");
  if (group.stage !== "active" && tab === "pay") return "";
  if (group.stage !== "active")
    return btn("tab:pay", "Lihat pelunasan", "HandCoins", "primary");
  return btn("expense", "Tambah pengeluaran", "Plus", "primary");
}
function groupView() {
  const g = group,
    active = g.stage === "active";
  const tabs = {
    overview: "Ringkasan",
    tx: "Transaksi",
    members: "Anggota",
    ...(g.couple || !active || g.payments.length ? { pay: "Pelunasan" } : {}),
  };
  if (!tabs[tab]) tab = "overview";
  return `<div class="head"><div><div class="line title"><h1>${esc(g.name)}</h1>${stage(g)}</div><div class="meta">${ic("CalendarDays", 16)}${range(g)} <i></i> ${ic("Users", 17)}${g.people.length} anggota</div></div><div class="actions">${isOwner() ? btn("share", "Bagikan", "Share2") : ""}${groupAction()}${isOwner() ? imgBtn("options", "Ellipsis", "Opsi grup") : ""}</div></div>
 ${g.desc ? `<p class="description">${esc(g.desc)}</p>` : ""}
 <nav class="tabs">${Object.entries(tabs)
   .map(([k, t]) =>
     btn(
       "tab:" + k,
       t +
         (k === "members" && g.requests.length && isOwner()
           ? " <sup>" + g.requests.length + "</sup>"
           : ""),
       "",
       tab === k ? "on" : "",
     ),
   )
   .join("")}</nav>
 ${tab === "overview" ? overview() : tab === "tx" ? transactions() : tab === "members" ? members() : payments()}`;
}
function overview() {
  let g = group,
    { total, rows } = ledger(g),
    r = rows[actor];
  let metrics = r
    ? [
        ["Kamu bayar", r.paid],
        ["Tanggunganmu", r.owed],
        [
          r.net > 0
            ? "Kamu terima"
            : r.net < 0
              ? "Perlu dibayar"
              : "Saldo bersih",
          r.net,
        ],
      ]
    : [
        ["Transaksi", g.expenses.length],
        ["Anggota", g.people.length],
      ];
  return `<section class="hero ${g.id === "bali" ? "bali" : ""}">
 <div class="heroLabel">Total pengeluaran</div><div class="total">${money(total)}</div>
 <div class="metrics">${metrics.map(([a, b], i) => `<div><span>${a}</span><strong class="${i === 2 ? (b < 0 ? "neg" : "pos") : ""}">${r ? money(b) : b}</strong></div>`).join("")}</div></section>
 <div class="columns"><section class="box"><div class="line between"><h2>Transaksi terbaru</h2>${btn("tab:tx", "Lihat semua", "", "link")}</div>
 ${recent().slice(0, 5).map(txRow).join("") || empty("Belum ada pengeluaran.")}</section>
 <section class="box balances"><div class="line between"><h2>Saldo anggota</h2>${btn("summary", "Rincian", "", "link")}</div>
 ${rows.map(balanceRow).join("")}
 ${isOwner() && g.stage === "active" && g.expenses.length ? btn("settle", "Mulai pelunasan", "HandCoins", "soft full") : g.stage !== "active" ? btn("tab:pay", "Detail pelunasan", "HandCoins", "soft full") : ""}</section></div>`;
}
function transactions() {
  return `<section class="box"><div class="line between tools"><label class="search">${ic("Search", 17)}<input id="query" placeholder="Cari transaksi" value="${esc(query)}"></label><select id="filter" aria-label="Filter pembayar"><option value="all">Semua pembayar</option>${options(group.people, filter)}</select></div><div id="rows">${txList()}</div></section>`;
}
function txList() {
  return (
    recent()
      .filter(
        (e) =>
          (filter === "all" || e.by == filter) &&
          e.name.toLowerCase().includes(query.toLowerCase()),
      )
      .map(txRow)
      .join("") || empty("Tidak ada transaksi yang sesuai.")
  );
}
function options(names, v) {
  return names
    .map(
      (n, i) =>
        `<option value="${i}" ${i == v ? "selected" : ""}>${esc(n)}</option>`,
    )
    .join("");
}
function members() {
  const g = group;
  return `${isOwner() && g.requests.length ? `<section class="box section"><h2>Permintaan akses</h2>${g.requests.map((i) => `<div class="row">${avatar(i)}<strong class="grow">${esc(g.people[i])}</strong>${btn("deny:" + i, "Tolak")}${btn("approve:" + i, "Setujui", "", "primary")}</div>`).join("")}</section>` : ""}
 <section class="box"><div class="line between"><h2>Anggota (${g.people.length})</h2>${isOwner() && !g.couple && g.stage === "active" ? btn("addPerson", "Tambah anggota", "UserRoundPlus", "link") : ""}</div>
 ${g.people.map((n, i) => `<div class="row">${avatar(i)}<div class="grow"><strong>${esc(n)}${actor === i ? " (kamu)" : ""}</strong><small>${!i ? "Organizer" : g.members.includes(i) ? "Member" : g.requests.includes(i) ? "Menunggu persetujuan" : "Peserta"}</small></div>${isOwner() && g.stage === "active" ? imgBtn("person:" + i, "Ellipsis", "Kelola " + n) : ""}</div>`).join("")}</section>`;
}
function payments() {
  const g = group;
  return `<section class="box section"><div class="line between"><h2>${g.stage === "done" ? "Semua pembayaran lunas" : g.stage === "active" ? "Pencatatan aktif" : "Sisa pelunasan"}</h2>${isOwner() ? (g.stage === "active" ? (g.expenses.length ? btn("settle", "Mulai pelunasan", "", "link") : "") : btn("reopen", "Buka kembali", "RotateCcw", "link")) : ""}</div>
 ${g.due.map((p, i) => transfer(p, i)).join("") || empty(g.stage === "active" ? "Total akan dihitung ulang saat pelunasan dimulai." : "Seluruh saldo anggota sudah seimbang.")}</section>
 ${
   g.payments.length
     ? `<section class="box"><h2>Riwayat pembayaran</h2>${g.payments
         .slice()
         .reverse()
         .map((p) => transfer(p))
         .join("")}</section>`
     : ""
 }`;
}
function transfer(p, i) {
  const paid = p.state === "paid",
    pending = p.state === "pending";
  return `<div class="row payment"><div class="grow"><strong>${esc(group.people[p.from])} → ${esc(group.people[p.to])}</strong><small>${paid ? "Lunas · " + p.method + " · " + date(p.date) : pending ? "Menunggu konfirmasi" : "Belum dibayar"}</small></div><b>${money(p.amount)}</b>${paid ? "" : isOwner() || actor === p.to ? btn("verify:" + i, pending ? "Tinjau" : "Konfirmasi", "", "soft") : actor === p.from && !pending ? btn("report:" + i, "Sudah bayar", "", "soft") : ""}</div>`;
}
function groupsList(list) {
  return (
    list
      .map(
        (g) =>
          `<button class="row" data-act="group:${g.id}"><span class="tile teal">${ic(g.id === "bali" ? "TreePalm" : "UsersRound")}</span><span class="grow"><strong>${esc(g.name)}</strong><small>${range(g)} · ${g.people.length} anggota</small></span>${stage(g)}${ic("ChevronRight", 16)}</button>`,
      )
      .join("") || empty("Belum ada grup di sini.")
  );
}
const titles = {
  group: "Detail grup",
  groups: "Shared Expenses",
  home: "Beranda",
  history: "Riwayat",
  activity: "Aktivitas",
  profile: "Profil",
};
function other() {
  let html = `<div class="head"><h1>${titles[page]}</h1>${["home", "groups"].includes(page) ? btn("create", "Buat grup", "Plus", "primary") : ""}</div>`;
  if (page === "profile")
    return (
      html +
      `<section class="box"><div class="row">${avatar(actor, me())}<div><strong>${esc(me())}</strong><small>${role()} · ${esc(group.name)}</small></div></div>${btn("switch", "Ganti peran demo", "UsersRound", "link")}<p>Preview ini menyimpan perubahan di browser ini. Gunakan data contoh.</p>${btn("reset", "Pulihkan contoh Bali Trip", "RotateCcw")}</section>`
    );
  if (page === "home")
    html += `<div class="installbar"><b>LUNAS di HP kamu</b>${btn("install", "Pasang aplikasi", "", "soft")}</div><section class="home">${[
      ["manual", "Pencil", "Input Manual", "Bagi satu tagihan per item."],
      ["scan", "ScanLine", "Scan Struk", "Periksa item dan biaya."],
      [
        "goto:groups",
        "UsersRound",
        "Shared Expenses",
        "Catat pengeluaran grup.",
      ],
    ]
      .map(
        ([a, n, t, s]) =>
          `<button data-act="${a}"><span class="tile teal">${ic(n, 23)}</span><h2>${t}</h2><small>${s}</small></button>`,
      )
      .join("")}</section>`;
  if (page === "activity") {
    const list = groups.filter((g) => g.requests.length || g.due.length);
    return (
      html +
      `<section class="box"><h2>Perlu ditinjau</h2>${list.map((g) => btn("activity:" + g.id, `<span class="grow">${esc(g.name)}<small>${g.requests.length} permintaan akses · ${g.due.length} pembayaran tersisa</small></span>`, "Bell", "row")).join("") || empty("Belum ada pembayaran atau permintaan akses yang perlu ditinjau.")}</section>`
    );
  }
  return (
    html +
    `<section class="box"><h2>${page === "history" ? "Riwayat grup" : page === "home" ? "Grup aktif" : "Semua grup"}</h2>${groupsList(groups.filter((g) => page !== "home" || g.stage !== "done"))}</section>`
  );
}
function render() {
  let inGroup = page === "group",
    count = groups.reduce(
      (s, g) =>
        s +
        g.requests.length +
        g.due.filter((x) => x.state === "pending").length,
      0,
    );
  $("#app").innerHTML =
    `<aside><button class="brand" data-act="goto:home"><span>L</span>LUNAS</button>
 <nav class="mainnav">${nav("goto:home", "Beranda", "House", page === "home")}${nav("goto:groups", "Shared Expenses", "UsersRound", inGroup || page === "groups")}${nav("goto:history", "Riwayat", "History", page === "history")}${nav("goto:activity", "Aktivitas", "Activity", page === "activity")}</nav>
 <div class="subnav"><div class="line between">Grup saya ${imgBtn("create", "Plus", "Buat grup")}</div>
 ${groups.map((g) => `<button class="groupNav ${inGroup && g === group ? "current" : ""}" data-act="group:${g.id}"><span class="tile ${g.id === "bali" ? "cover" : "teal"}">${g.id === "bali" ? "" : ic("Users", 16)}</span><span>${esc(g.name)}</span></button>`).join("")}</div>
 <div class="base">${nav("help", "Bantuan", "CircleHelp", false)}${nav("goto:profile", "Profil", "UserRound", page === "profile")}</div></aside>
 <div class="shell"><header class="top"><div class="crumb">${inGroup ? btn("goto:groups", "Shared Expenses", "", "plain") + ic("ChevronRight", 15) : ""}<strong>${titles[page]}</strong></div><button class="brand mobile" data-act="goto:home"><span>L</span>LUNAS</button>
 <div class="right">${btn("goto:activity", count ? "<sup>" + count + "</sup>" : "", "Bell", "plain square", "Aktivitas")}<span class="divider"></span>
 <button class="account" data-act="switch" aria-label="Ganti peran demo">${avatar(actor, me())}<span>${esc(isOwner() && me() === "David" ? "David William" : me())}</span>${ic("ChevronDown", 16)}</button></div></header>
 <main>${inGroup ? groupView() : other()}</main></div>
 <nav class="bottom">${nav("goto:home", "Beranda", "House", page === "home")}${nav("goto:groups", "Grup", "UsersRound", inGroup || page === "groups")}${nav("goto:history", "Riwayat", "History", page === "history")}${nav("goto:activity", "Aktivitas", "Activity", page === "activity")}${nav("goto:profile", "Profil", "UserRound", page === "profile")}</nav>`;
}

const input = (label, id, value = "", type = "text", extra = "") =>
  `<label>${label}<input id="${id}" type="${type}" value="${esc(value)}" ${extra}></label>`;
const value = (id) => $("#" + id).value.trim();
const rupiah = (s) => Number(String(s).replace(/\D/g, ""));
const fmt = (n) => (n ? Number(n).toLocaleString("id-ID") : "");
const str = (a, b) =>
  `<div class="pair"><span>${a}</span><strong>${b}</strong></div>`;
function unique(n, others) {
  if (!n || others.some((x) => x.toLowerCase() === n.toLowerCase()))
    throw Error("Nama harus terisi dan berbeda untuk setiap orang.");
}
function groupForm(existing) {
  const g = existing
    ? group
    : { name: "", people: ["David"], start: today(), end: today() };
  modal(
    existing ? "Ubah informasi grup" : "Buat grup",
    (existing
      ? ""
      : `<label>Jenis grup<select id="kind"><option value="trip">Berperiode</option><option value="couple">Pasangan</option></select></label><small id="kindHint">Pilih tanggal mulai dan selesai.</small>`) +
      input(
        "Nama grup",
        "name",
        g.name,
        "text",
        'required placeholder="Misalnya, Liburan ke Bali" maxlength="60"',
      ) +
      input("Deskripsi (opsional)", "desc", g.desc, "text", 'maxlength="180"') +
      `<div class="duo">${input("Mulai", "start", g.start, "date", "required")}${input("Selesai", "end", g.end, "date", "required")}</div>` +
      (existing
        ? ""
        : input(
            "Nama kamu",
            "owner",
            g.people[0],
            "text",
            'required maxlength="40"',
          ) +
          input(
            "Anggota lain",
            "names",
            "",
            "text",
            'required placeholder="Andi, Budi, Clara"',
          ) +
          "<small>Pisahkan nama dengan koma.</small>"),
    false,
    existing ? "Simpan" : "Buat grup",
  );
  function type() {
    const couple = existing ? !!g.couple : value("kind") === "couple";
    $("#end").disabled = couple;
    $("#end").parentElement.style.display = couple ? "none" : "";
    if (!existing) {
      $("#kindHint").textContent = couple
        ? "Untuk berdua, tanpa tanggal akhir. Setelah lunas, lanjut catat di grup yang sama."
        : "Pilih tanggal mulai dan selesai.";
      $("#names").placeholder = couple ? "Nama pasangan" : "Andi, Budi, Clara";
      $("#names").parentElement.nextElementSibling.textContent = couple
        ? "Masukkan satu nama pasangan."
        : "Pisahkan nama dengan koma.";
    }
  }
  if (!existing) $("#kind").onchange = type;
  type();
  $("#start").onchange = () => {
    if (value("end") < value("start")) $("#end").value = value("start");
  };
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    try {
      const info = {
        name: value("name"),
        start: value("start"),
        couple: $("#end").disabled,
        end: $("#end").disabled ? "" : value("end"),
        desc: value("desc"),
      };
      if (!info.name || (!info.couple && info.start > info.end))
        throw Error("Periksa nama dan urutan tanggal.");
      if (existing) Object.assign(group, info);
      else {
        const names = [
          value("owner"),
          ...value("names")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        ];
        names.forEach((n, i) => unique(n, names.slice(0, i)));
        if (info.couple && names.length !== 2)
          throw Error("Grup pasangan hanya untuk dua orang.");
        if (names.length < 2) throw Error("Tambahkan minimal satu teman.");
        viewer = "";
        group = {
          ...info,
          id: Date.now().toString(),
          people: names,
          members: [0],
          stage: "active",
          requests: [],
          expenses: [],
          payments: [],
          due: [],
        };
        groups.unshift(group);
        actor = 0;
        page = "group";
        tab = "overview";
        filter = "all";
        query = "";
      }
      done(existing ? "Informasi grup diperbarui" : "Grup dibuat");
    } catch (err) {
      error(err.message);
    }
  };
}
function personForm(i) {
  const g = group;
  modal(
    i === undefined ? "Tambah anggota" : "Kelola anggota",
    input(
      "Nama peserta",
      "person",
      g.people[i],
      "text",
      'maxlength="40" required',
    ) +
      (i > 0 && g.members.includes(i)
        ? btn("revoke:" + i, "Cabut akses edit", "", "link neg")
        : ""),
    false,
    "Simpan",
  );
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    try {
      const n = value("person");
      unique(
        n,
        g.people.filter((x, k) => k !== i),
      );
      if (i === undefined) g.people.push(n);
      else g.people[i] = n;
      done("Daftar anggota diperbarui");
    } catch (ex) {
      error(ex.message);
    }
  };
}
function category(t) {
  const categories = {
    BedDouble: /hotel|vila|villa|inap|kamar/i,
    CarFront: /mobil|taksi|grab|gojek|parkir|tol/i,
    Utensils: /makan|dinner|lunch|sarapan|siang|malam|resto/i,
    Fuel: /bensin|bbm/i,
    Coffee: /kopi|minum|cafe/i,
    Ticket: /tiket|wisata/i,
    ShoppingBag: /oleh|belanja/i,
    Plane: /pesawat|flight/i,
  };
  return (
    Object.keys(categories).find((k) => categories[k].test(t)) || "ReceiptText"
  );
}
function expense(index) {
  const g = group,
    e = g.expenses[index];
  if (!editable(e || { author: actor })) return;
  edit = {
    index,
    fees: structuredClone(e?.fees || {}),
    included: !!e?.included,
    receipt: e?.receipt || "",
    mode: modes[e?.method] ? e.method : e ? "custom" : "equal",
    chosen: g.people.map((_, i) => (e ? !!e.parts[i] : true)),
    items: structuredClone(e?.items || []),
  };
  modal(
    e ? "Ubah pengeluaran" : "Tambah pengeluaran",
    `
 ${input("Nama pengeluaran", "ename", e?.name || "", "text", 'placeholder="Misalnya, Makan malam" required maxlength="80"')}
 <label>Nominal<div class="amount"><b>Rp</b><input autocomplete="off" inputmode="numeric" id="amount" placeholder="0" value="${fmt(e?.amount)}" required></div></label>
 <div class="duo">${input("Tanggal", "date", e?.date || (today() < g.start ? g.start : g.end && today() > g.end ? g.end : today()), "date", "required")}<label>Dibayar oleh<select id="payer">${options(g.people, e?.by ?? actor)}</select></label></div>
 <fieldset><legend>Metode pembagian</legend><div class="segments">${Object.entries(
   modes,
 )
   .map(([k, l]) => btn("mode:" + k, l, "", edit.mode === k ? "on" : ""))
   .join("")}</div></fieldset>
 <div id="parts"></div><div id="hint" aria-live="polite"></div>
 <details ${e?.notes || e?.receipt ? "open" : ""}><summary>Catatan dan foto struk</summary>${input("Catatan", "notes", e?.notes, "text", 'maxlength="250"')}<label>Foto struk (maks. 1 MB)<input type="file" id="photo" accept="image/jpeg,image/png,image/webp"></label><div id="photoInfo">${edit.receipt ? btn("removePhoto", "Hapus lampiran", "", "link neg") : ""}</div></details>`,
    true,
    "Simpan pengeluaran",
  );
  if (!g.couple) {
    $("#date").min = g.start;
    $("#date").max = g.end;
  }
  drawParts(e);
  $("#form").oninput = (ev) => {
    let t = ev.target;
    if (edit.mode === "items" && $("#parts").contains(t)) return;
    if (t.id === "amount" || t.dataset.currency !== undefined) {
      const digits = t.value.replace(/\D/g, "");
      t.value = fmt(Number(digits.slice(0, 15)));
    }
    if (t.dataset.pick !== undefined) {
      edit.chosen[+t.dataset.pick] = t.checked;
      const a = $("#w" + t.dataset.pick);
      if (a) a.disabled = !t.checked;
    }
    $("#error").textContent = "";
    previewParts();
  };
  $("#photo").onchange = () => {
    const f = $("#photo").files[0];
    if (!f) return;
    if (
      f.size > 1000000 ||
      !["image/jpeg", "image/png", "image/webp"].includes(f.type)
    ) {
      error("Pilih JPEG, PNG, atau WebP maksimal 1 MB.");
      $("#photo").value = "";
      return;
    }
    const read = new FileReader(),
      current = edit;
    current.wait = true;
    read.onload = () => {
      current.receipt = read.result;
      current.wait = false;
      if (current === edit && $("#photoInfo"))
        $("#photoInfo").innerHTML = btn(
          "removePhoto",
          "Hapus lampiran",
          "",
          "link neg",
        );
    };
    read.onerror = () => {
      current.wait = false;
      error("Gagal membaca foto.");
    };
    read.readAsDataURL(f);
  };
  $("#form").onsubmit = (ev) => {
    ev.preventDefault();
    try {
      if (edit.mode === "items" && edit.items.some((item) => !item.name.trim()))
        throw Error("Isi nama setiap item.");
      if (edit.wait) throw Error("Tunggu foto selesai dimuat.");
      const name = value("ename");
      if (!name) throw Error("Isi nama pengeluaran.");
      const item = {
        ...calculateForm(),
        name,
        date: value("date"),
        by: +value("payer"),
        method: edit.mode,
        notes: value("notes"),
        receipt: edit.receipt,
        author: e?.author ?? actor,
        icon: category(name),
      };
      const entries = g.expenses.slice();
      if (e) entries[index] = item;
      else entries.unshift(item);
      ledger({ ...g, expenses: entries });
      g.expenses = entries;
      query = "";
      filter = "all";
      if (tab !== "tx") tab = "overview";
      done("Pengeluaran tersimpan");
    } catch (err) {
      error(err.message);
    }
  };
}
function drawParts(e) {
  let m = edit.mode,
    people = group.people;
  all(".segments button").forEach((b) =>
    b.classList.toggle("on", b.dataset.act === "mode:" + m),
  );
  $("#parts").oninput = null;
  $("#amount").readOnly = m === "items";
  if (m === "items") {
    rowsUI(edit, people, true, previewParts);
  } else {
    const active = edit.chosen.map(Number),
      total = rupiah(value("amount"));
    let defaultW = active;
    if (active.includes(1) && m === "custom" && total)
      defaultW = split(total, active);
    $("#parts").innerHTML =
      `<div class="line between"><strong>Ditanggung oleh</strong>${btn("choose", active.every(Boolean) ? "Kosongkan" : "Pilih semua", "", "link")}</div>` +
      people
        .map((n, i) => {
          let w = e && m === "custom" ? e.parts[i] || 0 : defaultW[i];
          return `<div class="part"><label><input type="checkbox" data-pick="${i}" ${active[i] ? "checked" : ""}>${esc(n)}</label>${m !== "equal" ? `<input aria-label="${modes[m]} ${esc(n)}" id="w${i}" inputmode="${m === "percent" ? "decimal" : "numeric"}" ${m === "custom" ? "data-currency" : ""} value="${m === "percent" ? w / 100 : m === "custom" ? fmt(w) : w || 1}" ${active[i] ? "" : "disabled"}>` : ""}<span id="p${i}"></span></div>`;
        })
        .join("");
  }
  previewParts();
}
function calculateForm() {
  const m = edit.mode;
  if (m === "items") return receiptTotal(edit, group.people.length);
  let amount = rupiah(value("amount"));
  if (!amount) throw Error("Masukkan nominal pengeluaran.");
  const weights = edit.chosen.map((v, i) => {
    if (!v) return 0;
    if (m === "equal") return 1;
    return rupiah(value("w" + i));
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!edit.chosen.some(Boolean)) throw Error("Pilih minimal satu peserta.");
  if (m === "custom" && sum !== amount)
    throw Error((sum > amount ? "Kelebihan " : "Sisa ") + money(sum - amount));
  return { amount, weights, parts: split(amount, weights) };
}
function previewParts() {
  all(".part span").forEach((s) => (s.textContent = "—"));
  if (edit.mode === "items") $("#amount").value = "";
  try {
    const { parts, amount } = calculateForm();
    if (edit.mode === "items") $("#amount").value = fmt(amount);
    if (edit.mode !== "items")
      parts.forEach((a, i) => ($("#p" + i).textContent = money(a)));
    $("#hint").textContent =
      edit.mode === "items"
        ? parts.map((x, i) => group.people[i] + " " + money(x)).join(" · ")
        : "Total pembagian " + money(amount);
  } catch (err) {
    $("#hint").textContent = err.message;
  }
}
function detail(i) {
  let e = group.expenses[i];
  modal(
    "Detail transaksi",
    `<h2>${esc(e.name)}</h2><div class="sum">${money(e.amount)}</div>
 ${str("Dibayar oleh", esc(group.people[e.by]))}${str("Tanggal", date(e.date))}${str("Pembagian", modes[e.method] || "Nominal")}
 ${e.items?.map((t) => str(esc(t.name) + " · " + (t.qty || 1) + " × " + money(t.amount), money((t.qty || 1) * t.amount))).join("") || ""}
 ${e.charges ? feeSummary(e) : ""}<hr>${e.parts.map((n, j) => (n ? str(esc(group.people[j]), money(n)) : "")).join("")}
 ${e.notes ? `<p>${esc(e.notes)}</p>` : ""}${e.receipt && actor >= 0 ? `<img class="photo" alt="Foto struk" src="${esc(e.receipt)}">` : ""}
 ${editable(e) ? `<div class="line end">${btn("delete:" + i, "Hapus", "Trash2", "neg")}${btn("edit:" + i, "Ubah", "Pencil", "primary")}</div>` : ""}`,
  );
}
function summary() {
  const { rows, total } = ledger(group);
  modal(
    "Rincian saldo",
    `${str("Total pengeluaran", money(total))}<p>Saldo memperhitungkan pengeluaran yang dibayar, tanggungan, serta transfer yang sudah dikonfirmasi.</p>${rows.map((r) => `<div class="sumrow">${balanceRow(r)}${str("Dibayar", money(r.paid))}${str("Tanggungan", money(r.owed))}${r.settled ? str("Transfer keluar − masuk", signed(r.settled)) : ""}</div>`).join("")}`,
  );
}

function share() {
  const g = group,
    { total, rows } = ledger(g);
  const text = [
    g.name,
    range(g),
    "Total pengeluaran " + money(total),
    "",
    ...rows.map((r) => r.name + "  " + signed(r.net)),
    ...g.due.map(
      (p) =>
        g.people[p.from] +
        " → " +
        g.people[p.to] +
        ": " +
        money(p.amount) +
        (p.state === "pending" ? " (menunggu)" : ""),
    ),
  ].join("\n");
  modal(
    "Bagikan grup",
    `<p>Salin ringkasan untuk dibagikan ke teman.</p><textarea id="copyText" readonly style="border:1px solid var(--edge);padding:14px;resize:vertical;border-radius:10px;line-height:1.6;font-size:.9rem" rows="8">${esc(text)}</textarea>${btn("copy", "Salin ringkasan", "Copy", "primary")}<hr><p>Undangan online belum terhubung di preview ini. Coba alur permintaan akses sebagai pengunjung di browser ini.</p>${btn("as:-1", "Buka sebagai Viewer", "Eye")}`,
  );
}
function switcher() {
  const g = group;
  modal(
    "Coba peran lain",
    `<p>Simulasi lokal untuk grup ${esc(g.name)}. Pilih siapa yang sedang menggunakan LUNAS.</p>${[...g.members, -1].map((i) => `<button type="button" class="row" data-act="as:${i}">${avatar(i, i < 0 ? "V" : g.people[i])}<span class="grow">${esc(i < 0 ? "Pengunjung" : g.people[i])}<small>${i === 0 ? "Organizer" : i < 0 ? "Viewer" : "Member"}</small></span>${actor === i ? ic("Check") : ""}</button>`).join("")}`,
  );
}
function request() {
  let g = group;
  if (viewer !== "" && g.members.includes(viewer))
    return modal(
      "Akses disetujui",
      btn(
        "as:" + viewer,
        "Masuk sebagai " + esc(g.people[viewer]),
        "UserRound",
        "primary",
      ),
    );
  if (viewer !== "" && g.requests.includes(viewer))
    return modal(
      "Menunggu persetujuan",
      "<p>Permintaan sudah dikirim ke Organizer dalam simulasi ini.</p>" +
        btn("switch", "Ganti peran demo"),
    );
  const free = g.people
    .map((n, i) =>
      g.members.includes(i) || g.requests.includes(i)
        ? ""
        : `<button class="row" data-act="apply:${i}" type="button">${avatar(i)}${esc(n)}</button>`,
    )
    .join("");
  modal(
    "Minta akses edit",
    `<p>Simulasi setelah login Google. Pilih profil kamu untuk meminta izin Organizer.</p>${free || empty("Tidak ada profil yang tersedia.")}`,
  );
}
function settlement() {
  const list = settle(group);
  modal(
    "Mulai pelunasan?",
    `<p>${group.couple ? "Nominal ini berlaku untuk transaksi sekarang. Pengeluaran baru masuk hitungan berikutnya. Setelah konfirmasi, grup tetap aktif." : "Pencatatan dikunci sampai grup dibuka kembali."} Transfer dilakukan di luar LUNAS.</p>${list.map((p) => str(esc(group.people[p.from]) + " → " + esc(group.people[p.to]), money(p.amount))).join("") || "<p>Saldo sudah seimbang.</p>"}`,
    false,
    "Mulai pelunasan",
  );
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    startSettlement(group);
    tab = "pay";
    done("Saldo dihitung ulang");
  };
}
function verify(i) {
  const p = group.due[i];
  if (actor !== p.to && !isOwner()) return;
  modal(
    "Konfirmasi pembayaran",
    `<h2>${esc(group.people[p.from])} → ${esc(group.people[p.to])}</h2><div class="sum">${money(p.amount)}</div><p>Konfirmasi hanya jika uang sudah diterima. LUNAS mencatat pembayaran tanpa memindahkan uang.</p><label>Metode pembayaran<select id="method"><option>Transfer</option><option>Tunai</option></select></label>${p.state === "pending" ? btn("reject:" + i, "Tolak laporan", "", "link neg") : ""}`,
    false,
    "Sudah diterima",
  );
  $("#form").onsubmit = (e) => {
    e.preventDefault();
    confirmPayment(group, i, value("method"), today());
    done(
      group.stage === "done"
        ? "Semua pembayaran lunas"
        : "Pembayaran dikonfirmasi",
    );
  };
}
document.addEventListener("input", (e) => {
  if (e.target.id === "query" || e.target.id === "filter") {
    query = $("#query").value;
    filter = $("#filter").value;
    $("#rows").innerHTML = txList();
  }
});
document.addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-act]");
  if (!b) return;
  const [a, id] = b.dataset.act.split(":"),
    i = Number(id),
    g = group;
  try {
    switch (a) {
      case "close":
        $("#sheet").close();
        break;
      case "goto":
        if (
          id === "home" &&
          window.parent !== window &&
          location.search === "?lunas-home"
        ) {
          window.parent.postMessage(
            "lunas:close-group-preview",
            location.origin,
          );
          break;
        }
        page = id;
        done();
        window.scrollTo(0, 0);
        break;
      case "tab":
        tab = id;
        query = "";
        filter = "all";
        done();
        break;
      case "activity":
      case "group":
        if (group.id !== id) {
          actor = 0;
          viewer = "";
        }
        group = groups.find((x) => x.id === id);
        page = "group";
        tab =
          a === "activity"
            ? group.requests.length
              ? "members"
              : "pay"
            : "overview";
        done();
        window.scrollTo(0, 0);
        break;
      case "manual":
        location.assign("bill.html#manual");
        break;
      case "scan":
        location.assign("bill.html#scan");
        break;
      case "create":
        groupForm(false);
        break;
      case "update":
        groupForm(true);
        break;
      case "options":
        modal(
          "Opsi grup",
          btn("update", "Ubah informasi grup", "Pencil") +
            btn("summary", "Rincian saldo", "ChartPie") +
            (g.stage !== "active"
              ? btn("reopen", "Buka kembali", "RotateCcw")
              : g.expenses.length
                ? btn("settle", "Mulai pelunasan", "HandCoins")
                : "") +
            btn("switch", "Ganti peran demo", "Users") +
            btn("drop", "Hapus grup", "Trash2", "neg"),
        );
        break;
      case "drop":
        if (isOwner())
          ask(
            "Hapus grup?",
            esc(g.name) +
              " dan seluruh riwayat lokalnya akan dihapus permanen.",
            "Hapus grup",
            () => {
              groups = groups.filter((x) => x !== g);
              group = groups[0] || placeholder;
              actor = 0;
              viewer = "";
              page = "groups";
              done("Grup dihapus");
            },
            true,
          );
        break;
      case "install":
        installHelp();
        break;
      case "addPerson":
        personForm();
        break;
      case "person":
        personForm(i);
        break;
      case "revoke":
        ask(
          "Cabut akses edit?",
          "Peserta tetap terdaftar dan semua transaksi dipertahankan.",
          "Cabut akses",
          () => {
            g.members = g.members.filter((x) => x !== i);
            done("Akses edit dicabut");
          },
        );
        break;
      case "expense":
        expense();
        break;
      case "edit":
        expense(i);
        break;
      case "detail":
        detail(i);
        break;
      case "delete":
        ask(
          "Hapus pengeluaran?",
          esc(g.expenses[i].name) +
            " akan dihapus dan seluruh saldo dihitung ulang.",
          "Hapus",
          () => {
            g.expenses.splice(i, 1);
            done("Pengeluaran dihapus");
          },
          true,
        );
        break;
      case "summary":
        summary();
        break;
      case "mode":
        if (edit.mode !== id) {
          edit.mode = id;
          drawParts(g.expenses[edit.index]);
        }
        break;
      case "choose":
        edit.chosen.fill(!edit.chosen.every(Boolean));
        drawParts();
        break;
      case "removePhoto":
        edit.receipt = "";
        $("#photo").value = "";
        $("#photoInfo").textContent = "";
        break;
      case "share":
        share();
        break;
      case "copy":
        $("#copyText").select();
        navigator.clipboard
          ?.writeText($("#copyText").value)
          .then(() => (b.textContent = "Tersalin"))
          .catch(() => error("Tekan Ctrl+C atau salin teks yang ditandai."));
        if (!navigator.clipboard) error("Salin teks yang ditandai.");
        break;
      case "switch":
        switcher();
        break;
      case "as":
        actor = i;
        page = "group";
        done("Mode " + role());
        break;
      case "request":
        request();
        break;
      case "apply":
        if (!g.requests.includes(i) && !g.members.includes(i)) {
          g.requests.push(i);
          viewer = i;
          done("Permintaan dikirim dalam simulasi");
        }
        break;
      case "deny":
      case "approve":
        if (isOwner()) {
          g.requests = g.requests.filter((x) => x !== i);
          if (a === "approve" && !g.members.includes(i)) g.members.push(i);
          done(a === "approve" ? "Akses disetujui" : "Permintaan ditolak");
        }
        break;
      case "settle":
        settlement();
        break;
      case "verify":
        verify(i);
        break;
      case "reject":
        g.due[i].state = "unpaid";
        done("Laporan ditolak");
        break;
      case "report":
        ask(
          "Sudah melakukan transfer?",
          `Laporkan pembayaran ${money(g.due[i].amount)} kepada ${esc(g.people[g.due[i].to])}. Saldo baru berubah setelah dikonfirmasi.`,
          "Laporkan",
          () => {
            g.due[i].state = "pending";
            done("Menunggu konfirmasi");
          },
        );
        break;
      case "reopen":
        ask(
          "Buka kembali grup?",
          "Semua pembayaran terkonfirmasi tetap tercatat. Instruksi yang belum dibayar akan dihitung ulang setelah pencatatan berakhir.",
          "Buka kembali",
          () => {
            reopen(g);
            tab = "overview";
            done("Grup aktif kembali");
          },
        );
        break;
      case "reset":
        ask(
          "Pulihkan Bali Trip?",
          "Perubahan pada grup contoh akan diganti dengan data awal. Grup lain tetap tersimpan.",
          "Pulihkan",
          () => {
            group = seed()[0];
            if (!groups.some((g) => g.id === "bali")) groups.unshift(group);
            groups = groups.map((g) => (g.id === "bali" ? group : g));
            page = "group";
            actor = 0;
            viewer = "";
            tab = "overview";
            done("Contoh dipulihkan");
          },
        );
        break;
      case "help":
        modal(
          "Bantuan",
          `<p>Catat pengeluaran, pilih pembayar, lalu pilih orang yang ikut menanggung biaya. Saldo hijau berarti uang yang akan diterima. Saldo negatif berarti masih perlu membayar.</p><p>Mulai pelunasan setelah pengeluaran lengkap. Konfirmasi setiap pembayaran yang sudah diterima. Buka kembali grup jika ada koreksi.</p><p>Ini preview lokal. Profil di kanan atas memungkinkan kamu mencoba peran lain. Login, undangan online, dan OCR menggunakan simulasi.</p>${btn("switch", "Coba peran lain", "UsersRound")}`,
        );
        break;
    }
  } catch (err) {
    error(err.message);
  }
});
if (!$("#billPage")) render();
