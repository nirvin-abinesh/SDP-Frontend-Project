/* =====================================================================
   Zekrom · js/result.js · Ophthalmologist viewer + sign-off (Member 3)
   1. Load the patient from ?id=... or from zekromCurrentPatient
   2. Quality >= 50 -> 1.5 s "MATLAB AI" scan, then show the result
   3. Three branches: BLURRY / ROUTINE / HIGH RISK
   4. PACS controls: overlay on/off, opacity, zoom 1x/1.5x, split view
   5. Doctor form saves to BOTH localStorage keys and opens the report
   ===================================================================== */

const $ = (id) => document.getElementById(id);

const app = $("resultApp");
const doctorForm = $("doctorForm");
const heatImg = $("heatImg");

let patient = null;


/* ---------- 1. Which patient? ---------- */
function loadPatient() {
  const id = getQueryParam("id");
  if (id) {
    const fromHistory = findPatientById(id);
    if (fromHistory) {
      saveCurrentPatient(fromHistory);   // keep the "current" key in step
      return fromHistory;
    }
    showToast("Patient " + id + " was not found. Showing the last patient instead.", "warning");
  }
  return getCurrentPatient();
}

function fillPicker(currentId) {
  const picker = $("patientPicker");
  picker.innerHTML = '<option value="">Choose from queue…</option>';
  for (const p of getHistory()) {
    const opt = document.createElement("option");
    opt.value = p.patientID;
    opt.textContent = p.patientID + " · " + p.patientName + " · " + p.status;
    opt.selected = p.patientID === currentId;
    picker.appendChild(opt);
  }
  picker.addEventListener("change", () => {
    if (picker.value) {
      window.location.href = "result.html?id=" + encodeURIComponent(picker.value);
    }
  });
}


/* ---------- 2. Summary strip + images ---------- */
function renderSummary() {
  const rows = [
    ["Patient ID", '<span class="mono">' + escapeHTML(patient.patientID) + "</span>"],
    ["Name", escapeHTML(patient.patientName)],
    ["Age / sex", escapeHTML(patient.age + " / " + patient.gender)],
    ["PHC", escapeHTML(patient.phcName)],
    ["Eye", escapeHTML(eyeSideLabel(patient.eyeSide))],
    ["Diabetes", escapeHTML(patient.diabetesType + ", " + patient.diabetesYears + " yrs")],
    ["FBS", '<span class="mono">' + escapeHTML(patient.bloodSugar) + " mg/dL</span>"],
    ["Screened", escapeHTML(formatDateTime(patient.timestamp))]
  ];
  $("summaryStrip").innerHTML = rows.map(([k, v]) => "<div><dt>" + k + "</dt><dd>" + v + "</dd></div>").join("");
}

function renderImages() {
  const fb = fallbackTypeForStatus(patient.status);
  const src = patient.imagePath || SAMPLE_IMAGES[fb];
  setImageWithFallback($("fundusImg"), src, fb);
  setImageWithFallback($("fundusRaw"), src, fb);
  $("fundusImg").classList.toggle("is-soft", patient.status === STATUS.BLURRY);

  $("pacsId").textContent = patient.patientID + " · " + patient.eyeSide;
  $("pacsMeta").textContent = patient.phcName + " · " + formatDate(patient.screeningDate || patient.timestamp);
  $("hudTR").innerHTML = escapeHTML(patient.eyeSide) + "<br>" + escapeHTML(patient.age + "Y " + patient.gender.charAt(0));
  $("hudBL").innerHTML = "IQA " + escapeHTML(patient.quality) + "/100";
  $("hudBR").innerHTML = "RISK " + escapeHTML(displayRisk(patient));
}


/* ---------- 3. Heatmap controls ---------- */
function setHeatEnabled(enabled) {
  ["heatToggle", "heatOpacity", "modeSplit", "modeOverlay"].forEach((id) => {
    $(id).disabled = !enabled;
  });
  heatImg.hidden = !enabled;
  $("heatStatus").textContent = enabled ? "GRAD-CAM ON" : "NO HEATMAP";
  if (!enabled) {
    $("modeOverlay").checked = true;
    applyViewMode();
  }
}

function applyOpacity() {
  const value = Number($("heatOpacity").value);
  heatImg.style.opacity = String(value / 100);   // JS sets style; no inline CSS in HTML
  $("opacityOut").textContent = value + "%";
}

function applyToggle() {
  const on = $("heatToggle").checked;
  heatImg.classList.toggle("is-off", !on);
  $("heatStatus").textContent = on ? "GRAD-CAM ON" : "GRAD-CAM HIDDEN";
}

function applyZoom() {
  const zoomed = $("zoom15").checked;
  document.querySelectorAll(".pacs-view").forEach((view) => view.classList.toggle("is-zoomed", zoomed));
}

function applyViewMode() {
  const split = $("modeSplit").checked;
  $("pacsStage").classList.toggle("is-split", split);
  $("viewRaw").hidden = !split;
  $("viewMainCap").textContent = split ? "GRAD-CAM" : "OVERLAY";
}

$("heatOpacity").addEventListener("input", applyOpacity);
$("heatToggle").addEventListener("change", applyToggle);
document.querySelectorAll('input[name="zoom"]').forEach((r) => r.addEventListener("change", applyZoom));
document.querySelectorAll('input[name="viewMode"]').forEach((r) => r.addEventListener("change", applyViewMode));


/* ---------- 4. The three result branches ---------- */
function renderFindings() {
  const status = patient.status;
  const grade = getICDRGrade(patient.riskScore, status);
  const banner = $("resultBanner");
  const guidance = $("guidance");

  $("findBadge").innerHTML = statusPillHTML(status);
  $("mQuality").textContent = patient.quality + "/100";
  $("mRisk").textContent = displayRisk(patient);
  $("mGrade").textContent = grade.short;
  $("reportLink").href = "report.html?id=" + encodeURIComponent(patient.patientID);
  banner.className = "result-banner";

  if (status === STATUS.BLURRY) {
    banner.classList.add("banner-blurry");
    $("bannerIcon").className = "bi bi-camera-fill";
    $("bannerTitle").textContent = "BLURRY — AI not run";
    $("bannerText").textContent = getStatusMessage(status);
    $("pacsNote").textContent = "Image quality " + patient.quality + " is below " + QUALITY_CUTOFF + ". The AI test was stopped.";
    guidance.innerHTML = '<ul class="mb-0"><li>Dilate the pupil if allowed, clean the lens, dim the room.</li>' +
      "<li>Retake the photo today. If it is still ungradable, refer for slit-lamp examination.</li></ul>";
    $("retakeBtn").hidden = false;
    $("retakeBtn").href = "screening.html?retake=" + encodeURIComponent(patient.patientID);
    setHeatEnabled(false);
  } else if (status === STATUS.HIGH) {
    banner.classList.add("banner-high");
    $("bannerIcon").className = "bi bi-exclamation-triangle-fill";
    $("bannerTitle").textContent = getStatusMessage(status);
    $("bannerText").textContent = HEATMAP_MESSAGE + ". AI suggests " + grade.short + " · " + grade.label + ".";
    const isSample = (patient.imagePath || "").startsWith("assets/");
    $("pacsNote").textContent = HEATMAP_MESSAGE + (isSample
      ? ". Red areas sit over the exudate cluster and the bleed beside the fovea."
      : ". For uploaded photos this prototype shows an illustrative heatmap; the real map comes from MATLAB gradCAM.");
    guidance.innerHTML = '<p class="small-caps mb-1">ICDR 3 / 4 · urgent pathway</p><ul class="mb-0">' +
      "<li>Confirm the grade below (look for the 4-2-1 signs or new vessels).</li>" +
      "<li>Refer to Coimbatore Medical College Hospital or Aravind Eye Hospital.</li>" +
      "<li>ICO guidance: severe NPDR seen within 3 months, proliferative DR within 1 month.</li>" +
      "<li>Sudden vision loss or new floaters: same-day referral.</li></ul>";
    $("retakeBtn").hidden = true;
    setHeatEnabled(true);
    applyToggle();
  } else {
    banner.classList.add("banner-routine");
    $("bannerIcon").className = "bi bi-check-circle-fill";
    $("bannerTitle").textContent = "ROUTINE";
    $("bannerText").textContent = getStatusMessage(status) + ".";
    $("pacsNote").textContent = getStatusMessage(status) + ". Risk " + patient.riskScore + " is below " + RISK_CUTOFF + ".";
    guidance.innerHTML = '<ul class="mb-0"><li>Re-screen in 12 months.</li>' +
      "<li>Keep blood sugar, blood pressure and cholesterol under control.</li>" +
      "<li>Come back earlier if vision changes.</li></ul>";
    $("retakeBtn").hidden = true;
    setHeatEnabled(false);
  }

  $("waitText").hidden = true;
  $("findingsBody").hidden = false;
}

function runScanThenShow() {
  if (patient.status === STATUS.BLURRY) {
    renderFindings();          // no AI on a blurry photo, so no scan
    return;
  }
  const overlay = $("scanOverlay");
  heatImg.hidden = true;
  $("scanText").textContent = SCAN_MESSAGE;
  overlay.hidden = false;
  setTimeout(() => {
    overlay.hidden = true;
    renderFindings();
  }, SCAN_DURATION_MS);
}


/* ---------- 5. Doctor sign-off ---------- */
function suggestedFollowUp(status) {
  if (status === STATUS.HIGH) return addDaysISO(14);
  if (status === STATUS.BLURRY) return addDaysISO(7);
  return addDaysISO(365);
}

function fillDoctorForm() {
  const session = getStaffSession();
  const f = doctorForm;
  f.followUpDate.min = todayISO();

  f.doctorName.value = patient.doctorName || (session && session.roleShort === "Ophthalmologist" ? "Dr. " + session.name : "");
  f.icdrConfirmed.value = patient.icdrConfirmed !== undefined && patient.icdrConfirmed !== null ? String(patient.icdrConfirmed) : "";
  if (!f.icdrConfirmed.value) {
    const g = getICDRGrade(patient.riskScore, patient.status);
    f.icdrConfirmed.value = g.stage === null ? "U" : String(g.stage);
  }

  const defaults = {
    "HIGH RISK": ["Urgent referral", "Coimbatore Medical College Hospital"],
    "ROUTINE": ["Routine annual screening", "Not required"],
    "BLURRY": ["Retake photo", "Not required"]
  }[patient.status];

  f.doctorDecision.value = patient.doctorDecision || defaults[0];
  f.referredHospital.value = patient.referredHospital || defaults[1];
  const saved = patient.followUpDate;
  f.followUpDate.value = saved && saved >= todayISO() ? saved : suggestedFollowUp(patient.status);
  f.doctorNotes.value = patient.doctorNotes || "";
}

doctorForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const f = doctorForm;
  f.followUpDate.setCustomValidity(f.followUpDate.value >= todayISO() ? "" : "Today or later");
  f.doctorNotes.setCustomValidity(f.doctorNotes.value.trim().length >= 10 ? "" : "Too short");

  if (!f.checkValidity()) {
    f.classList.add("was-validated");
    const bad = f.querySelector(":invalid");
    if (bad) bad.focus();
    return;
  }

  const updated = {
    ...patient,
    doctorName: f.doctorName.value.trim(),
    icdrConfirmed: f.icdrConfirmed.value === "U" ? "U" : Number(f.icdrConfirmed.value),
    doctorDecision: f.doctorDecision.value,
    referredHospital: f.referredHospital.value.trim(),
    followUpDate: f.followUpDate.value,
    doctorNotes: f.doctorNotes.value.trim(),
    signedAt: new Date().toISOString()
  };

  if (saveCurrentPatient(updated) && upsertHistory(updated)) {
    showToast("Signed off. Opening the report…", "success");
    setTimeout(() => {
      window.location.href = "report.html?id=" + encodeURIComponent(updated.patientID);
    }, 500);
  }
});


/* ---------- Start ---------- */
patient = loadPatient();
fillPicker(patient ? patient.patientID : "");

if (!patient) {
  $("noPatient").hidden = false;
} else {
  app.hidden = false;
  document.title = patient.patientID + " · AI Result · Zekrom";
  renderSummary();
  renderImages();
  applyOpacity();
  fillDoctorForm();
  runScanThenShow();
}
