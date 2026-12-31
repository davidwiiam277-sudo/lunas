const chargesList = [
  ["tax", "Pajak"],
  ["serviceCharge", "Layanan"],
  ["discount", "Diskon"],
];
function feeSummary(r, i) {
  return chargesList
    .map(([k, l], j) =>
      str(
        l + (j === 0 && r.included ? " (termasuk)" : ""),
        (j === 2 ? "−" : "") + money(i == null ? r.charges[j] : r.extra[j][i]),
      ),
    )
    .join("");
}
function readRows(d) {
  all("#parts .entry").forEach((el, i) => {
    let t = d.items[i];
    t.name = value("item" + i);
    t.qty = Number(value("qty" + i));
    t.amount = rupiah(value("price" + i));
    t.who = Array.from(
      el.querySelectorAll("input[type=checkbox]"),
      (c) => c.checked,
    );
  });
  for (const [k] of chargesList)
    d.fees[k] = { mode: value(k + "Type"), value: value(k).replace(",", ".") };
  d.included = $("#included").checked;
}
function rowsUI(d, people, scan, refresh) {
  const area = $("#parts"),
    add = () =>
      d.items.push({
        name: "",
        qty: 1,
        amount: 0,
        who: people.map(() => d.even ?? !d.single),
      });
  if (!d.items.length) add();
  const native = location.search === "?lunas-home" && window.parent !== window;
  area.innerHTML =
    (scan
      ? `<div class="scanbox">${native ? '<label>Scan foto struk<input id="scanfile" type="file" accept="image/png,image/jpeg,image/webp"></label>' : "<small>Simulasi OCR · Periksa dan sesuaikan hasilnya.</small>"}<button type="button" class="link" id="demo">${ic("ScanLine")} Gunakan contoh struk</button><small id="scaninfo"></small></div>`
      : "") +
    (d.single
      ? `<div class="even"><label><input id="even" type="checkbox" ${d.even ? "checked" : ""}> Bagi rata</label><button type="button" class="link" id="clearAll">Kosongkan</button><small>Pilih semua peserta untuk setiap item, termasuk item baru.</small></div>`
      : "") +
    d.items
      .map(
        (
          t,
          i,
        ) => `<div class="entry"><div class="line between">${input("Nama item", "item" + i, t.name, "text", 'required maxlength="60" placeholder="Contoh, Nasi goreng"')}<button type="button" class="plain square neg" data-remove="${i}" aria-label="Hapus item ${i + 1}">${ic("Trash2")}</button></div>
<div class="pricegrid">${input("Jumlah", "qty" + i, t.qty ?? 1, "number", 'min="1" max="9999" required inputmode="numeric"')}${input("Harga satuan (Rp)", "price" + i, fmt(t.amount), "text", 'inputmode="numeric" data-price required placeholder="0"')}</div><div class="checks">${people.map((n, j) => `<label><input type="checkbox" ${t.who[j] ? "checked" : ""}>${esc(n)}</label>`).join("")}</div></div>`,
      )
      .join("") +
    `<button type="button" class="link" id="plus">${ic("Plus")} Tambah item</button><div class="fees">${chargesList.map(([k, l]) => `<label>${l}<select aria-label="Satuan ${l}" id="${k}Type"><option value="fixed">Rp</option><option value="percentage" ${d.fees[k]?.mode === "percentage" ? "selected" : ""}>%</option></select><input aria-label="${l}" inputmode="decimal" placeholder="0" id="${k}" value="${esc(d.fees[k]?.value || "")}"></label>`).join("")}<div class="checks"><label><input id="included" type="checkbox" ${d.included ? "checked" : ""}> Harga sudah termasuk pajak</label></div></div>`;
  if (d.single)
    $("#clearAll").onclick = () => {
      assignAll(d, people, false);
      redo();
    };
  area.oninput = (e) => {
    $("#error").textContent = "";
    if (e.target.id === "even") {
      assignAll(d, people, e.target.checked);
      redo();
      return;
    }
    if (
      d.single &&
      e.target.closest(".entry") &&
      e.target.type === "checkbox"
    ) {
      d.even = false;
      $("#even").checked = false;
    }
    if (e.target.hasAttribute("data-price"))
      e.target.value = fmt(rupiah(e.target.value));
    readRows(d);
    refresh();
  };
  function redo() {
    rowsUI(d, people, scan, refresh);
    refresh();
  }
  $("#plus").onclick = () => {
    add();
    redo();
    $("#item" + (d.items.length - 1)).focus();
  };
  all("[data-remove]").forEach(
    (b) =>
      (b.onclick = () => {
        d.items.splice(+b.dataset.remove, 1);
        redo();
      }),
  );
  function load(r) {
    if (!r.items?.length) throw Error("Item tidak terbaca.");
    d.items = r.items.map((t) => ({
      name: t.name,
      qty: t.quantity,
      amount: t.unitPrice,
      who: people.map(() => d.even ?? !d.single),
    }));
    d.fees = {
      tax: r.tax,
      serviceCharge: r.serviceCharge,
      discount: r.discount,
    };
    d.included = r.taxTreatment === "included";
    if ($("#ename") && !value("ename"))
      $("#ename").value = r.merchant || "Makan siang";
    redo();
    if (r.total)
      $("#scaninfo").textContent =
        "Cocokkan dengan total struk " + money(r.total);
  }
  if (scan)
    $("#demo").onclick = () =>
      load({
        items: [
          { name: "Nasi goreng", quantity: 2, unitPrice: 45000 },
          { name: "Es teh", quantity: 2, unitPrice: 12000 },
        ],
        tax: { mode: "percentage", value: 10 },
        serviceCharge: { mode: "percentage", value: 5 },
        discount: { mode: "fixed", value: 10000 },
      });
  if ($("#scanfile"))
    $("#scanfile").onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const body = new FormData();
      body.append("file", file);
      const status = $("#scaninfo");
      status.textContent = "Membaca struk…";
      try {
        const res = await fetch("/api/ocr", { method: "POST", body });
        const r = await res.json();
        if (!status.isConnected) return;
        if (!res.ok || !r.success)
          throw Error(r.error?.message || "Scan gagal.");
        load(r.data.parsedReceipt);
      } catch (err) {
        status.textContent = err.message + " Coba lagi atau isi manual.";
      }
    };
}
function billPage(title, body, submit = "") {
  document.title = title + " · LUNAS";
  $("#billPage").innerHTML =
    `<form id="form"><header><a href="index.html#home" class="brand" aria-label="Beranda LUNAS"><span>L</span>LUNAS</a><a class="exitBill" href="index.html#home">Beranda</a></header><section class="inner"><h1>${title}</h1>${body}<p id="error" role="alert"></p></section>${submit ? `<footer><button type="button" id="prev">Kembali</button><button type="submit" class="primary">${submit}</button></footer>` : ""}</form>`;
  $("#form").onsubmit = (e) => e.preventDefault();
  window.scrollTo(0, 0);
}
function quick(scan) {
  const d = {
    name: "",
    people: ["David", "Andi"],
    items: [],
    fees: {},
    by: 0,
    single: true,
    even: false,
  };
  const route = scan ? "#scan" : "#manual";
  let reached = 0;
  function move(step) {
    reached = step;
    history.pushState(null, "", route + "/" + (step + 1));
    show(step);
  }
  window.onpopstate = () => {
    const step = Number(location.hash.split("/")[1] || 1) - 1;
    if (location.hash.startsWith(route) && step >= 0 && step <= reached) {
      if (step > 1) {
        try {
          checkAssignment(d.items, d.people);
          receiptTotal(d, d.people.length);
          if (d.items.some((t) => !t.name)) throw Error();
        } catch {
          history.back();
          return;
        }
      }
      show(step);
    } else location.replace("index.html#home");
  };
  function show(step) {
    if (step === 3) return result(d, () => history.back());
    const title = ["Peserta", "Rincian struk", "Cek pembagian"][step];
    let body = `<div class="step"><b>${scan ? "Scan struk" : "Input manual"} · ${step + 1} dari 3</b><progress value="${step + 1}" max="3"></progress></div>`;
    if (!step)
      body +=
        input(
          "Nama tagihan",
          "billTitle",
          d.name,
          "text",
          'maxlength="60" placeholder="Makan siang"',
        ) +
        input(
          "Nama kamu (penagih)",
          "organizer",
          d.people[0],
          "text",
          "required",
        ) +
        input(
          "Peserta lain",
          "friends",
          d.people.slice(1).join(", "),
          "text",
          "required",
        ) +
        "<small>Pisahkan nama dengan koma. Ganti nama contoh sesuai kebutuhan.</small>";
    if (step === 1) body += '<div id="parts"></div><div id="hint"></div>';
    if (step === 2) body += review(d);
    billPage(title, body, ["Lanjut", "Cek pembagian", "Lihat hasil"][step]);
    $("#prev").onclick = () =>
      step ? history.back() : location.assign("index.html#home");
    if (step === 1) {
      function refresh() {
        try {
          checkAssignment(d.items, d.people);
          $("#hint").textContent =
            "Total " + money(receiptTotal(d, d.people.length).amount);
        } catch (e) {
          $("#hint").textContent = e.message;
        }
      }
      rowsUI(d, d.people, scan, refresh);
      refresh();
    }
    $("#form").onsubmit = (e) => {
      e.preventDefault();
      try {
        if (!step) {
          const people = [
            value("organizer"),
            ...value("friends")
              .split(",")
              .map((x) => x.trim()),
          ];
          people.forEach((n, i) => unique(n, people.slice(0, i)));
          if (people.length < 2) throw Error("Masukkan minimal dua nama.");
          d.name = value("billTitle") || "Makan siang";
          for (const t of d.items)
            t.who = people.map((n) => t.who[d.people.indexOf(n)] ?? d.even);

          d.people = people;
        }
        if (step === 1) {
          readRows(d);
          if (d.items.some((t) => !t.name)) throw Error("Isi nama item.");
          checkAssignment(d.items, d.people);
          receiptTotal(d, d.people.length);
        }
        move(step + 1);
      } catch (err) {
        if (step === 1 && $("#hint").textContent === err.message) {
          $("#hint").scrollIntoView({ block: "center" });
          $("#hint").setAttribute("role", "alert");
        } else error(err.message);
      }
    };
  }
  show(0);
}
function review(d) {
  const r = receiptTotal(d, d.people.length);
  return (
    `<div class="notice"><small>${esc(d.name)}</small><div class="sum">${money(r.amount)}</div>${str("Subtotal", money(r.subtotal))}${feeSummary(r)}</div>` +
    d.people.map((n, i) => str(esc(n), money(r.parts[i]))).join("")
  );
}
function result(d, back) {
  const r = receiptTotal(d, d.people.length),
    payer = esc(d.people[d.by]);
  const link =
    location.href.split(/[?#]/)[0] +
    "#bill=" +
    encodeURIComponent(btoa(unescape(encodeURIComponent(JSON.stringify(d)))));
  const text =
    d.name +
    " · " +
    money(r.amount) +
    "\n" +
    d.people.map((n, i) => n + " " + money(r.parts[i])).join("\n") +
    "\nPenagih: " +
    d.people[d.by] +
    "\n" +
    link;
  billPage(
    back ? "Hasil tagihan" : "Pilih namamu",
    `<div class="notice"><small>${esc(d.name)} · Penagih ${payer}</small><div class="sum">${money(r.amount)}</div></div><h2>Rincian per peserta</h2>${d.people.map((n, i) => `<button type="button" class="row full" data-guest="${i}">${avatar(i, n)}<span class="grow">${esc(n)}</span>${money(r.parts[i])}${ic("ChevronRight")}</button>`).join("")}${back ? `<small>Link demo memuat semua nama dan rincian. Hanya orang yang punya akses preview bisa membukanya. Gunakan data contoh.</small><button type="button" id="copyBill">${ic("Copy")} Salin link</button><a class="wa" target="_blank" rel="noopener noreferrer" href="https://wa.me/?text=${encodeURIComponent(text)}">Bagikan via WhatsApp</a><button type="button" id="revise" class="link">Ubah pembagian</button>` : ""}`,
  );
  if (back) {
    $("#revise").onclick = back;
    $("#copyBill").onclick = async () => {
      try {
        await navigator.clipboard.writeText(link);
        $("#copyBill").textContent = "Link disalin";
      } catch {
        $("#copyBill").outerHTML = '<textarea id="url" readonly></textarea>';
        $("#url").value = link;
        $("#url").select();
      }
    };
  }
  all("[data-guest]").forEach(
    (b) =>
      (b.onclick = () => {
        const i = +b.dataset.guest;
        billPage(
          esc(d.name),
          `<div class="notice"><div class="line">${avatar(i, d.people[i])}<b>${esc(d.people[i])}</b></div><div class="sum">${money(i === d.by ? r.amount - r.parts[i] : r.parts[i])}</div>${i === d.by ? "Total yang kamu terima" : r.parts[i] ? "Bayar ke " + payer : "Tidak ada tagihan"}</div><h2>Bagianmu</h2>${d.items.map((t, k) => (r.lines[k][i] ? str(esc(t.name) + `<small>${t.qty} × ${money(t.amount)} · ${t.who.filter(Boolean).length} orang</small>`, money(r.lines[k][i])) : "")).join("")}<hr>${feeSummary(r, i)}${str("Total bagianmu", money(r.parts[i]))}<button type="button" class="primary" id="backlist">Kembali ke daftar</button>`,
        );
        $("#backlist").onclick = () => result(d, back);
      }),
  );
}
function readLink() {
  if (!location.hash.startsWith("#bill=")) return;
  try {
    const d = JSON.parse(
      decodeURIComponent(
        escape(atob(decodeURIComponent(location.hash.slice(6)))),
      ),
    );
    if (
      !Array.isArray(d.people) ||
      !d.people.every((n) => typeof n === "string") ||
      !d.people[d.by]
    )
      throw Error();
    if (!$("#billPage")) return location.replace("bill.html" + location.hash);
    result(d);
  } catch {
    error("Link tagihan tidak valid.");
  }
}
window.addEventListener("load", () => {
  if (location.hash.startsWith("#bill=")) return readLink();
  if (!$("#billPage")) return;
  const scan = location.hash.startsWith("#scan");
  history.replaceState(null, "", scan ? "#scan" : "#manual");
  quick(scan);
});
window.addEventListener("hashchange", readLink);
let installPrompt;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
});
function installHelp() {
  modal(
    "Pasang LUNAS",
    `<div class="notice">Buka LUNAS langsung dari layar utama HP.</div><p>Android · Di Chrome, buka menu ⋮ lalu pilih Pasang aplikasi atau Tambahkan ke layar utama.</p><p>iPhone · Di Safari, tekan Bagikan lalu Tambah ke Layar Utama.</p><small>Versi web (PWA). Ketersediaan instalasi bergantung pada browser.</small><button type="button" id="installNow" class="primary">${installPrompt ? "Pasang sekarang" : "Mengerti"}</button>`,
  );
  $("#installNow").onclick = async () => {
    $("#sheet").close();
    if (installPrompt) {
      await installPrompt.prompt();
      installPrompt = null;
    }
  };
}
