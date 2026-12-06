/* =====================================================================
   Zekrom Tele-Ophthalmology · SIH26038 · js/common.js
   Upgraded from SDPproject.js. Loaded on EVERY page before the page's
   own script. The public names below are kept exactly the same, so all
   pages keep working:
     STORAGE_KEYS, QUALITY_CUTOFF, RISK_CUTOFF, STATUS, STATUS_MESSAGES,
     HEATMAP_MESSAGE, SCAN_MESSAGE, SCAN_DURATION_MS, classifyScreening(),
     generatePatientID(), escapeHTML(), upsertHistory(), findPatientById(),
     resetDemoData(), showToast(), fillHistoryStats(), getFallbackImage(),
     setImageWithFallback() ...
   New in this version: ICDR grade helper, 6 demo patients, staff login.
   ===================================================================== */


/* ---------------------------------------------------------------------
   1. KEYS + THE SIH26038 DECISION RULES (unchanged)
   --------------------------------------------------------------------- */
const STORAGE_KEYS = {
  current: "zekromCurrentPatient",
  history: "zekromHistory"
};

const STAFF_KEY = "zekromStaffSession";   // demo login (no password stored)
const SEED_KEY = "zekromSeedVersion";     // lets us add new demo patients safely
const SEED_VERSION = 3;

const QUALITY_CUTOFF = 50;
const RISK_CUTOFF = 75;

const STATUS = {
  BLURRY: "BLURRY",
  HIGH: "HIGH RISK",
  ROUTINE: "ROUTINE"
};

const STATUS_MESSAGES = {
  "BLURRY": "Photo is blurry, please retake",
  "HIGH RISK": "HIGH RISK - damaged blood vessels highlighted",
  "ROUTINE": "Routine Checkup - No heatmap needed"
};

const HEATMAP_MESSAGE = "AI heatmap displayed on screen";
const SCAN_MESSAGE = "Preparing image and running MATLAB AI test...";
const SCAN_DURATION_MS = 1500;

const SAMPLE_IMAGES = {
  healthy: "assets/images/retina-healthy.jpg",
  blurry: "assets/images/retina-blurry.jpg",
  highrisk: "assets/images/retina-highrisk.jpg",
  gradcam: "assets/images/retina-gradcam.png"
};

const EYE_CODES = ["OD", "OS", "OU"];

const PHC_LIST = [
  "Pollachi PHC",
  "Kinathukadavu PHC",
  "Thondamuthur PHC",
  "Annur PHC",
  "Sulur PHC",
  "Mettupalayam PHC",
  "Valparai PHC"
];

const REFERRAL_HOSPITALS = [
  "Coimbatore Medical College Hospital",
  "Aravind Eye Hospital, Coimbatore",
  "Not required"
];

/**
 * Quality is checked FIRST, so a blurry photo never reaches the AI.
 */
function classifyScreening(quality, riskScore) {
  const q = Number(quality);
  const r = Number(riskScore);

  if (q < QUALITY_CUTOFF) {
    return STATUS.BLURRY;
  }
  if (r >= RISK_CUTOFF) {
    return STATUS.HIGH;
  }
  return STATUS.ROUTINE;
}

function getStatusMessage(status) {
  return STATUS_MESSAGES[status] || "Screening not completed yet";
}


/* ---------------------------------------------------------------------
   2. ICDR GRADE (International Clinical DR severity scale, 0–4)
   The AI only SUGGESTS a grade from the risk score. Stage 2 (moderate)
   is never auto-assigned: the reviewing ophthalmologist confirms it.
   --------------------------------------------------------------------- */
const ICDR_STAGES = [
  { stage: 0, label: "No apparent retinopathy", short: "ICDR 0" },
  { stage: 1, label: "Mild NPDR", short: "ICDR 1" },
  { stage: 2, label: "Moderate NPDR", short: "ICDR 2" },
  { stage: 3, label: "Severe NPDR", short: "ICDR 3" },
  { stage: 4, label: "Proliferative DR", short: "ICDR 4" }
];

// Arrow function with default arguments (syllabus: ES6)
const getICDRGrade = (risk = 0, status = STATUS.ROUTINE) => {
  if (status === STATUS.BLURRY || risk === null || risk === undefined) {
    return { stage: null, label: "Ungradable image", short: "UNGRADABLE" };
  }
  const r = Number(risk);
  if (r >= 90) return ICDR_STAGES[4];
  if (r >= RISK_CUTOFF) return ICDR_STAGES[3];
  if (r >= 40) return ICDR_STAGES[1];
  return ICDR_STAGES[0];
};

// Doctor-confirmed grade wins over the AI suggestion
function getFinalGrade(patient) {
  if (patient && patient.icdrConfirmed !== undefined && patient.icdrConfirmed !== null && patient.icdrConfirmed !== "") {
    if (patient.icdrConfirmed === "U") {
      return { stage: null, label: "Ungradable image", short: "UNGRADABLE" };
    }
    return ICDR_STAGES[Number(patient.icdrConfirmed)];
  }
  return getICDRGrade(patient ? patient.riskScore : 0, patient ? patient.status : STATUS.ROUTINE);
}


/* ---------------------------------------------------------------------
   3. SAFE localStorage HELPERS (unchanged API)
   --------------------------------------------------------------------- */
function readJSON(key, fallbackValue) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallbackValue;
  } catch (error) {
    console.warn("Could not read " + key, error);
    return fallbackValue;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn("Could not save " + key, error);
    showToast("Browser storage is full. Use a smaller photo or reset demo data.", "error");
    return false;
  }
}

function getCurrentPatient() {
  return readJSON(STORAGE_KEYS.current, null);
}

function saveCurrentPatient(patient) {
  return writeJSON(STORAGE_KEYS.current, patient);
}

function getHistory() {
  const list = readJSON(STORAGE_KEYS.history, []);
  return Array.isArray(list) ? list : [];
}

function saveHistory(list) {
  return writeJSON(STORAGE_KEYS.history, list);
}

function upsertHistory(patient) {
  const list = getHistory();
  const index = list.findIndex((item) => item.patientID === patient.patientID);
  if (index >= 0) {
    list[index] = patient;
  } else {
    list.unshift(patient);
  }
  return saveHistory(list);
}

function findPatientById(patientID) {
  if (!patientID) {
    return null;
  }
  const wanted = patientID.trim().toUpperCase();
  return getHistory().find((item) => item.patientID.toUpperCase() === wanted) || null;
}


/* ---------------------------------------------------------------------
   4. DEMO PATIENTS · Coimbatore district (names and numbers are made up)
   --------------------------------------------------------------------- */
const DEMO_HISTORY = [
  {
    patientID: "ZK-20261128-4821", patientName: "Murugan Kandasamy", age: 58, gender: "Male",
    mobile: "9000000101", email: "", village: "Zamin Uthukuli", phcName: "Pollachi PHC", district: "Coimbatore",
    operatorName: "Kavitha R. (ANM)", preferredLanguage: "Tamil", diabetesType: "Type 2", diabetesYears: 12,
    bloodSugar: 186, hba1c: 8.9, hba1cDate: "2026-10-30", symptoms: ["Blurred vision", "Floaters / dark spots"], eyeSide: "OS",
    imagePath: SAMPLE_IMAGES.highrisk, quality: 84, riskScore: 88, status: STATUS.HIGH,
    screeningDate: "2026-11-28", timestamp: "2026-11-28T10:42:00+05:30",
    observations: "Patient reports blurred reading vision for 3 months.",
    doctorName: "Dr. S. Priya, MS (Ophth)", icdrConfirmed: 3, doctorDecision: "Urgent referral",
    referredHospital: "Coimbatore Medical College Hospital", followUpDate: "2026-12-05",
    doctorNotes: "Hard exudates and blot haemorrhages near the macula. Dilated fundus exam and OCT at CMCH."
  },
  {
    patientID: "ZK-20261127-3157", patientName: "Lakshmi Subramaniam", age: 52, gender: "Female",
    mobile: "9000000102", email: "", village: "Kinathukadavu", phcName: "Kinathukadavu PHC", district: "Coimbatore",
    operatorName: "Senthil M. (Health Worker)", preferredLanguage: "English", diabetesType: "Type 2", diabetesYears: 6,
    bloodSugar: 132, hba1c: 6.8, hba1cDate: "2026-09-12", symptoms: [], eyeSide: "OU",
    imagePath: SAMPLE_IMAGES.healthy, quality: 78, riskScore: 22, status: STATUS.ROUTINE,
    screeningDate: "2026-11-27", timestamp: "2026-11-27T11:15:00+05:30",
    observations: "",
    doctorName: "Dr. R. Karthik, MBBS", icdrConfirmed: 0, doctorDecision: "Routine annual screening",
    referredHospital: "Not required", followUpDate: "2027-11-27",
    doctorNotes: "No visible retinopathy. Continue sugar control. Repeat screening in 12 months."
  },
  {
    patientID: "ZK-20261126-7604", patientName: "Rangasamy Palanisamy", age: 64, gender: "Male",
    mobile: "9000000103", email: "", village: "Alandurai", phcName: "Thondamuthur PHC", district: "Coimbatore",
    operatorName: "Revathi K. (ANM)", preferredLanguage: "Tamil", diabetesType: "Type 2", diabetesYears: 15,
    bloodSugar: 210, hba1c: 9.4, hba1cDate: "2026-08-20", symptoms: ["Blurred vision"], eyeSide: "OD",
    imagePath: SAMPLE_IMAGES.blurry, quality: 38, riskScore: null, status: STATUS.BLURRY,
    screeningDate: "2026-11-26", timestamp: "2026-11-26T09:30:00+05:30",
    observations: "Small pupil, possible cataract. Photo hazy with glare.",
    doctorName: "", icdrConfirmed: "U", doctorDecision: "Retake photo",
    referredHospital: "", followUpDate: "2026-12-03",
    doctorNotes: "Retake after pupil dilation. If still ungradable, refer for slit-lamp examination."
  },
  {
    patientID: "ZK-20261125-2290", patientName: "Selvi Murugesan", age: 61, gender: "Female",
    mobile: "9000000104", email: "", village: "Pogalur", phcName: "Annur PHC", district: "Coimbatore",
    operatorName: "Jothi P. (Health Worker)", preferredLanguage: "Tamil", diabetesType: "Type 2", diabetesYears: 9,
    bloodSugar: 245, hba1c: 10.1, hba1cDate: "2026-11-02", symptoms: ["Blurred vision", "Difficulty reading"], eyeSide: "OU",
    imagePath: SAMPLE_IMAGES.highrisk, quality: 91, riskScore: 79, status: STATUS.HIGH,
    screeningDate: "2026-11-25", timestamp: "2026-11-25T15:05:00+05:30",
    observations: "",
    doctorName: "Dr. A. Meena, DO", icdrConfirmed: 3, doctorDecision: "Urgent referral",
    referredHospital: "Aravind Eye Hospital, Coimbatore", followUpDate: "2026-12-02",
    doctorNotes: "Exudates close to the macula. Specialist review for possible macular oedema."
  },
  {
    patientID: "ZK-20261129-5518", patientName: "Arumugam Velusamy", age: 49, gender: "Male",
    mobile: "9000000105", email: "", village: "Kannampalayam", phcName: "Sulur PHC", district: "Coimbatore",
    operatorName: "Malathi S. (ANM)", preferredLanguage: "Both", diabetesType: "Type 2", diabetesYears: 4,
    bloodSugar: 148, hba1c: 7.2, hba1cDate: "2026-10-05", symptoms: [], eyeSide: "OU",
    imagePath: SAMPLE_IMAGES.healthy, quality: 72, riskScore: 31, status: STATUS.ROUTINE,
    screeningDate: "2026-11-29", timestamp: "2026-11-29T10:05:00+05:30",
    observations: "First-ever eye screening.",
    doctorName: "", icdrConfirmed: "", doctorDecision: "",
    referredHospital: "", followUpDate: "",
    doctorNotes: ""
  },
  {
    patientID: "ZK-20261130-8843", patientName: "Kamala Devi Rajendran", age: 67, gender: "Female",
    mobile: "9000000106", email: "", village: "Sirumugai", phcName: "Mettupalayam PHC", district: "Coimbatore",
    operatorName: "Prabhu N. (Health Worker)", preferredLanguage: "Tamil", diabetesType: "Type 2", diabetesYears: 18,
    bloodSugar: 228, hba1c: 9.8, hba1cDate: "2026-11-10", symptoms: ["Sudden vision loss", "Floaters / dark spots"], eyeSide: "OS",
    imagePath: SAMPLE_IMAGES.highrisk, quality: 80, riskScore: 93, status: STATUS.HIGH,
    screeningDate: "2026-11-30", timestamp: "2026-11-30T12:20:00+05:30",
    observations: "Sudden drop in left-eye vision since last week.",
    doctorName: "", icdrConfirmed: "", doctorDecision: "",
    referredHospital: "", followUpDate: "",
    doctorNotes: ""
  }
];

/**
 * Seeds the 6 demo patients. If an older version (4 patients) is already
 * in the browser, only the missing demo patients are added.
 */
function seedHistoryIfEmpty() {
  const list = getHistory();
  const version = Number(localStorage.getItem(SEED_KEY) || 0);

  if (list.length === 0) {
    saveHistory(DEMO_HISTORY.slice());
  } else if (version < SEED_VERSION) {
    // Older demo copies are refreshed; patients you screened yourself are kept as they are
    for (const demo of DEMO_HISTORY) {
      const index = list.findIndex((p) => p.patientID === demo.patientID);
      if (index >= 0) {
        list[index] = demo;
      } else {
        list.push(demo);
      }
    }
    saveHistory(list);
  }
  localStorage.setItem(SEED_KEY, String(SEED_VERSION));
}

function resetDemoData() {
  localStorage.removeItem(STORAGE_KEYS.current);
  localStorage.removeItem(STORAGE_KEYS.history);
  localStorage.removeItem(SEED_KEY);
  seedHistoryIfEmpty();
  showToast("Demo data reset to the 6 sample patients.", "success");
}

seedHistoryIfEmpty();


/* ---------------------------------------------------------------------
   5. SMALL HELPERS
   --------------------------------------------------------------------- */
function escapeHTML(value) {
  const map = { "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" };
  return String(value ?? "").replace(/[&<>"']/g, (ch) => map[ch]);
}

// ZK-YYYYMMDD-XXXX
function generatePatientID() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const random4 = String(Math.floor(1000 + Math.random() * 9000));
  return "ZK-" + yyyy + mm + dd + "-" + random4;
}

const PATIENT_ID_PATTERN = /^ZK-\d{8}-\d{4}$/;

function todayISO() {
  const d = new Date();
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function addDaysISO(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true
  });
}

function formatDate(value) {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "—";
  }
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function getQueryParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

function displayRisk(patient) {
  if (!patient || patient.status === STATUS.BLURRY || patient.riskScore === null || patient.riskScore === undefined) {
    return "Not run";
  }
  return String(patient.riskScore);
}

function eyeSideLabel(code) {
  const labels = { OD: "OD · Right eye", OS: "OS · Left eye", OU: "OU · Both eyes" };
  return labels[code] || "—";
}

function statusClass(status) {
  switch (status) {
    case STATUS.HIGH:
      return "triage-high";
    case STATUS.ROUTINE:
      return "triage-routine";
    case STATUS.BLURRY:
      return "triage-blurry";
    default:
      return "triage-pending";
  }
}

function statusIcon(status) {
  switch (status) {
    case STATUS.HIGH:
      return "bi-exclamation-triangle-fill";
    case STATUS.ROUTINE:
      return "bi-check-circle-fill";
    case STATUS.BLURRY:
      return "bi-camera-fill";
    default:
      return "bi-hourglass-split";
  }
}

// Same name as before so older code still works; now with an icon
function statusPillHTML(status) {
  const label = status || "PENDING";
  return '<span class="triage ' + statusClass(status) + '"><i class="bi ' + statusIcon(status) +
    '" aria-hidden="true"></i>' + escapeHTML(label) + "</span>";
}

function icdrTagHTML(patient) {
  const grade = getFinalGrade(patient);
  return '<span class="icdr-tag" title="' + escapeHTML(grade.label) + '">' + escapeHTML(grade.short) + "</span>";
}

function isAwaitingReview(patient) {
  return patient.status !== STATUS.BLURRY && !String(patient.doctorName || "").trim();
}

function getHistoryStats() {
  const list = getHistory();
  return {
    total: list.length,
    high: list.filter((p) => p.status === STATUS.HIGH).length,
    routine: list.filter((p) => p.status === STATUS.ROUTINE).length,
    blurry: list.filter((p) => p.status === STATUS.BLURRY).length,
    pending: list.filter(isAwaitingReview).length
  };
}

function fillHistoryStats() {
  const stats = getHistoryStats();
  document.querySelectorAll("[data-stat]").forEach((el) => {
    const key = el.dataset.stat;
    if (key in stats) {
      el.textContent = stats[key];
    }
  });
}

function showToast(message, type = "info") {
  let holder = document.querySelector(".zk-toast-holder");
  if (!holder) {
    holder = document.createElement("div");
    holder.className = "zk-toast-holder";
    holder.setAttribute("role", "status");
    holder.setAttribute("aria-live", "polite");
    document.body.appendChild(holder);
  }
  const toast = document.createElement("div");
  toast.className = "zk-toast zk-toast-" + type;
  toast.textContent = message;
  holder.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("is-visible"));
  setTimeout(() => {
    toast.classList.remove("is-visible");
    setTimeout(() => toast.remove(), 250);
  }, 3400);
}


/* ---------------------------------------------------------------------
   6. CANVAS FALLBACK IMAGES (silent emergency backup only)
   Used only if a real photo in assets/images/ fails to load.
   --------------------------------------------------------------------- */
const fallbackCache = {};

function seededRandom(seed) {
  let value = seed;
  return function () {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
}

function drawVessel(ctx, points, width) {
  const [start, cp1, cp2, end] = points;
  ctx.beginPath();
  ctx.moveTo(start[0], start[1]);
  ctx.bezierCurveTo(cp1[0], cp1[1], cp2[0], cp2[1], end[0], end[1]);
  ctx.strokeStyle = "rgba(105, 18, 12, 0.9)";
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawRetina(ctx, size, type) {
  const c = size / 2;
  const radius = c * 0.92;
  const discX = c + 120;
  const discY = c - 8;

  ctx.fillStyle = "#05080F";
  ctx.fillRect(0, 0, size, size);
  if (type === "blurry") {
    ctx.filter = "blur(7px)";
  }

  const fundus = ctx.createRadialGradient(c - 10, c - 10, 20, c, c, radius);
  fundus.addColorStop(0, "#F08A3C");
  fundus.addColorStop(0.55, "#C4501F");
  fundus.addColorStop(1, "#2A0C05");
  ctx.fillStyle = fundus;
  ctx.beginPath();
  ctx.arc(c, c, radius, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(c, c, radius, 0, Math.PI * 2);
  ctx.clip();
  ctx.lineCap = "round";
  const vessels = [
    [[discX - 10, discY - 12], [discX - 60, discY - 120], [c - 120, c - 150], [c - 230, c - 60], 7],
    [[discX - 10, discY + 12], [discX - 60, discY + 130], [c - 120, c + 160], [c - 230, c + 70], 7],
    [[discX + 8, discY - 14], [discX + 40, discY - 80], [discX + 60, discY - 150], [discX + 70, discY - 210], 5],
    [[discX + 8, discY + 14], [discX + 45, discY + 90], [discX + 60, discY + 160], [discX + 65, discY + 220], 5]
  ];
  for (const v of vessels) {
    drawVessel(ctx, [v[0], v[1], v[2], v[3]], v[4]);
  }
  const disc = ctx.createRadialGradient(discX, discY, 4, discX, discY, 50);
  disc.addColorStop(0, "#FFF6D5");
  disc.addColorStop(1, "rgba(240, 150, 70, 0)");
  ctx.fillStyle = disc;
  ctx.beginPath();
  ctx.arc(discX, discY, 50, 0, Math.PI * 2);
  ctx.fill();

  if (type === "highrisk") {
    const rand = seededRandom(38);
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = i % 2 ? "rgba(95, 8, 8, 0.85)" : "rgba(255, 226, 120, 0.9)";
      ctx.beginPath();
      ctx.arc(c - 150 + rand() * 200, c - 100 + rand() * 200, 2 + rand() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  ctx.filter = "none";
}

function drawGradcam(ctx, size) {
  const c = size / 2;
  for (const [x, y, r] of [[c + 70, c - 120, 110], [c + 70, c + 15, 90]]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(200, 0, 0, 0.9)");
    g.addColorStop(0.35, "rgba(255, 220, 0, 0.75)");
    g.addColorStop(0.65, "rgba(0, 220, 255, 0.45)");
    g.addColorStop(1, "rgba(0, 0, 200, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function getFallbackImage(type) {
  const safeType = ["healthy", "blurry", "highrisk", "gradcam", "clinic"].includes(type) ? type : "healthy";
  if (fallbackCache[safeType]) {
    return fallbackCache[safeType];
  }
  const size = 600;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");

  if (safeType === "gradcam") {
    drawGradcam(ctx, size);
    fallbackCache[safeType] = canvas.toDataURL("image/png");
  } else if (safeType === "clinic") {
    ctx.fillStyle = "#E8F3F1";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#0A3A5A";
    ctx.font = "600 28px sans-serif";
    ctx.fillText("Eye screening clinic", 140, 300);
    fallbackCache[safeType] = canvas.toDataURL("image/jpeg", 0.85);
  } else {
    drawRetina(ctx, size, safeType);
    fallbackCache[safeType] = canvas.toDataURL("image/jpeg", 0.9);
  }
  return fallbackCache[safeType];
}

function fallbackTypeForStatus(status) {
  if (status === STATUS.HIGH) {
    return "highrisk";
  }
  if (status === STATUS.BLURRY) {
    return "blurry";
  }
  return "healthy";
}

function applyFallback(img) {
  img.src = getFallbackImage(img.dataset.fallback);
  img.classList.add("is-fallback");
}

function setImageWithFallback(img, src, fallbackType) {
  if (!img) {
    return;
  }
  img.dataset.fallback = fallbackType;
  img.classList.remove("is-fallback");
  if (img.zkFallbackHandler) {
    img.removeEventListener("error", img.zkFallbackHandler);
  }
  if (!src) {
    applyFallback(img);
    return;
  }
  img.zkFallbackHandler = () => applyFallback(img);
  img.addEventListener("error", img.zkFallbackHandler, { once: true });
  img.src = src;
}

function initImageFallbacks() {
  document.querySelectorAll("img[data-fallback]").forEach((img) => {
    const src = img.getAttribute("src");
    if (!src || (img.complete && img.naturalWidth === 0)) {
      applyFallback(img);
    } else {
      img.addEventListener("error", () => applyFallback(img), { once: true });
    }
  });
}


/* ---------------------------------------------------------------------
   7. STAFF LOGIN (client-side demo, same modal on every page)
   The password is checked for length only and is NEVER saved.
   --------------------------------------------------------------------- */
function getStaffSession() {
  const fromLocal = readJSON(STAFF_KEY, null);
  if (fromLocal) {
    return fromLocal;
  }
  try {
    const raw = sessionStorage.getItem(STAFF_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function nameFromEmail(email) {
  const first = email.split("@")[0].split(/[._-]/)[0] || "Staff";
  return first.charAt(0).toUpperCase() + first.slice(1);
}

function renderStaffPill() {
  const session = getStaffSession();
  const pill = document.getElementById("staffPill");
  const signedBox = document.getElementById("signedInBox");
  const form = document.getElementById("loginForm");

  if (pill) {
    const label = pill.querySelector("[data-staff-label]");
    pill.classList.toggle("is-signed-in", Boolean(session));
    if (label) {
      label.textContent = session ? session.name + " · " + session.roleShort : "Operator login";
    }
  }
  if (signedBox && form) {
    signedBox.hidden = !session;
    form.hidden = Boolean(session);
    const who = document.getElementById("signedInWho");
    if (who && session) {
      who.textContent = session.name + " (" + session.role + ") · " + session.email;
    }
  }
}

function initStaffLogin() {
  const form = document.getElementById("loginForm");
  const eye = document.getElementById("togglePassword");
  const signOut = document.getElementById("signOutBtn");

  if (eye) {
    eye.addEventListener("click", () => {
      const field = document.getElementById("loginPassword");
      const show = field.type === "password";
      field.type = show ? "text" : "password";
      eye.setAttribute("aria-label", show ? "Hide password" : "Show password");
      eye.querySelector(".bi").className = show ? "bi bi-eye-slash" : "bi bi-eye";
    });
  }

  if (form) {
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const email = form.loginEmail.value.trim().toLowerCase();
      const password = form.loginPassword.value;
      const role = form.loginRole.value;

      form.loginPassword.setCustomValidity(password.length >= 6 ? "" : "Use at least 6 characters.");
      if (!form.checkValidity()) {
        form.classList.add("was-validated");
        return;
      }

      const roleShort = {
        "PHC Nurse Operator": "PHC Operator",
        "Reviewing Ophthalmologist": "Ophthalmologist",
        "District Nodal Officer": "Nodal Officer"
      }[role] || role;

      const session = { email, role, roleShort, name: nameFromEmail(email), since: new Date().toISOString() };
      if (form.rememberMe.checked) {
        writeJSON(STAFF_KEY, session);
      } else {
        localStorage.removeItem(STAFF_KEY);
        sessionStorage.setItem(STAFF_KEY, JSON.stringify(session));
      }
      form.reset();
      form.classList.remove("was-validated");
      renderStaffPill();
      showToast("Signed in as " + session.name + " (" + roleShort + ")", "success");
      document.dispatchEvent(new CustomEvent("zk:staff-change"));
    });
  }

  if (signOut) {
    signOut.addEventListener("click", () => {
      localStorage.removeItem(STAFF_KEY);
      sessionStorage.removeItem(STAFF_KEY);
      renderStaffPill();
      showToast("Signed out.");
      document.dispatchEvent(new CustomEvent("zk:staff-change"));
    });
  }

  renderStaffPill();
}


/* ---------------------------------------------------------------------
   8. PAGE SETUP (runs on every page)
   --------------------------------------------------------------------- */
function highlightActiveNav() {
  const currentFile = window.location.pathname.split("/").pop() || "index.html";
  document.querySelectorAll(".site-header .nav-link").forEach((link) => {
    if (link.getAttribute("href") === currentFile) {
      link.classList.add("active");
      link.setAttribute("aria-current", "page");
    }
  });
}

function setFooterYear() {
  const el = document.getElementById("footerYear");
  if (el) {
    el.textContent = String(new Date().getFullYear());
  }
}

document.addEventListener("DOMContentLoaded", () => {
  highlightActiveNav();
  initImageFallbacks();
  setFooterYear();
  fillHistoryStats();
  initStaffLogin();
});
