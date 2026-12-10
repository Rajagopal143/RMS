/* RMS promo site. No libraries.
 *
 * To change what people can download, edit DOWNLOADS below and put the installer files in the downloads/ folder.
 * To change the phone and browser links, edit the two addresses in index.html (and regenerate the QR images in qr/).
 */
const DOWNLOADS = [
  {
    id: "windows",
    name: "Windows",
    meta: "Windows 10 and 11",
    files: [{ label: "Download .exe", file: "downloads/RMS-Admin-Setup.exe" }],
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4.5 10.5 3.4v7.4H3zM11.6 3.3 21 2v8.8h-9.4zM3 11.9h7.5v7.4L3 18.2zM11.6 11.9H21V21l-9.4-1.3z"/></svg>',
  },
  {
    id: "mac",
    name: "macOS",
    meta: "Pick your Mac's chip: Apple menu → About This Mac. The wrong one shows a crossed-out icon.",
    files: [
      { label: "Apple Silicon (M1 to M4)", file: "downloads/RMS-Admin-mac-arm64.dmg", arch: "arm64" },
      { label: "Intel Mac", file: "downloads/RMS-Admin-mac-x64.dmg", arch: "x64" },
    ],
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5A1.5 1.5 0 0 1 6.5 4h11A1.5 1.5 0 0 1 19 5.5V15H5zM3 16.5h18v.7A1.8 1.8 0 0 1 19.2 19H4.8A1.8 1.8 0 0 1 3 17.2z"/></svg>',
  },
  {
    id: "android",
    name: "Android phone",
    meta: "Staff and owners in one app. Your phone may ask to allow installs from your browser: that's expected.",
    files: [{ label: "Download .apk", file: "downloads/RMS.apk" }],
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zm5 17.2a1.1 1.1 0 1 0 0 2.2 1.1 1.1 0 0 0 0-2.2zM7.5 5v11.5h9V5z"/></svg>',
  },
  {
    id: "linux",
    name: "Linux",
    meta: "64-bit. AppImage runs anywhere; .deb for Debian and Ubuntu",
    files: [
      { label: "Download .AppImage", file: "downloads/RMS-Admin.AppImage" },
      { label: "Debian / Ubuntu (.deb)", file: "downloads/RMS-Admin.deb" },
    ],
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm3.2 4.3-1.4 1.4 2.3 2.3-2.3 2.3 1.4 1.4 3.7-3.7zM11 15.5h6V14h-6z"/></svg>',
  },
];

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ── Which computer is this? ── */
function detectOS() {
  const ua = navigator.userAgent || "";
  const platform = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || "";
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua) || (/Mac/i.test(platform) && navigator.maxTouchPoints > 1)) return "phone";
  if (/win/i.test(platform) || /Windows/i.test(ua)) return "windows";
  if (/mac/i.test(platform) || /Mac OS X/i.test(ua)) return "mac";
  if (/linux|x11|cros/i.test(platform + ua)) return "linux";
  return "";
}
const OS = detectOS();

/* Chrome and Edge can say whether this Mac is Apple Silicon or Intel. Safari can't, so both files stay equal there. */
async function macChip() {
  try {
    const v = await navigator.userAgentData?.getHighEntropyValues?.(["architecture"]);
    if (v?.architecture) return v.architecture === "arm" ? "arm64" : "x64";
  } catch {}
  return "";
}

/* ── Download cards ── */
async function buildDownloads() {
  const chip = OS === "mac" ? await macChip() : "";
  const list = $("#os-list");
  if (!list) return;
  list.innerHTML = "";
  for (const os of DOWNLOADS) {
    const card = document.createElement("article");
    card.className = "os-card" + (os.id === OS ? " mine" : "");
    card.dataset.os = os.id;
    card.innerHTML = `${os.icon}
      <div><div class="os-name">${os.name}${os.id === OS ? `<em>Your ${os.id === "android" ? "phone" : "computer"}</em>` : ""}</div><div class="os-meta">${os.meta}</div></div>
      <div class="os-links"></div>`;
    const links = $(".os-links", card);
    os.files.forEach((f, i) => {
      const a = document.createElement("a");
      a.href = f.file;
      a.setAttribute("download", "");
      a.textContent = f.label;
      const primary = f.arch ? f.arch === chip : i === 0; // two Mac files: neither stands out until we know the chip
      a.className = primary ? "btn btn-turmeric btn-small" : "btn btn-line";
      if (f.arch && chip && f.arch === chip) a.textContent = f.label + " · for your Mac";
      links.append(a);
      // A file that isn't on the server yet shows "Coming soon" instead of a broken download.
      fetch(f.file, { method: "HEAD" })
        .then((r) => {
          if (r.status === 404) {
            const soon = document.createElement("span");
            soon.className = "soon";
            soon.textContent = i === 0 ? "Coming soon" : f.label + " soon";
            a.replaceWith(soon);
          }
        })
        .catch(() => {});
    });
    list.append(card);
  }
}

function labelHeroButton() {
  const label = $("[data-os-label]");
  const note = $("#hero-note");
  if (!label) return;
  const os = DOWNLOADS.find((d) => d.id === OS);
  if (os) label.textContent = `Download for ${os.name}`;
  else if (OS === "phone") {
    label.textContent = "Get the phone app";
    if (note) note.textContent = "Scan the QR code further down, or open RMS in your phone's browser.";
  }
}

/* ── 3D scene follows the pointer ── */
function tilt(el, target, strength, rx, ry) {
  if (reduceMotion) return;
  const apply = (e) => {
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    target.style.setProperty(rx, `${(-y * strength).toFixed(2)}deg`);
    target.style.setProperty(ry, `${(x * strength * 1.4).toFixed(2)}deg`);
  };
  el.addEventListener("pointermove", apply);
  el.addEventListener("pointerleave", () => {
    target.style.removeProperty(rx);
    target.style.removeProperty(ry);
  });
}
function heroTilt() {
  const stage = $("#stage");
  const scene = $("#scene");
  if (stage && scene) tilt(document.querySelector(".hero"), scene, 9, "--rx", "--ry");
}

/* ── The cook's screen, working ── */
function cookDemo() {
  const card = $("#cook");
  if (!card) return;
  const START = () => [{ t: "T7", q: 1 }, { t: "T9", q: 2 }, { t: "T10", q: 1 }];
  let orders = START();
  const els = {
    big: $("#cook-big"),
    tags: $("#cook-tags"),
    wait: $("#cook-wait"),
    total: $("#cook-total"),
    buttons: $("#cook-buttons"),
    finish: $("#cook-finish"),
    made: $("#cook-made"),
    done: $("#cook-done"),
  };
  const pending = () => orders.reduce((s, o) => s + o.q, 0);

  function made(count) {
    let left = count;
    while (left > 0 && orders.length) {
      const first = orders[0];
      const take = Math.min(first.q, left);
      first.q -= take;
      left -= take;
      if (first.q === 0) orders.shift();
    }
    draw(true);
  }

  function draw(pop) {
    const total = pending();
    card.dataset.empty = String(total === 0);
    els.done.hidden = total !== 0;
    if (total === 0) return;
    const first = orders[0];
    els.big.innerHTML = `${first.q}<small>×</small>`;
    if (pop && !reduceMotion) {
      els.big.classList.remove("pop");
      void els.big.offsetWidth;
      els.big.classList.add("pop");
    }
    els.tags.innerHTML = orders.map((o, i) => `<li class="${i === 0 ? "first" : ""}">${o.t}${o.q > 1 ? ` ×${o.q}` : ""}</li>`).join("");
    els.wait.textContent = orders.length > 1 ? `${orders.length} orders waiting` : "1 order";
    els.total.textContent = `Total pending ${total}`;
    els.finish.textContent = first.q === total ? "Finish" : `Finish ${first.q}`;
    els.made.hidden = total <= first.q && orders.length === 1;
    els.buttons.innerHTML = "";
    for (let n = 1; n <= Math.min(total, 6); n++) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = n;
      b.setAttribute("aria-label", `${n} Veg Fried Rice made`);
      b.addEventListener("click", () => made(n));
      els.buttons.append(b);
    }
  }

  els.finish.addEventListener("click", () => made(orders[0].q));
  $("#cook-reset").addEventListener("click", () => {
    orders = START();
    draw(true);
  });
  draw(false);
  tilt($(".cook-wrap"), card, 8, "--crx", "--cry");
  // The card rests at a slight angle; while the pointer is over it, it follows the pointer instead.
  if (!reduceMotion) {
    card.parentElement.addEventListener("pointerleave", () => {
      card.style.removeProperty("--crx");
      card.style.removeProperty("--cry");
    });
  }
}

/* ── Layers pull apart once, when they scroll into view ── */
function layers() {
  const stack = $("#explode");
  if (!stack) return;
  const open = () => stack.classList.add("open");
  if (reduceMotion || !("IntersectionObserver" in window)) return open();
  new IntersectionObserver(
    (entries, obs) => {
      if (entries.some((e) => e.isIntersecting)) {
        setTimeout(open, 250);
        obs.disconnect();
      }
    },
    { threshold: 0.35 },
  ).observe(stack);

  // Pointing at a description lifts its layer.
  const plates = $$(".layer", stack);
  $$("#legend li").forEach((li) => {
    const on = (state) => {
      li.classList.toggle("on", state);
      plates[Number(li.dataset.layer)]?.classList.toggle("on", state);
    };
    li.addEventListener("pointerenter", () => on(true));
    li.addEventListener("pointerleave", () => on(false));
    li.addEventListener("focusin", () => on(true));
    li.addEventListener("focusout", () => on(false));
    li.tabIndex = 0;
  });
}

buildDownloads();
labelHeroButton();
heroTilt();
cookDemo();
layers();
