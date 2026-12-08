# Track 5 — AI and Social Inclusion: Workshop Project Document

**Project Title:** *Moussaïd El-Mouwaten* (Citizen Assistant) — Offline Assistive Form & Counter Guide for Algerian Public Services  
**Thematic Track:** Track 5 — AI and Social Inclusion (*Assistive technologies for people with disabilities / Systems facilitating access to public services*)  
**Aligned With:** [`AI_Ethics_Workshop_Project_Brief.pdf`](./AI_Ethics_Workshop_Project_Brief.pdf) & [`workshop_preparation_guide.md`](./workshop_preparation_guide.md)

---

## 1. Pre-Workshop Preparation

### Existing Real-World AI Applications (Preliminary Research)
1. **Microsoft Seeing AI:** Free "talking camera" app for blind and low-vision users. Uses fast, task-specific computer vision and OCR models organized into channels (*Short Text*, *Document*, *Product Barcode*, *Currency*, *Light* cues) to deliver near-instant audio feedback from a phone camera.
2. **Be My AI (Be My Eyes):** Conversational visual assistant powered by a multimodal vision-language LLM. Users snap a photo of a document, room, or appliance to get a structured narrative description and ask follow-up questions, with seamless escalation to a live human volunteer when needed.
3. **Voiceitt:** Assistive speech-recognition AI for people with non-standard or atypical speech (e.g., dysarthria, cerebral palsy, stroke, aging). After recording ~50 baseline phrases, personalized acoustic ML models learn the speaker's vocal patterns and translate speech in real time into clear synthesized speech or text.

---

## 2. Project Deliverables

### 2.1 Problem Statement
- **The Problem:** Deaf/hard-of-hearing citizens, visually impaired citizens, elderly citizens, and speakers of Algerian Arabic (*Darja*) or Tamazight face severe accessibility barriers when using public administrative offices (*baladiya*, *daïra*, CNAS, public hospitals).
- **Causes:**
  - Administrative and medical paper forms are printed in dense Modern Standard Arabic or French with no plain-language, visual, or audio guidance.
  - Shortage of sign-language interpreters and trained accessibility staff at busy public counters.
- **Why It Matters:** Citizens with disabilities, low literacy, or language barriers cannot complete sensitive administrative or medical paperwork independently and must rely on relatives—losing privacy, dignity, and equal access to public services.
- **Target Population & Stakeholders:**
  - *Primary affected groups:* Deaf/hard-of-hearing, visually impaired, speech-impaired, elderly, and *Darja*/Tamazight-speaking citizens.
  - *Operational stakeholders:* Public-counter agents (*baladiya*, *daïra*, CNAS, hospital reception), municipal IT/accessibility teams, and ANPDP (data protection authority).
- **Why an AI-Based Approach Is Relevant (and Scoped for Feasibility):** Static QR codes or fixed kiosks fail when citizens bring varied, stamped, or skewed paper forms to a counter. Lightweight on-device **OCR + form-layout classification** handles real-world camera variability offline, while mapping detected fields to **human-verified** plain-language explanations and **pre-recorded audio**—avoiding unreliable open-ended *Darja*/Tamazight speech recognition or LLM hallucinations.

---

### 2.2 Proposed AI Solution
- **Purpose & Tasks:** An **offline, on-device assistive tablet companion** placed at public-service counters with two core functions:
  1. **AI Form Scanner (OCR + Field Mapper):** The citizen or agent places a paper form under the tablet camera. On-device AI identifies the form type and which field is being pointed at, then displays **human-verified, plain-language instructions** with icons and **pre-recorded audio** in *Darja*, Tamazight, Arabic, or French.
  2. **Two-Way Quick-Phrase Board:** Large-button visual/audio cards for the top ~30 counter interactions (e.g., *"I need a residence certificate"*, *"Missing ID copy"*, *"Go to Window 2"*, *"Please write it down"*) so deaf, speech-impaired, or dialect-speaking citizens can communicate directly without relying on live speech AI.
  3. **Human-Staff Fallback:** A one-tap **"Call Human Staff"** button whenever OCR confidence is low or the citizen prefers personal assistance.
- **Users & Beneficiaries:** Citizens with disabilities or language barriers (independent, private access without bringing relatives) and counter staff (fewer misunderstandings and faster service).
- **Suitable AI Approach & Technical Feasibility:**
  - *Document & Field Recognition:* Compact, quantized on-device OCR + lightweight layout/template classifier running locally on a mid-range Android tablet (no internet or GPU server required).
  - *No Risky Generative Models:* Explanations and translations are **pre-authored and verified by human administrators/linguists** (zero legal or medical hallucination risk).
  - *Audio Output:* Pre-recorded native voice clips for *Darja*, Tamazight, Arabic, and French (eliminates TTS/ASR accent errors).
- **Data Required:**
  - **Publicly available blank templates** of standard administrative forms (*baladiya*, CNAS, hospital intake) augmented with synthetic skew, lighting, and stamp noise for OCR/layout training—**no real citizen records needed**.
  - **~30–50 short pre-recorded audio clips** per language (*Darja*, Tamazight variants, Arabic, French) recorded with community volunteers for counter phrases and form-field prompts.

---

### 2.3 Conceptual System Design

```text
[Citizen / Counter Agent]
   │
   ├─► Camera (Paper Form) ──► [On-Device Pre-process + OCR + Field Classifier]
   │                                       │
   │                           Confidence >= Threshold?
   │                             ├─ NO  ──► [Amber Warning + Call Human Staff]
   │                             └─ YES ──► [Match Pre-Verified Guide + Icons + Audio]
   │
   └─► Touch (Quick-Phrase Board) ───────► [Display Large Text / Play Pre-Recorded Audio]
                                                       │
                                                       ▼
                                          [Agent Verifies & Processes Request]
                                                       │
                                                       ▼
                                          [Session End -> Immediate RAM Wipe]
```

- **Main Inputs:** Camera capture of paper forms, touch selections (language, mode, quick-phrase cards).
- **Processing Steps:** Local image cropping/deskewing → on-device OCR + form/field classification → confidence threshold check → lookup of human-verified text/icons/audio.
- **Outputs:** High-contrast simplified instructions, pre-recorded spoken guidance, highlighted form fields, or uncertainty alerts.
- **Human Involvement:** Counter agents remain 100% responsible for verifying documents and making administrative decisions; citizens or staff can trigger human assistance at any step.

---

### 2.4 Real-World Usage Scenarios
1. **Visually Impaired Citizen at CNAS:** Karim (blind) selects *Darja* Audio Mode and places his reimbursement form under the tablet stand. As he points to each box, the tablet reads the field aloud (*"Write your social security number here, top right"*), letting him complete his visit privately without a relative.
2. **Deaf Citizen at the *Baladiya*:** Amina (deaf) taps *"I need a residence certificate"* on the phrase board; the agent taps *"Missing: ID copy + electricity bill — Window 2"*, displaying clear icons and large text with no interpreter needed.
3. **Elderly Tamazight Speaker at Hospital Reception:** Khalti Fatima selects Tamazight; scanning the intake sheet highlights each section (identity, allergies, emergency contact) with icons and plays short Tamazight audio prompts before she signs.
4. **Damaged or Handwritten Form (Fallback):** When an old, stamped, handwritten *daïra* document produces low OCR confidence, the tablet refuses to guess, shows *"Cannot read clearly — calling counter staff"*, and alerts the agent.

---

### 2.5 Ethical Assessment

*(Focused on the dimensions that matter most for public-service accessibility in Algeria.)*

1. **Privacy & Data Protection (Critical):**
   - *Risk:* Paper forms scanned at counters contain national IDs, medical conditions, and CNAS numbers.
   - *Context:* Under **Algerian Law No. 18-07** (overseen by ANPDP), processing sensitive personal/health data requires strict protection and minimization; cloud uploads create unacceptable breach risks.
2. **Safety & Reliability (Critical):**
   - *Risk:* Misidentifying a form field (e.g., allergy vs. medication on a hospital intake sheet, or eligibility box on a CNAS form) could cause real medical or financial harm.
3. **Human Autonomy & Oversight (Critical):**
   - *Risk:* Treating the tablet as a gatekeeper could lock a citizen out of a public service when a form is damaged, handwritten, or unrecognized.
4. **Fairness & Inclusion (High):**
   - *Risk:* Omitting Tamazight variants, regional *Darja* terms, or accessible UI contrast would exclude the exact communities the tool aims to serve.
5. **Transparency & Explainability (High):**
   - *Risk:* Citizens may trust a low-confidence OCR scan if uncertainty is not clearly communicated.
6. **Accountability (Moderate-High):**
   - *Risk:* Unclear liability if a form is misfiled—citizens must never be penalized for a tool error.

---

### 2.6 Responsible AI Recommendations

| Identified Risk | Concrete Safeguard |
| :--- | :--- |
| **Sensitive citizen data exposure (Law No. 18-07)** | **100% Offline On-Device Processing & Zero Retention:** No internet connection or cloud storage; camera frames stay in volatile memory (RAM) and auto-wipe immediately when the session ends or times out. |
| **Misread fields / silent OCR errors** | **Confidence Threshold + Pre-Verified Content:** Never generate unverified text; if OCR confidence is below threshold, block guidance and show an amber *"Call Human Staff"* prompt. |
| **Exclusion from public services** | **Mandatory Human Fallback:** The tablet is strictly a communication aid, never a gatekeeper. Counters must maintain zero-penalty human assistance and printed visual guides. |
| **Language & disability exclusion** | **Co-Design & Balanced Coverage:** Author and test explanations/audio with local disability associations (deaf, blind, elderly) and speakers of *Darja*, Tamazight, Arabic, and French. |
| **Unclear liability on mistakes** | **Clear Institutional Accountability:** The counter agent verifies every official submission; nothing scanned by the tablet is logged or treated as an official citizen declaration. |

---

### 2.7 Expected Impact
- **Positive Changes & Beneficiaries:**
  - Greater independence, dignity, and privacy for citizens with disabilities, elderly citizens, and *Darja*/Tamazight speakers (no longer forced to share private medical/CNAS papers with relatives).
  - Faster, clearer counter interactions and reduced friction for *baladiya*, CNAS, and hospital staff.
- **Unintended Consequences to Watch:**
  - *Staff deskilling or under-hiring:* Agencies might use tablets as an excuse to avoid hiring human sign-language interpreters or training staff in accessibility.
  - *Digital intimidation:* Elderly or low-literacy citizens may feel alienated if staff tell them to "just use the machine" instead of helping personally.
  - *Hardware maintenance & e-waste:* Counter tablets in underfunded offices can break or become unusable without a basic maintenance budget.

---

## 3. Group Organisation (6 Members)

| Brief Role | Track 5 Assignment |
| :--- | :--- |
| **Project Coordinator** | Manages timeline, ensures alignment across all deliverables, coordinates Q&A prep. |
| **Problem Analyst** | Refines the *baladiya*/CNAS/hospital form-barrier problem, causes, and stakeholder map. |
| **AI Solution Designer** | Defines the OCR + layout-classifier + pre-verified guide + quick-phrase board scope. |
| **Technical Analyst** | Maps blank-form training data, offline tablet feasibility, and conceptual architecture diagram. |
| **Ethics & Risk Analyst** | Leads Law No. 18-07 privacy analysis, OCR reliability/fairness risks, safeguards table, and unintended consequences. |
| **Presentation Coordinator** | Builds the slide deck, formats the system diagram & scenarios, and keeps the presentation concise. |

---

## 4. Final Presentation Outline (Section 5 Checklist)

1. **Title & Track:** *Moussaïd El-Mouwaten* — Track 5: AI and Social Inclusion.
2. **Problem Statement & Beneficiaries:** Paper form and counter barriers in Algeria (*Darja*/Tamazight, deaf, blind, elderly) + real-world scenarios showing why independence matters.
3. **Proposed AI Solution & System Design:** Feasible offline OCR + form-field mapper + pre-verified multilingual audio/icons + quick-phrase board (explaining why we avoided risky open-ended ASR/LLMs).
4. **Ethical Challenges & Risk Assessment:** Law No. 18-07 privacy, OCR misreads, language/UI exclusion, and service-lockout risks.
5. **Responsible AI Recommendations & Expected Impact:** Offline zero-retention RAM wipe, confidence gates, human-verified content, mandatory human fallback, and unintended consequences.
