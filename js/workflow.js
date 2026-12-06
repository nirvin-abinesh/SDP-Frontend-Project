/* =====================================================================
   Zekrom · js/workflow.js · District triage queue (Member 4)
   1. Registry table from zekromHistory
   2. Status filter buttons + live search (ID, name, village)
   3. Hospital capacity model (before AI vs with Zekrom)
   ===================================================================== */

const byId = (id) => document.getElementById(id);

let activeFilter = "ALL";


/* ---------- 1. Registry table ---------- */
function reviewCell(patient) {
  if (patient.status === STATUS.BLURRY) {
    return '<span class="sub">Retake at PHC</span>';
  }
  if (isAwaitingReview(patient)) {
    return '<span class="triage triage-pending"><i class="bi bi-hourglass-split" aria-hidden="true"></i>Awaiting</span>';
  }
  return escapeHTML(patient.doctorName) + '<span class="sub">' + escapeHTML(patient.doctorDecision || "") + "</span>";
}

function rowHTML(p) {
  const id = encodeURIComponent(p.patientID);
  return "<tr>" +
    '<td class="pid">' + escapeHTML(p.patientID) + '<span class="sub">' + escapeHTML(formatDate(p.screeningDate || p.timestamp)) + "</span></td>" +
    "<td><strong>" + escapeHTML(p.patientName) + '</strong><span class="sub">' + escapeHTML(p.age + " " + String(p.gender).charAt(0) + " · " + p.village) + "</span></td>" +
    "<td>" + escapeHTML(p.phcName) + "</td>" +
    '<td class="mono">' + escapeHTML(p.eyeSide) + "</td>" +
    '<td class="num">' + escapeHTML(p.quality) + "</td>" +
    '<td class="num">' + escapeHTML(displayRisk(p)) + "</td>" +
    "<td>" + icdrTagHTML(p) + "</td>" +
    "<td>" + statusPillHTML(p.status) + "</td>" +
    "<td>" + reviewCell(p) + "</td>" +
    '<td class="actions">' +
      '<a class="btn btn-outline-clinical btn-sm" href="result.html?id=' + id + '"><i class="bi bi-display" aria-hidden="true"></i> Inspect scan</a> ' +
      '<a class="btn btn-outline-clinical btn-sm" href="report.html?id=' + id + '"><i class="bi bi-file-earmark-text" aria-hidden="true"></i> View report</a>' +
    "</td>" +
    "</tr>";
}

// Does this patient match the search words? (String methods: trim, toLowerCase, includes)
function matchesSearch(patient, query = "") {
  const words = query.trim().toLowerCase();
  if (!words) {
    return true;
  }
  const haystack = [patient.patientID, patient.patientName, patient.village].join(" ").toLowerCase();
  return haystack.includes(words);
}

function renderRegistry() {
  const query = byId("queueSearch").value;
  const rows = getHistory()
    .filter((p) => activeFilter === "ALL" || p.status === activeFilter)
    .filter((p) => matchesSearch(p, query))
    .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));

  let html = "";
  for (const p of rows) {
    html += rowHTML(p);
  }
  byId("registryBody").innerHTML = html;
  byId("registryEmpty").hidden = rows.length > 0;
  byId("resultCount").textContent = rows.length + (rows.length === 1 ? " patient shown" : " patients shown");
}

function initFilters() {
  const buttons = document.querySelectorAll(".filter-btn");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      renderRegistry();
    });
  });
  byId("queueSearch").addEventListener("input", renderRegistry);
  byId("resetDemo").addEventListener("click", () => {
    resetDemoData();
    fillHistoryStats();
    renderRegistry();
    runModel();
  });
}


/* ---------- 3. Capacity model ----------
   A simple fluid-queue model, the same blocks we plan to build in
   MATLAB SimEvents: arrivals per day -> doctor reading -> report.     */
const MODEL = {
  doctorMinutesPerDay: 120,   // tele-reading time each ophthalmologist gives per day
  manualMinutes: 5,           // grading one photo set by eye, no AI
  highRiskMinutes: 4,         // reviewing a flagged case with the heatmap
  routineMinutes: 1,          // quick sign-off of an AI-routine case
  workDays: 30                // length of the simulated month
};

// Share of high-risk and blurry cases, taken from the live queue (kept in a sensible range)
function caseMix() {
  const stats = getHistoryStats();
  const total = Math.max(stats.total, 1);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  return {
    high: clamp(stats.high / total, 0.1, 0.5),
    blurry: clamp(stats.blurry / total, 0.05, 0.3)
  };
}

// Average days from photo to report over one month
const waitDays = (perDay = 0, capacity = 1) => {
  if (perDay <= capacity) {
    return 1;                                   // read the next working day
  }
  const backlog = (perDay - capacity) * MODEL.workDays;
  return 1 + backlog / (2 * capacity);
};

function formatDays(days) {
  return days <= 1 ? "1 day" : days.toFixed(1) + " days";
}

function setBar(id, percent) {
  byId(id).style.width = Math.min(100, Math.max(2, percent)).toFixed(0) + "%";   // set by JS, not inline HTML
}

function runModel() {
  const patients = Number(byId("simPatients").value);
  const doctors = Number(byId("simDoctors").value);
  const mix = caseMix();
  const minutesAvailable = doctors * MODEL.doctorMinutesPerDay;

  // Before AI: every photo is read by a doctor
  const capBefore = minutesAvailable / MODEL.manualMinutes;
  const hoursBefore = (patients * MODEL.manualMinutes) / 60;

  // With Zekrom: blurry photos are retaken at the PHC, routine ones get a quick sign-off
  const minutesPerPatient = mix.high * MODEL.highRiskMinutes + (1 - mix.high - mix.blurry) * MODEL.routineMinutes;
  const capAfter = minutesAvailable / minutesPerPatient;
  const hoursAfter = (patients * minutesPerPatient) / 60;

  const wBefore = waitDays(patients, capBefore);
  const wAfter = waitDays(patients, capAfter);
  const loadBefore = (hoursBefore * 60 / minutesAvailable) * 100;
  const loadAfter = (hoursAfter * 60 / minutesAvailable) * 100;
  const maxWait = Math.max(wBefore, wAfter, 2);

  byId("simPatientsOut").textContent = patients;
  byId("simDoctorsOut").textContent = doctors;

  byId("waitBefore").textContent = formatDays(wBefore);
  byId("waitAfter").textContent = formatDays(wAfter);
  setBar("waitBeforeBar", (wBefore / maxWait) * 100);
  setBar("waitAfterBar", (wAfter / maxWait) * 100);

  byId("loadBefore").textContent = loadBefore.toFixed(0) + "%";
  byId("loadAfter").textContent = loadAfter.toFixed(0) + "%";
  setBar("loadBeforeBar", loadBefore);
  setBar("loadAfterBar", loadAfter);

  byId("capBefore").textContent = "Can read about " + Math.floor(capBefore) + " patients a day · needs " + hoursBefore.toFixed(1) + " doctor-hours.";
  byId("capAfter").textContent = "Can read about " + Math.floor(capAfter) + " patients a day · needs " + hoursAfter.toFixed(1) + " doctor-hours.";

  const saved = hoursBefore - hoursAfter;
  byId("simSaving").innerHTML = '<i class="bi bi-clock-history" aria-hidden="true"></i> <strong>' + saved.toFixed(1) +
    " specialist hours saved per day</strong> (" + (saved * 6).toFixed(0) + " per 6-day week). " +
    (patients > capBefore && patients <= capAfter
      ? "Without AI this load builds a backlog; with triage it is cleared daily."
      : patients > capAfter
        ? "Even with triage this load needs another ophthalmologist."
        : "Both set-ups keep up; AI frees doctor time for clinic patients.");

  byId("simAssumptions").innerHTML = [
    "Each ophthalmologist gives " + MODEL.doctorMinutesPerDay + " minutes a day to tele-reading.",
    "Without AI: " + MODEL.manualMinutes + " minutes to grade each patient.",
    "With AI: " + MODEL.highRiskMinutes + " min for a high-risk case, " + MODEL.routineMinutes + " min to sign off a routine one, 0 min for a blurry photo (retaken at PHC).",
    "Case mix from your queue: " + Math.round(mix.high * 100) + "% high risk, " + Math.round(mix.blurry * 100) + "% blurry.",
    "Wait = 1 day if doctors keep up; otherwise the 30-day backlog adds to the average wait."
  ].map((t) => "<li>" + escapeHTML(t) + "</li>").join("");
}

["simPatients", "simDoctors"].forEach((id) => byId(id).addEventListener("input", runModel));


/* ---------- Start ---------- */
const startQuery = getQueryParam("q");
if (startQuery) {
  byId("queueSearch").value = startQuery;
}
initFilters();
renderRegistry();
runModel();
