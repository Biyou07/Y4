# Moussaïd El-Mouwaten: presenter guide and submission checklist
Section 1 · Group 1 · Track 5 (AI and Social Inclusion)

## 1. What to submit
| File | Purpose |
|---|---|
| `Section1_Group01_MoussaidElMouwaten.pptx` | **The file to submit.** 7 main slides plus a references slide, with a speaker script in the notes of each slide. |
| `Section1_Group01_MoussaidElMouwaten_BACKUP.pdf` | PDF copy of the deck, for a room PC without PowerPoint or the fonts. |
| `demo/Moussaid_El_Mouwaten_Demo_Mockup.html` | Interactive mock-up, also online at **https://moussaid-el-mouwaten.pages.dev**. Opens offline in any browser. |
| `demo/Moussaid_El_Mouwaten_Demo_Walkthrough_BACKUP.mp4` | 2:12 recording of the 11 demo screens, in case the live demo fails. |
| `demo/screens/` | Screenshots of every screen (a second backup). |

### Before submitting
- [ ] Get the **submission method and deadline** from the instructor. Submit **at least 48 hours before** your session.
- [x] **Live demo link:** https://moussaid-el-mouwaten.pages.dev (Cloudflare Pages). Slide 5 links to it directly. Without internet, open `demo/Moussaid_El_Mouwaten_Demo_Mockup.html`: it is the same file.
- [ ] If several files are allowed, submit the .pptx and `demo/` as one zip with the same name.
- [ ] Open the .pptx in PowerPoint on Windows and check that no title wraps.
- [ ] Have a **native Darja speaker check every Darja and Arabizi phrase**.
- [ ] Bring the whole `final_submission/` folder on a USB stick.

## 2. The design in one minute
One offline tablet sits at **one accessible reception desk of the town hall (baladiya)**, with one trained agent.

| Feature | What it does | AI? |
|---|---|---|
| **F1 Find** | The citizen types or **says** the need (Darja in Arabic letters or Arabizi, French, standard Arabic) or taps pictures. The tablet gives a **slip with the documents to bring and the window**. If unsure, it asks a question or calls the agent. | **Text classifier** trained by the team. **Voice input** is experimental and is switched on only if it passes its own test. |
| **F2 Write** (paperwork helper) | Request letters, complaints, sworn statements (*déclaration sur l'honneur*) and the town hall's own forms, from approved templates. Guided filling with audio, answers **typed or said** (names always typed, exactly as on the ID card), checks (empty field, impossible date), a **spoken read-back**, then print and sign by hand. The citizen does it themselves instead of asking someone else. | The **same classifier** picks the template from what the citizen says. **Voice input** (experimental) for answers. **Text-to-speech** (offline Arabic and French) reads the citizen's own answers aloud. |
| **F3 Talk** (picture board) | Big picture buttons with checked sentences, in both directions (agent ↔ citizen), plus free text. For deaf and speech-impaired citizens. | **No AI, on purpose.** It must work even if every AI part fails. |
| *Built in* | Every screen in French, standard Arabic and Darja, plus one Tamazight variety as recorded audio. All wording is **to be checked by native speakers** before any pilot (not done yet). | No |
| *Built in* | A trained agent decides, corrects and is one tap away. Refusing the tablet never costs a turn. | Human |

## 3. Speaking split: about 7:35, leaving 25 s for handovers
Every member speaks at least once; the guidelines expect all six to take part. Fill in the blanks:

| Slide | Time | Speaker |
|---|---|---|
| 1 · Introduction | 0:25 | Imad Eddine Smail (team leader) |
| 2 · Problem | 0:55 | ________ |
| 3 · Solution | 0:55 | Abdennour Souaci |
| 4 · System design | 0:50 | ________ |
| 5 · Demo, including the switch to the browser | 2:30 | ________ clicks · ________ narrates |
| 6 · Ethics (three rows; the slide carries the rest) | 1:05 | ________ |
| 7 · Feasibility, impact, conclusion | 0:55 | ________, then the team leader closes |

The notes are written at about 150 words per minute. The "Not spoken" tool line on slide 3 is for questions only. **Rehearse once with a timer, including the laptop window switch.**

### Demo: 11 screens, about 12 s each
**Extra screen, if asked:** on screen 3, "↩ Non, ce n'est pas ça" opens the *explain again (attempt 2 of 2)* screen.

**How to drive it:** on every screen, the button to click next is **outlined in yellow**, and the right-hand panel says "👉 Click …". Pressing → also moves forward. Every other button responds too: 🔊 and 🖨️ show a "simulated" message, 🎙️ shows "J'écoute…", the picture tiles and board sentences are clickable, and "Corriger" fixes the date and unlocks printing. The page scales to fit a laptop or projector. In a narrow window the panel moves below the tablet.

1. Welcome
2. F1 Darja request (typed; microphone shown as experimental)
3. Suggestion as a picture with audio, plus the clarifying question (certificat vs fiche de résidence)
4. Slip: documents + window
5. A second need, F2: "bghit nchki 3la dhaw ta3 zenqa" → complaint template, plus the template library
6. One guided field (answer typed or said)
7. Spoken read-back; the impossible date 31/02 blocks printing ("Corriger → 20/11/2026")
8. Printed complaint, signed by hand
9. F3 picture board: agent → citizen "Signez ici"
10. Unsupported request goes to the agent: click **Appeler l'agent**, then **Terminer la séance**
11. End: data cleared. **Stop here.** Pressing → again opens the extra screens.

**First sentence of the demo:** "This is a mock-up: the screens are our design, every AI output is pre-scripted, and no model is trained yet."

## 4. How the design evolved, and why (to defend choices)
1. **Agent speech-to-text was removed.** Real counter speech is Darja mixed with French, which small models handle badly. A wrong transcript of an instruction harms a deaf citizen. The picture board covers that need honestly.
2. **Voice input was added to F1 and F2 instead, as experimental.** A wrong *suggestion* is low-stakes because the citizen confirms by picture and audio. Elderly and low-literacy citizens would rather speak than type.
3. **F2 was generalised from "request letter" to all paperwork**, but only from templates the town hall approves. No arbitrary forms are accepted, so no OCR is needed.
4. **Text-to-speech was added for the read-back.** The citizen's own answers change every time and cannot be pre-recorded. A blind or low-literacy citizen must hear what they will sign.
5. **Rejected on purpose:**
   - OCR of blank forms: a picture menu does it better.
   - Reading personal papers aloud: a privacy risk on a shared tablet.
   - Automatic name transliteration: a mismatch with the ID card causes harm.
   - An LLM: it can invent procedures.
6. **One desk, one tablet, one trained agent**, piloted in one town hall. The daïra and CNAS are extensions only.

## 5. Facts to verify before quoting them aloud
- Whether the town hall accepts **typed** documents, and which templates it would approve.
- Whether small town halls have a reception or orientation desk. Present it as a pilot condition.
- How well speech recognition handles Darja. Do not quote a figure; say "it must pass our test first".
- **Law 25-11 (2025)** and article numbers in the team's ethics report are unverified. The slides cite only **Law 18-07 (2018) and the ANPDP**.
- WHO's "1 in 6" comes from the WHO disability fact sheet (2023). There is deliberately no Algeria-specific figure.

## 6. Likely jury questions and honest answers
- **"Can the citizen go back and forth until the tablet understands?"** Yes, but only briefly and on purpose. "Non, ce n'est pas ça" lets them explain again, typed or spoken. The classifier re-reads the old and new words together. Clarifying questions (like certificat vs fiche) are written in advance by the town hall, never generated. After **2 attempts** the tablet offers the picture menu or calls the agent. Open-ended questioning would turn it into a chatbot, would not make a fixed-list classifier smarter, and would tire elderly or low-literacy users.
- **"Why AI at all?"** Darja is written many ways (ورقة / wra9a / war9a), which keyword search handles badly. Many people would rather speak than type. The read-back must speak text that changes every time. Each AI part must beat its no-AI alternative, or it is dropped.
- **"What if a blind citizen can't use the read-back?"** The fallback is the agent reading the answers to them quietly at the desk, as today, but only once, at the end, for checking.
- **"What did you consider and reject?"** Agent speech-to-text (Darja mixed with French is too unreliable for instructions), OCR of forms (a menu is better), reading personal papers aloud (privacy), automatic name transliteration (an ID mismatch causes harm), and an LLM (it can invent procedures).
- **"Isn't there too little AI?"** We use AI where it is the right tool: understanding Darja requests (many spellings, no official vocabulary), voice for people who cannot type, and reading back text that changes every time. One of the three parts is a model we train ourselves. Where a menu is better, we use a menu. The course asks for responsible AI, not as much AI as possible.
- **"Did you train the classifier? What accuracy?"** No, and we claim none. The plan is about 2,000 labelled requests balanced across Darja (both scripts), French and standard Arabic, with errors checked per language and age group. Release *targets* (not results): macro-F1 ≥ 0.85 overall and ≥ 0.75 per language or script. It must also beat keyword search.
- **"Does speech recognition work in Darja?"** Unproven, which is why voice is experimental. It is switched on only if it passes a test on recorded Darja requests from consenting volunteers. Otherwise the microphone is hidden and pictures and typing remain. A wrong guess is caught because the citizen confirms by picture and audio.
- **"Is there a Darja voice for the read-back?"** No reliable one exists, and we say so. The read-back is in Arabic or French, and the fixed instructions use recorded Darja audio.
- **"How do deaf citizens use it?"** Mainly through F3, the picture board, in both directions, plus free text. It does not replace an Algerian Sign Language interpreter when one is needed.
- **"Where does the tablet sit, and who maintains it?"** At one accessible reception desk with one trained agent. The town hall names an owner for the templates, the dossier lists and the device (stand, lock, usage log).
- **"Will agents see it as surveillance or extra work?"** Only one trained agent uses it. Usage counts measure the pilot and never individual staff.
- **"Will the town hall accept a typed document?"** That is a pilot condition, stated on slide 7.
- **"Why not ChatGPT or an existing app?"** Those generate or read text. Our problem is knowing what to bring and preparing official paperwork, offline, without sending data anywhere and without invented procedures.
- **"Who is responsible if it is wrong?"** The town hall, as data controller, owns the content and the deployment. The citizen confirms and signs, and the agent checks. The tablet never submits or decides.

## 7. Updating the live demo
If the demo HTML changes, publish it again from a terminal. Copy it as `index.html` into an empty folder, then run:

```bash
npx wrangler pages deploy <that-folder> --project-name moussaid-el-mouwaten --branch main
```
