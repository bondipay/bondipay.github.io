/* ---------------------------------------------------------------------- */
/* Config (persisted in localStorage — nothing sensitive ships in the repo) */
/* ---------------------------------------------------------------------- */

const CONFIG_KEY = "bondipay_config";

const DEFAULT_CONFIG = {
  intentionUrl: "",
  statusUrl: "",
  checkoutId: "",
  qrData: "",
};

function loadConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { ...DEFAULT_CONFIG };
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function saveConfig(cfg) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg));
}

let cfg = loadConfig();

/* ---------------------------------------------------------------------- */
/* Ads carousel                                                            */
/* ---------------------------------------------------------------------- */

const ADS = ["ads/onda.jpeg", "ads/formosa.png", "ads/fermosa.jpeg"];
const AD_INTERVAL_MS = 6000;

function initAdsCarousel() {
  const carousel = document.getElementById("ads-carousel");
  const dotsWrap = document.getElementById("ads-dots");
  carousel.innerHTML = "";
  dotsWrap.innerHTML = "";

  ADS.forEach((src, i) => {
    const slide = document.createElement("div");
    slide.className = "ad-slide" + (i === 0 ? " active" : "");
    slide.style.backgroundImage = `url("${src}")`;
    slide.style.backgroundSize = "cover";
    slide.style.backgroundPosition = "center";
    carousel.appendChild(slide);

    const dot = document.createElement("div");
    dot.className =
      "w-1.5 h-1.5 rounded-full transition " +
      (i === 0 ? "bg-white" : "bg-white/40");
    dotsWrap.appendChild(dot);
  });

  let current = 0;
  const slides = carousel.querySelectorAll(".ad-slide");
  const dots = dotsWrap.querySelectorAll("div");

  setInterval(() => {
    slides[current].classList.remove("active");
    dots[current].className = "w-1.5 h-1.5 rounded-full transition bg-white/40";
    current = (current + 1) % slides.length;
    slides[current].classList.add("active");
    dots[current].className = "w-1.5 h-1.5 rounded-full transition bg-white";
  }, AD_INTERVAL_MS);
}

/* ---------------------------------------------------------------------- */
/* QR rendering                                                            */
/* ---------------------------------------------------------------------- */

function renderQr() {
  const container = document.getElementById("qr-canvas");
  container.innerHTML = "";
  new QRCode(container, {
    text: cfg.qrData,
    width: 180,
    height: 180,
    correctLevel: QRCode.CorrectLevel.M,
  });
}

/* ---------------------------------------------------------------------- */
/* State screens                                                           */
/* ---------------------------------------------------------------------- */

const STATE_UI = {
  processing: {
    bg: "bg-amber-500",
    icon: "⏳",
    text: "Procesando pago…",
    subtext: "No retires el celular",
  },
  approved: {
    bg: "bg-emerald-600",
    icon: "✓",
    text: "Pago aprobado",
    subtext: "¡Buen viaje!",
  },
  rejected: {
    bg: "bg-rose-600",
    icon: "✕",
    text: "Pago rechazado",
    subtext: "Intentá nuevamente",
  },
};

const BG_CLASSES = Object.values(STATE_UI)
  .map((s) => s.bg)
  .join(" ");

let currentState = "idle";

function setState(next) {
  currentState = next;
  const idleScreen = document.getElementById("screen-idle");
  const stateScreen = document.getElementById("screen-state");

  if (next === "idle") {
    idleScreen.classList.remove("hidden");
    stateScreen.classList.add("hidden");
    stateScreen.classList.remove("flex");
    return;
  }

  idleScreen.classList.add("hidden");
  stateScreen.classList.remove("hidden");
  stateScreen.classList.add("flex");

  const ui = STATE_UI[next];
  stateScreen.classList.remove(...BG_CLASSES.split(" "));
  stateScreen.classList.add(ui.bg);

  document.getElementById("state-icon").textContent = ui.icon;
  document.getElementById("state-text").textContent = ui.text;
  document.getElementById("state-subtext").textContent = ui.subtext;

  // Restart pop-in animation
  stateScreen.querySelectorAll(".pop-in").forEach((el) => {
    el.classList.remove("pop-in");
    void el.offsetWidth;
    el.classList.add("pop-in");
  });
}

/* ---------------------------------------------------------------------- */
/* Error toast                                                             */
/* ---------------------------------------------------------------------- */

let errorTimeout = null;

function showError(message) {
  const toast = document.getElementById("error-toast");
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(errorTimeout);
  errorTimeout = setTimeout(() => toast.classList.add("hidden"), 4000);
}

/* ---------------------------------------------------------------------- */
/* Payment polling — mirrors the reference Python script                   */
/* ---------------------------------------------------------------------- */

const STATUS_MAX_RETRIES = 60;
const POLL_INTERVAL_MS = 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let lastTrxId = null;

async function handlePaymentIntention(trxId) {
  setState("processing");

  let result = null;
  for (let i = 0; i < STATUS_MAX_RETRIES; i++) {
    try {
      const res = await fetch(
        `${cfg.statusUrl}?q=${encodeURIComponent(trxId)}`
      );
      if (res.ok) {
        const data = await res.json();
        const status = data?.data?.payment_status;
        result = status === "Success" ? "approved" : "rejected";
        break;
      }
    } catch {
      // network/CORS error — keep retrying like the reference script
    }
    await sleep(POLL_INTERVAL_MS);
  }

  if (result === null) result = "rejected";

  setState(result);
  await sleep(4000);
  setState("idle");
}

async function mainLoop() {
  while (true) {
    if (currentState === "idle") {
      try {
        const res = await fetch(
          `${cfg.intentionUrl}?id=${encodeURIComponent(cfg.checkoutId)}`
        );
        if (res.ok) {
          const data = await res.json();
          const trxId = data?.data?.trx_id;
          if (trxId && trxId !== lastTrxId) {
            lastTrxId = trxId;
            await handlePaymentIntention(trxId);
          }
        }
      } catch {
        showError("No se pudo conectar con el servidor de pagos.");
      }
    }
    await sleep(POLL_INTERVAL_MS);
  }
}

/* ---------------------------------------------------------------------- */
/* Settings modal                                                          */
/* ---------------------------------------------------------------------- */

function initSettingsModal() {
  const modal = document.getElementById("settings-modal");
  const form = document.getElementById("settings-form");

  document.getElementById("btn-settings").addEventListener("click", () => {
    form.intentionUrl.value = cfg.intentionUrl;
    form.statusUrl.value = cfg.statusUrl;
    form.checkoutId.value = cfg.checkoutId;
    form.qrData.value = cfg.qrData;
    modal.classList.remove("hidden");
  });

  document.getElementById("btn-cancel").addEventListener("click", () => {
    modal.classList.add("hidden");
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    cfg = {
      intentionUrl: form.intentionUrl.value.trim(),
      statusUrl: form.statusUrl.value.trim(),
      checkoutId: form.checkoutId.value.trim(),
      qrData: form.qrData.value.trim(),
    };
    saveConfig(cfg);
    lastTrxId = null;
    renderQr();
    modal.classList.add("hidden");
  });
}

/* ---------------------------------------------------------------------- */
/* Boot                                                                     */
/* ---------------------------------------------------------------------- */

renderQr();
initAdsCarousel();
initSettingsModal();
mainLoop();
