# Zekrom Tele-Ophthalmology · SIH26038 (Team Zekrom, SKCET)

Explainable AI for Diabetic Retinopathy Screening in Rural India. Sponsor: MathWorks.
Semester 1 SDP project, I B.E. CSE, Sri Krishna College of Engineering and Technology (SKCET), Coimbatore.

## How to run

1. Open this project folder in VS Code.
2. Right-click `index.html` and choose **Open with Live Server**.
   (Double-clicking the file also works. An internet connection is needed for Bootstrap, the fonts and the map.)
3. Demo data: 6 Coimbatore patients load automatically. To start again, use **Reset to 6 demo patients** on the PHC Workflow page.

## Design

Peacock theme: deep peacock blue (`#0A3A5A`) for the top bar and footer, peacock green (`#00786A`) for buttons and links,
a blue-to-green "feather" stripe under the header, and a small bronze accent. Red, green and amber are kept only for
the High risk, Routine and Blurry triage badges. All colours are set once in `css/style.css` (section 1, Tokens).

## Pages

| Page | File | Script | Owner |
|---|---|---|---|
| Home portal | index.html | common.js | Navin Shanjai U (26CS530) |
| PHC operator intake | screening.html | screening.js | Nithish D (26CS542) |
| Ophthalmologist viewer + sign-off | result.html | result.js | D Nirvin Abinesh (26CS535) |
| A4 bilingual report | report.html | report.js | Neeraj SN (26CS532) |
| District queue + capacity model | workflow.html | workflow.js | Neeraj SN (26CS532) |

Shared: `css/style.css` (all styles, no inline CSS) and `js/common.js` (storage keys, decision rules, demo patients, login).

## Decision rule (SIH26038)

- quality < 50 → BLURRY → "Photo is blurry, please retake" (AI is not run)
- quality ≥ 50 → 1.5 s scan → riskScore ≥ 75 → HIGH RISK + Grad-CAM heatmap, else ROUTINE

## Honest notes for the viva

- Quality and risk scores are entered with sliders; they stand in for the MATLAB model output.
- The heatmap is an illustrative attention map made from the lesions in the sample photo, not real Grad-CAM output.
- The narration and voice advice were generated with a text-to-speech engine (eSpeak NG).
- All data stays in the browser's localStorage. The login is a demo; no password is stored.

## Image credits

- Slit-lamp examination at Mugavari Eye Hospital, Chennai: JeevaMuthuramalingam, CC BY-SA 4.0, Wikimedia Commons (resized).
- Normal fundus photographs (left and right eye): Mikael Häggström, CC0, Wikimedia Commons. The blurry demo photo is the right-eye image with blur, low light and glare added.
- Diabetic retinopathy fundus: Hao S. et al., "Clinical evaluation of AI-assisted screening for diabetic retinopathy in rural areas of midwest China", PLoS One 2022;17(10):e0275983, Figure 1A, CC BY 4.0 (padded to square, panel letter covered).
- Map: © OpenStreetMap contributors.
