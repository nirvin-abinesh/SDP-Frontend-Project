/* =====================================================================
   Zekrom · js/report.js · Printable A4 report (Member 4)
   1. Load the patient from ?id=... or zekromCurrentPatient
   2. Build the clinical summary table (rowspan + colspan)
   3. Image, referral box, signatures
   4. Three advice tabs; open the patient's preferred language
   5. Voice advice: <audio> file + Web Speech "Read aloud"
   6. Print / Save as PDF
   ===================================================================== */

const el = (id) => document.getElementById(id);

let patient = null;


/* ---------- 1. Which patient? ---------- */
function loadPatient() {
  const id = getQueryParam("id");
  if (id) {
    const found = findPatientById(id);
    if (found) {
      return found;
    }
    showToast("Patient " + id + " was not found.", "warning");
  }
  const current = getCurrentPatient();
  // Prefer the saved history copy (it has the doctor's sign-off)
  return current ? (findPatientById(current.patientID) || current) : null;
}

function fillPicker(currentId) {
  const picker = el("patientPicker");
  picker.innerHTML = '<option value="">Choose a patient…</option>';
  for (const p of getHistory()) {
    const opt = document.createElement("option");
    opt.value = p.patientID;
    opt.textContent = p.patientID + " · " + p.patientName;
    opt.selected = p.patientID === currentId;
    picker.appendChild(opt);
  }
  picker.addEventListener("change", () => {
    if (picker.value) {
      window.location.href = "report.html?id=" + encodeURIComponent(picker.value);
    }
  });
}


/* ---------- 2. Clinical summary table ---------- */
const kv = (label, value, span = 1) =>
  '<th scope="row" class="k">' + label + "</th><td" + (span > 1 ? ' colspan="' + span + '"' : "") + ">" + value + "</td>";

const tick = (on) => (on ? '<i class="bi bi-check-square" aria-hidden="true"></i> Photographed' : '<span class="text-muted-2">—</span>');

function renderSummaryTable() {
  const p = patient;
  const aiGrade = getICDRGrade(p.riskScore, p.status);
  const finalGrade = getFinalGrade(p);
  const signed = Boolean(String(p.doctorName || "").trim());
  const symptoms = (p.symptoms || []).filter((s) => s !== "None");
  const eyes = { OD: p.eyeSide === "OD" || p.eyeSide === "OU", OS: p.eyeSide === "OS" || p.eyeSide === "OU" };
  const hba1c = p.hba1c ? p.hba1c + " %" + (p.hba1cDate ? " (" + formatDate(p.hba1cDate) + ")" : "") : "Not recorded";
  let message = escapeHTML(getStatusMessage(p.status));
  if (p.status === STATUS.HIGH) {
    message += " · " + escapeHTML(HEATMAP_MESSAGE);
  }

  el("summaryBody").innerHTML =
    // Patient: 3 rows grouped with rowspan
    '<tr><th scope="rowgroup" rowspan="3">Patient</th>' + kv("Name", "<strong>" + escapeHTML(p.patientName) + "</strong>") + kv("Patient ID", '<span class="mono">' + escapeHTML(p.patientID) + "</span>") + "</tr>" +
    "<tr>" + kv("Age / sex", escapeHTML(p.age + " years / " + p.gender)) + kv("Mobile", '<span class="mono">' + escapeHTML(p.mobile) + "</span>") + "</tr>" +
    "<tr>" + kv("Village · PHC", escapeHTML(p.village + " · " + p.phcName + ", " + (p.district || "Coimbatore") + " district"), 3) + "</tr>" +

    // Diabetes: 2 rows
    '<tr><th scope="rowgroup" rowspan="2">Diabetes</th>' + kv("Type", escapeHTML(p.diabetesType)) + kv("Duration", escapeHTML(p.diabetesYears + " years")) + "</tr>" +
    "<tr>" + kv("Fasting sugar", '<span class="mono">' + escapeHTML(p.bloodSugar) + " mg/dL</span>") + kv("HbA1c", escapeHTML(hba1c)) + "</tr>" +

    // Ocular: OD / OS / OU columns
    '<tr><th scope="rowgroup" rowspan="2">Ocular</th><th scope="row" class="k">Eye</th>' +
    "<td><strong>OD</strong> right · " + tick(eyes.OD) + "</td><td><strong>OS</strong> left · " + tick(eyes.OS) + "</td>" +
    "<td><strong>OU</strong> · " + (p.eyeSide === "OU" ? "Both eyes" : "Single eye") + "</td></tr>" +
    "<tr>" + kv("Symptoms", escapeHTML(symptoms.length ? symptoms.join(", ") : "None reported"), 3) + "</tr>" +

    // AI diagnostic output: 3 rows
    '<tr><th scope="rowgroup" rowspan="3">AI output</th>' + kv("Image quality", '<span class="mono">' + escapeHTML(p.quality) + " / 100</span>") + kv("AI risk score", '<span class="mono">' + escapeHTML(displayRisk(p)) + (p.status === STATUS.BLURRY ? "" : " / 100") + "</span>") + "</tr>" +
    "<tr>" + kv("Triage", statusPillHTML(p.status)) + kv("ICDR grade", escapeHTML("AI " + aiGrade.short + " · " + (signed ? "Doctor " + finalGrade.short + " (" + finalGrade.label + ")" : "awaiting doctor"))) + "</tr>" +
    "<tr>" + kv("Result", message, 3) + "</tr>";
}


/* ---------- 3. Masthead, image, referral, signatures ---------- */
function renderSheet() {
  const p = patient;
  el("mastSub").textContent = "Coimbatore District Diabetic Eye Screening · " + p.phcName;
  el("mastMeta").innerHTML = "Report " + escapeHTML(p.patientID) + "<br>Screened " + escapeHTML(formatDate(p.screeningDate || p.timestamp)) +
    "<br>Printed " + escapeHTML(formatDate(new Date().toISOString()));

  const fb = fallbackTypeForStatus(p.status);
  setImageWithFallback(el("reportImg"), p.imagePath || SAMPLE_IMAGES[fb], fb);
  const showHeat = p.status === STATUS.HIGH;
  el("reportHeat").hidden = !showHeat;
  if (showHeat) {
    setImageWithFallback(el("reportHeat"), SAMPLE_IMAGES.gradcam, "gradcam");
  }
  el("reportImgCap").textContent = eyeSideLabel(p.eyeSide) + " · IQA " + p.quality + (showHeat ? " · Grad-CAM overlay" : "");

  const signed = Boolean(String(p.doctorName || "").trim());
  const box = el("referralBox");
  box.classList.toggle("is-urgent", p.status === STATUS.HIGH);
  if (signed || p.status === STATUS.BLURRY) {
    box.innerHTML =
      "<h4>" + (p.status === STATUS.HIGH ? '<i class="bi bi-exclamation-triangle-fill" aria-hidden="true"></i> ' : "") + "Doctor referral</h4>" +
      '<dl class="kv mb-0">' +
      "<dt>Decision</dt><dd>" + escapeHTML(p.doctorDecision || "Retake photo") + "</dd>" +
      "<dt>Referred to</dt><dd>" + escapeHTML(p.referredHospital || "Same PHC (retake)") + "</dd>" +
      "<dt>Follow-up date</dt><dd><strong>" + escapeHTML(formatDate(p.followUpDate)) + "</strong></dd>" +
      "<dt>Reviewed by</dt><dd>" + escapeHTML(p.doctorName || "PHC medical officer") + "</dd>" +
      "<dt>Notes</dt><dd>" + escapeHTML(p.doctorNotes || "—") + "</dd>" +
      "</dl>";
  } else {
    box.innerHTML = "<h4>Doctor referral</h4><p class=\"mb-2\">Awaiting review by the ophthalmologist.</p>" +
      '<a class="btn btn-outline-clinical btn-sm no-print" href="result.html?id=' + encodeURIComponent(p.patientID) + '">Open viewer to sign off</a>';
  }

  el("signOperator").textContent = p.operatorName || "";
  el("signDoctor").textContent = p.doctorName || "";
  el("backToViewer").href = "result.html?id=" + encodeURIComponent(p.patientID);
  el("reportFoot").textContent = "Zekrom academic prototype (SIH26038, Team Zekrom, SKCET). AI scores in this demo are simulated and the heatmap is illustrative. " +
    "This report supports, and does not replace, an eye examination by a qualified ophthalmologist.";
}


/* ---------- 4. Advice in three languages ---------- */
function adviceDoctor(p) {
  const finalGrade = getFinalGrade(p);
  const aiGrade = getICDRGrade(p.riskScore, p.status);
  return "<p><strong>Clinical summary.</strong> " + escapeHTML(p.age + "-year-old " + p.gender.toLowerCase() + ", " + p.diabetesType + " diabetes for " + p.diabetesYears +
    " years, FBS " + p.bloodSugar + " mg/dL" + (p.hba1c ? ", HbA1c " + p.hba1c + "%" : "") + ".") + "</p>" +
    "<ul>" +
    "<li>Fundus photo " + escapeHTML(eyeSideLabel(p.eyeSide)) + ", image quality " + escapeHTML(p.quality) + "/100.</li>" +
    "<li>AI risk " + escapeHTML(displayRisk(p)) + " → " + escapeHTML(p.status) + "; AI-suggested " + escapeHTML(aiGrade.short) + ".</li>" +
    "<li>Confirmed grade: " + escapeHTML(String(p.doctorName || "").trim() ? finalGrade.short + " · " + finalGrade.label : "pending review") + ".</li>" +
    "<li>Plan: " + escapeHTML((p.doctorDecision || "pending") + (p.referredHospital ? " · " + p.referredHospital : "") + (p.followUpDate ? " · follow-up " + formatDate(p.followUpDate) : "")) + ".</li>" +
    "</ul>" +
    (p.doctorNotes ? "<p><strong>Notes:</strong> " + escapeHTML(p.doctorNotes) + "</p>" : "") +
    (p.observations ? "<p><strong>PHC observations:</strong> " + escapeHTML(p.observations) + "</p>" : "");
}

function adviceEnglish(p) {
  const date = formatDate(p.followUpDate);
  let lead;
  if (p.status === STATUS.HIGH) {
    lead = "<p><strong>Your eye photo shows signs of diabetes damage at the back of the eye.</strong> Please go to " +
      escapeHTML(p.referredHospital || "Coimbatore Medical College Hospital") + " on <strong>" + escapeHTML(date) +
      "</strong>. Take this report and your medicine list with you.</p>";
  } else if (p.status === STATUS.BLURRY) {
    lead = "<p><strong>Your eye photo was not clear, so it could not be checked.</strong> Please come back to " +
      escapeHTML(p.phcName) + " on <strong>" + escapeHTML(date) + "</strong> for a new photo. Eye drops may be used to widen the pupil.</p>";
  } else {
    lead = "<p><strong>No sign of diabetes damage was found in your eye photo today.</strong> Please get your eyes checked again in one year" +
      (p.followUpDate ? " (around <strong>" + escapeHTML(date) + "</strong>)" : "") + ".</p>";
  }
  return lead +
    "<ul>" +
    "<li>Keep your blood sugar under control. Take your diabetes medicines on time.</li>" +
    "<li>Check your blood pressure and cholesterol.</li>" +
    "<li>Do not smoke.</li>" +
    "<li>If your vision suddenly becomes blurred or you see dark spots, go to the hospital the same day.</li>" +
    "</ul>";
}

function adviceTamil(p) {
  const date = p.followUpDate ? new Date(p.followUpDate).toLocaleDateString("ta-IN", { day: "numeric", month: "long", year: "numeric" }) : "";
  let lead;
  if (p.status === STATUS.HIGH) {
    lead = "<p><strong>உங்கள் கண் படத்தில் நீரிழிவு நோயால் கண்ணின் பின்பகுதி பாதிக்கப்பட்டதற்கான அறிகுறிகள் தெரிகின்றன.</strong> " +
      "<strong>" + escapeHTML(date) + "</strong> அன்று " + escapeHTML(p.referredHospital || "கோவை அரசு மருத்துவக் கல்லூரி மருத்துவமனை") +
      "-க்குச் செல்லுங்கள். இந்த அறிக்கையையும் உங்கள் மருந்துச் சீட்டையும் கொண்டு செல்லுங்கள்.</p>";
  } else if (p.status === STATUS.BLURRY) {
    lead = "<p><strong>உங்கள் கண் படம் தெளிவாக இல்லை, அதனால் பரிசோதிக்க முடியவில்லை.</strong> " +
      "<strong>" + escapeHTML(date) + "</strong> அன்று மீண்டும் படம் எடுக்க " + escapeHTML(p.phcName) + "-க்கு வாருங்கள்.</p>";
  } else {
    lead = "<p><strong>இன்றைய கண் படத்தில் நீரிழிவு பாதிப்புக்கான அறிகுறி எதுவும் இல்லை.</strong> " +
      "ஓராண்டு கழித்து மீண்டும் கண் பரிசோதனை செய்து கொள்ளுங்கள்" + (date ? " (" + escapeHTML(date) + ")" : "") + ".</p>";
  }
  return lead +
    "<ul>" +
    "<li>இரத்தச் சர்க்கரையைக் கட்டுப்பாட்டில் வைத்திருங்கள். மருந்துகளை நேரத்திற்கு எடுத்துக் கொள்ளுங்கள்.</li>" +
    "<li>இரத்த அழுத்தத்தையும் கொலஸ்ட்ராலையும் பரிசோதித்துக் கொள்ளுங்கள்.</li>" +
    "<li>புகை பிடிக்க வேண்டாம்.</li>" +
    "<li>பார்வை திடீரென மங்கினாலோ, கருப்புப் புள்ளிகள் தெரிந்தாலோ அன்றே மருத்துவமனைக்குச் செல்லுங்கள்.</li>" +
    "</ul>";
}

function renderAdvice() {
  // Headings that appear only on paper, where the tabs are hidden
  const printTitle = (text) => '<p class="small-caps print-only mb-1">' + text + "</p>";
  el("pane-doctor").innerHTML = printTitle("Doctor clinical summary") + adviceDoctor(patient);
  el("pane-english").innerHTML = printTitle("Patient advice · English") + adviceEnglish(patient);
  el("pane-tamil").innerHTML = printTitle("நோயாளிக்கான ஆலோசனை · Tamil") + adviceTamil(patient);

  // Open the tab that matches the patient's preferred language
  const lang = String(patient.preferredLanguage || "English").trim().toUpperCase();
  const tabId = lang === "TAMIL" || lang === "BOTH" ? "tab-tamil" : "tab-english";
  bootstrap.Tab.getOrCreateInstance(el(tabId)).show();
  setAudioFor(tabId);
}


/* ---------- 5. Voice advice ---------- */
function setAudioFor(tabId) {
  const tamil = tabId === "tab-tamil";
  const file = tamil ? "assets/media/advisory-ta.mp3" : "assets/media/advisory-en.mp3";
  const audio = el("adviceAudio");
  if (el("adviceSource").getAttribute("src") !== file) {
    el("adviceSource").setAttribute("src", file);
    audio.load();
  }
  el("audioNote").textContent = tamil ? "Tamil recording (general advice)" : "English recording (general advice)";
  el("readAloudBtn").dataset.lang = tamil ? "ta-IN" : "en-IN";
}

document.querySelectorAll('.lang-tabs button[data-bs-toggle="tab"]').forEach((btn) => {
  btn.addEventListener("shown.bs.tab", () => {
    stopSpeaking();
    setAudioFor(btn.id);
  });
});

function stopSpeaking() {
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
  }
  el("readAloudBtn").querySelector("span").textContent = "Read aloud";
}

el("readAloudBtn").addEventListener("click", () => {
  if (!("speechSynthesis" in window)) {
    showToast("This browser cannot read text aloud. Use the audio player.", "warning");
    return;
  }
  if (window.speechSynthesis.speaking) {
    stopSpeaking();
    return;
  }
  const pane = document.querySelector(".tab-pane.active");
  const lang = el("readAloudBtn").dataset.lang || "en-IN";
  const utter = new SpeechSynthesisUtterance(pane.innerText);
  utter.lang = lang;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));
  if (voice) {
    utter.voice = voice;
  } else if (lang === "ta-IN") {
    showToast("No Tamil voice on this computer. Playing the recorded Tamil advice instead.", "info");
    el("adviceAudio").play();
    return;
  }
  utter.onend = stopSpeaking;
  window.speechSynthesis.speak(utter);
  el("readAloudBtn").querySelector("span").textContent = "Stop";
});


/* ---------- 6. Print ---------- */
el("printBtn").addEventListener("click", () => {
  stopSpeaking();
  window.print();
});


/* ---------- Start ---------- */
patient = loadPatient();
fillPicker(patient ? patient.patientID : "");

if (!patient) {
  el("noPatient").hidden = false;
  el("printBtn").disabled = true;
} else {
  el("reportSheet").hidden = false;
  document.title = patient.patientID + " · Report · Zekrom";
  renderSummaryTable();
  renderSheet();
  renderAdvice();
}
