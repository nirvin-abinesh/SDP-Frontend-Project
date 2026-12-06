/* =====================================================================
   Zekrom · js/screening.js · PHC operator intake (Member 2)
   - auto date/time, patient ID, operator from login
   - live FileReader preview (photo shrunk to 900 px so localStorage fits)
   - quality / risk slider <-> number box sync + live expected result
   - 3 demo presets (Blurry 38, Routine 78/22, High Risk 84/88)
   - HTML5 + custom validation, then save and open result.html
   ===================================================================== */

const form = document.getElementById("intakeForm");
const fileInput = document.getElementById("fundusFile");
const fileDrop = document.getElementById("fileDrop");
const fileError = document.getElementById("fileError");
const previewFigure = document.getElementById("previewFigure");
const previewImg = document.getElementById("previewImg");
const previewCaption = document.getElementById("previewCaption");

const MAX_FILE_MB = 10;
const MAX_SIDE_PX = 900;

// What will be saved as imagePath (a data URL from upload, or a sample asset)
let chosenImage = "";

// True while a demo preset is filling the form, so the reset handler leaves it alone
let fillingPreset = false;


/* ---------- 1. Presets: realistic new patients for the demo ---------- */
const PRESETS = {
  blurry: {
    patientName: "Ponnusamy Chinnasamy", age: 71, gender: "Male", mobile: "9000000201", village: "Vadachithur",
    phcName: "Kinathukadavu PHC", operatorName: "Senthil M. (Health Worker)", preferredLanguage: "Tamil", diabetesType: "Type 2", diabetesYears: 20,
    bloodSugar: 198, hba1c: 9.1, eyeSide: "OD", symptoms: ["Blurred vision"],
    quality: 38, riskScore: 0, image: SAMPLE_IMAGES.blurry,
    observations: "Small pupil, lens looks cloudy. Patient could not hold fixation."
  },
  routine: {
    patientName: "Meenakshi Balasubramaniam", age: 46, gender: "Female", mobile: "9000000202", village: "Karumathampatti",
    phcName: "Sulur PHC", operatorName: "Malathi S. (ANM)", preferredLanguage: "English", diabetesType: "Type 2", diabetesYears: 3,
    bloodSugar: 128, hba1c: 6.9, eyeSide: "OU", symptoms: ["None"],
    quality: 78, riskScore: 22, image: SAMPLE_IMAGES.healthy,
    observations: ""
  },
  high: {
    patientName: "Subramani Karuppusamy", age: 59, gender: "Male", mobile: "9000000203", village: "Karamadai",
    phcName: "Mettupalayam PHC", operatorName: "Prabhu N. (Health Worker)", preferredLanguage: "Tamil", diabetesType: "Type 2", diabetesYears: 14,
    bloodSugar: 236, hba1c: 10.4, eyeSide: "OS", symptoms: ["Blurred vision", "Difficulty reading"],
    quality: 84, riskScore: 88, image: SAMPLE_IMAGES.highrisk,
    observations: "Reading vision poor for 2 months. Not on regular follow-up."
  }
};


/* ---------- 2. Small helpers ---------- */
function setRadio(name, value) {
  for (const radio of form.querySelectorAll('input[name="' + name + '"]')) {
    radio.checked = radio.value === value;
  }
}

function getRadio(name) {
  const checked = form.querySelector('input[name="' + name + '"]:checked');
  return checked ? checked.value : "";
}

function setSymptoms(list = []) {
  form.querySelectorAll('input[name="symptoms"]').forEach((box) => {
    box.checked = list.includes(box.value);
  });
  checkUrgentSymptom();
}

function getSymptoms() {
  return Array.from(form.querySelectorAll('input[name="symptoms"]:checked')).map((box) => box.value);
}

function showPreview(src, caption) {
  setImageWithFallback(previewImg, src, "healthy");
  previewCaption.textContent = caption;
  previewFigure.hidden = false;
  fileError.hidden = true;
}

function updateClock() {
  const now = new Date();
  document.getElementById("screeningTime").value =
    now.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true });
}

function fillOperatorFromLogin() {
  const session = getStaffSession();
  const label = document.getElementById("operatorSession");
  if (session) {
    label.textContent = session.name + " · " + session.role;
    const field = form.operatorName;
    if (!field.value.trim()) {
      field.value = session.name + " (" + session.roleShort + ")";
    }
  } else {
    label.textContent = "Not signed in. You can still screen in demo mode.";
  }
}


/* ---------- 3. Slider <-> number sync and live expected result ---------- */
function syncPair(rangeId, numberId) {
  const range = document.getElementById(rangeId);
  const number = document.getElementById(numberId);

  range.addEventListener("input", () => {
    number.value = range.value;
    updatePrediction();
  });

  number.addEventListener("input", () => {
    let value = Math.round(Number(number.value));
    if (Number.isNaN(value)) {
      return;
    }
    value = Math.min(100, Math.max(0, value));
    range.value = String(value);
    updatePrediction();
  });

  number.addEventListener("change", () => {
    number.value = range.value; // tidy up typed values like 140 or -3
  });
}

function setScores(quality, risk) {
  form.quality.value = quality;
  document.getElementById("qualityRange").value = quality;
  form.riskScore.value = risk;
  document.getElementById("riskRange").value = risk;
  updatePrediction();
}

function updatePrediction() {
  const status = classifyScreening(form.quality.value, form.riskScore.value);
  document.getElementById("predictBadge").innerHTML = statusPillHTML(status);
  const text = status === STATUS.BLURRY
    ? getStatusMessage(status) + " · the AI will not run."
    : getStatusMessage(status) + " · " + getICDRGrade(Number(form.riskScore.value), status).short + " suggested.";
  document.getElementById("predictText").textContent = text;

  // The risk score is meaningless for a blurry photo, so grey it out
  const blocked = status === STATUS.BLURRY;
  document.getElementById("riskRange").disabled = blocked;
  form.riskScore.disabled = blocked;
}


/* ---------- 4. Photo upload with FileReader + canvas resize ---------- */
function handleFile(file) {
  if (!file) {
    return;
  }
  const name = file.name.toLowerCase();
  const okType = [".jpg", ".jpeg", ".png"].some((ext) => name.endsWith(ext));
  if (!okType) {
    showToast("Please choose a .jpg, .jpeg or .png photo.", "error");
    fileInput.value = "";
    return;
  }
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    showToast("Photo is larger than " + MAX_FILE_MB + " MB.", "error");
    fileInput.value = "";
    return;
  }

  const reader = new FileReader();
  reader.addEventListener("load", () => {
    const img = new Image();
    img.addEventListener("load", () => {
      const scale = Math.min(1, MAX_SIDE_PX / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      chosenImage = canvas.toDataURL("image/jpeg", 0.85);
      showPreview(chosenImage, file.name + " · " + img.width + "×" + img.height + " px → saved at " + canvas.width + "×" + canvas.height);
    });
    img.addEventListener("error", () => showToast("This file could not be read as an image.", "error"));
    img.src = reader.result;
  });
  reader.readAsDataURL(file);
}

fileInput.addEventListener("change", () => handleFile(fileInput.files[0]));

["dragenter", "dragover"].forEach((type) => {
  fileDrop.addEventListener(type, (event) => {
    event.preventDefault();
    fileDrop.classList.add("is-dragover");
  });
});

["dragleave", "drop"].forEach((type) => {
  fileDrop.addEventListener(type, (event) => {
    event.preventDefault();
    fileDrop.classList.remove("is-dragover");
  });
});

fileDrop.addEventListener("drop", (event) => {
  const file = event.dataTransfer.files[0];
  if (file) {
    handleFile(file);
  }
});


/* ---------- 5. Presets ---------- */
function applyPreset(key) {
  const p = PRESETS[key];
  fillingPreset = true;
  form.reset();
  fillingPreset = false;
  form.classList.remove("was-validated");
  setDefaults();

  form.patientID.value = generatePatientID();
  if (!form.operatorName.value.trim()) {
    form.operatorName.value = p.operatorName;   // used only when nobody is signed in
  }
  form.patientName.value = p.patientName;
  form.age.value = p.age;
  setRadio("gender", p.gender);
  form.mobile.value = p.mobile;
  form.village.value = p.village;
  form.phcName.value = p.phcName;
  form.preferredLanguage.value = p.preferredLanguage;
  form.diabetesType.value = p.diabetesType;
  form.diabetesYears.value = p.diabetesYears;
  form.bloodSugar.value = p.bloodSugar;
  form.hba1c.value = p.hba1c;
  form.hba1cDate.value = addDaysISO(-30);
  setRadio("eyeSide", p.eyeSide);
  setSymptoms(p.symptoms);
  form.observations.value = p.observations;
  updateCounter();
  setScores(p.quality, p.riskScore);

  chosenImage = p.image;
  showPreview(p.image, "Demo photo · " + p.image.split("/").pop());
  showToast("Demo case loaded. Tick consent, then save.", "info");
  form.consent.focus();
}

document.querySelectorAll("[data-preset]").forEach((btn) => {
  btn.addEventListener("click", () => applyPreset(btn.dataset.preset));
});


/* ---------- 6. Validation ---------- */
function checkUrgentSymptom() {
  document.getElementById("urgentSymptom").hidden = !getSymptoms().includes("Sudden vision loss");
}

form.querySelectorAll('input[name="symptoms"]').forEach((box) => {
  box.addEventListener("change", () => {
    // "None" cannot be ticked together with a real symptom
    if (box.value === "None" && box.checked) {
      setSymptoms(["None"]);
    } else if (box.checked) {
      document.getElementById("sym5").checked = false;
    }
    checkUrgentSymptom();
  });
});

function updateCounter() {
  document.getElementById("obsCount").textContent = String(form.observations.value.length);
}

form.observations.addEventListener("input", updateCounter);

// Only digits in the mobile box
form.mobile.addEventListener("input", () => {
  form.mobile.value = form.mobile.value.replace(/\D/g, "").slice(0, 10);
});

form.patientID.addEventListener("input", () => {
  form.patientID.value = form.patientID.value.toUpperCase();
});

function runCustomChecks() {
  const today = todayISO();
  const id = form.patientID.value.trim().toUpperCase();
  form.patientID.setCustomValidity(PATIENT_ID_PATTERN.test(id) ? "" : "Use the format ZK-YYYYMMDD-XXXX");
  form.screeningDate.setCustomValidity(form.screeningDate.value && form.screeningDate.value <= today ? "" : "Not in the future");
  form.hba1cDate.setCustomValidity(!form.hba1cDate.value || form.hba1cDate.value <= today ? "" : "Not in the future");
  form.patientName.setCustomValidity(form.patientName.value.trim().length >= 3 ? "" : "Too short");

  const hasImage = Boolean(chosenImage);
  fileError.hidden = hasImage;
  return hasImage;
}


/* ---------- 7. Submit: classify, save, go to result ---------- */
form.addEventListener("submit", (event) => {
  event.preventDefault();
  const imageOk = runCustomChecks();

  if (!form.checkValidity() || !imageOk) {
    form.classList.add("was-validated");
    const firstBad = form.querySelector(":invalid");
    if (firstBad) {
      firstBad.focus();
    } else if (!imageOk) {
      fileInput.focus();
    }
    showToast("Please complete the highlighted fields.", "warning");
    return;
  }

  const quality = Number(form.quality.value);
  const risk = Number(form.riskScore.value);
  const status = classifyScreening(quality, risk);
  const patientID = form.patientID.value.trim().toUpperCase();

  const patient = {
    patientID,
    patientName: form.patientName.value.trim(),
    age: Number(form.age.value),
    gender: getRadio("gender"),
    mobile: form.mobile.value.trim(),
    email: form.email.value.trim(),
    village: form.village.value.trim(),
    phcName: form.phcName.value.trim(),
    district: form.district.value,
    operatorName: form.operatorName.value.trim(),
    preferredLanguage: form.preferredLanguage.value,
    diabetesType: form.diabetesType.value,
    diabetesYears: Number(form.diabetesYears.value),
    bloodSugar: Number(form.bloodSugar.value),
    hba1c: form.hba1c.value ? Number(form.hba1c.value) : null,
    hba1cDate: form.hba1cDate.value,
    symptoms: getSymptoms(),
    eyeSide: getRadio("eyeSide"),
    imagePath: chosenImage,
    quality,
    riskScore: status === STATUS.BLURRY ? null : risk,   // AI is not run on a blurry photo
    status,
    screeningDate: form.screeningDate.value,
    timestamp: new Date().toISOString(),
    observations: form.observations.value.trim(),
    doctorName: "",
    icdrConfirmed: "",
    doctorDecision: "",
    referredHospital: "",
    followUpDate: "",
    doctorNotes: ""
  };

  if (!saveCurrentPatient(patient) || !upsertHistory(patient)) {
    return; // writeJSON already showed a toast (usually storage full)
  }
  window.location.href = "result.html?id=" + encodeURIComponent(patientID);
});

form.addEventListener("reset", () => {
  if (fillingPreset) {
    return;               // applyPreset() fills the form itself
  }
  // Wait for the browser to clear the fields, then put our defaults back
  setTimeout(() => {
    chosenImage = "";
    previewFigure.hidden = true;
    fileError.hidden = true;
    form.classList.remove("was-validated");
    setDefaults();
    setScores(80, 20);
    updateCounter();
    checkUrgentSymptom();
  }, 0);
});


/* ---------- 8. Start-up ---------- */
function setDefaults() {
  const today = todayISO();
  form.screeningDate.value = today;
  form.screeningDate.max = today;
  form.hba1cDate.max = today;
  form.district.value = "Coimbatore";
  if (!form.patientID.value) {
    form.patientID.value = generatePatientID();
  }
  updateClock();
  fillOperatorFromLogin();
}

// "Retake" link from result.html: reload the same patient with a fresh ID
function loadRetake() {
  const retakeId = getQueryParam("retake");
  const old = retakeId ? findPatientById(retakeId) : null;
  if (!old) {
    return;
  }
  form.patientName.value = old.patientName;
  form.age.value = old.age;
  setRadio("gender", old.gender);
  form.mobile.value = old.mobile;
  form.email.value = old.email || "";
  form.village.value = old.village;
  form.phcName.value = old.phcName;
  form.preferredLanguage.value = old.preferredLanguage;
  form.diabetesType.value = old.diabetesType;
  form.diabetesYears.value = old.diabetesYears;
  form.bloodSugar.value = old.bloodSugar;
  if (old.hba1c) {
    form.hba1c.value = old.hba1c;
  }
  form.hba1cDate.value = old.hba1cDate || "";
  setRadio("eyeSide", old.eyeSide);
  setSymptoms(old.symptoms || []);
  form.observations.value = "Retake of " + old.patientID + ". " + (old.observations || "");
  updateCounter();
  showToast("Patient details copied from " + old.patientID + ". Upload the new photo.", "info");
}

syncPair("qualityRange", "quality");
syncPair("riskRange", "riskScore");
document.getElementById("genIdBtn").addEventListener("click", () => {
  form.patientID.value = generatePatientID();
  form.patientID.setCustomValidity("");
});
document.addEventListener("zk:staff-change", fillOperatorFromLogin);

setDefaults();
loadRetake();
updatePrediction();
setInterval(updateClock, 30000);
