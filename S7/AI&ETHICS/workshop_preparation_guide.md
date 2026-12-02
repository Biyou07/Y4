# AI and Ethics Workshop — Track-by-Track Options (Algeria Context)

> Based on [`AI_Ethics_Workshop_Project_Brief.pdf`](./AI_Ethics_Workshop_Project_Brief.pdf)

Use the options below to choose the track your group likes best and present it at the start of the workshop.

---

### Track 1 — AI and Healthcare

#### Existing AI Applications
- **Google ARDA (Automated Retinal Disease Assessment):** An AI screening tool for **diabetic retinopathy** (a leading cause of preventable blindness) deployed where eye specialists are scarce. A clinic technician takes a retinal photograph with a fundus camera and uploads it to ARDA. **Convolutional Neural Networks (CNNs)** trained on ophthalmologist-graded scans inspect the image for microaneurysms, hemorrhages, and exudates, classifying the scan within minutes as *non-referable*, *referable* (needs specialist care), or *ungradable* (retake needed).
- **Aidoc:** A hospital radiology **triage AI** that runs silently in the background on incoming CT/MRI scans inside hospital imaging workstations. Using deep-learning computer vision, it detects time-sensitive acute conditions (such as brain bleeds/intracranial hemorrhages or pulmonary embolisms) and moves critical scans to the top of the radiologist's reading queue while alerting care teams.
- **Ada Health:** A consumer-facing **AI symptom checker** mobile/web app that helps individuals evaluate symptoms and decide whether to use self-care, visit a doctor, or go to the emergency room. It combines Natural Language Processing (NLP) with a doctor-curated medical knowledge graph and probabilistic reasoning to conduct an interactive Q&A and output ranked possible conditions.

#### Task 4 — Specific Problem (Algeria)
- **Concrete challenge:** Delayed specialist screening and follow-up for chronic complications (e.g., diabetic retinopathy or high-risk pregnancies) in southern, Hauts Plateaux, and rural wilayas outside major northern university hospitals (CHUs).
- **Causes:** Concentration of specialists in major northern cities (Algiers, Oran, Constantine), long travel distances between local polyclinics (EPSP) and referral hospitals, and manual referral triage that slows down urgent cases.
- **People affected:** Chronic-care patients in remote/rural wilayas (risking preventable blindness or complications), their families, and overworked general practitioners/nurses at local clinics.

#### Initial Project Idea
- **What it could do:** An **AI-assisted pre-screening and triage tool** for local polyclinic nurses/GPs (e.g., analyzing retinal fundus photos or routine vitals) to prioritize urgent tele-consultations or CHU referrals.
- **Who benefits:** Rural and underserved chronic-care patients (earlier intervention) and primary-care clinicians (faster triage).
- **Key ethical focus:** Mandatory specialist sign-off, local/sovereign data hosting under **Law No. 18-07** (ANPDP rules for sensitive health data), and bias testing across demographics.

---

### Track 2 — AI and Education

#### Existing AI Applications
- **Khanmigo (Khan Academy):** An AI **Socratic tutor and teaching assistant** embedded inside Khan Academy lessons. Powered by a Large Language Model (LLM) with strict pedagogical guardrails, it is explicitly designed *not* to give direct answers—instead, it uses the student's current exercise context to ask guiding questions (*"What have you tried so far?"*), provide step-by-step hints, and help teachers draft lesson plans or quizzes while keeping chat transcripts visible to teachers and parents.
- **Duolingo Birdbrain:** Duolingo's **predictive machine-learning engine** (not a generative chatbot) that personalizes language lessons. It tracks answer correctness, response time, and past errors, using sequence/deep-learning models to predict the probability a learner will pass an exercise and dynamically adjusting difficulty so lessons stay engaging without overwhelming the user.
- **CENTURY Tech:** An **adaptive learning and diagnostics platform** for schools covering subjects like math, science, and English. As students complete short learning blocks ("nuggets"), the AI continuously maps individual knowledge gaps and misconceptions, updates a personalized study pathway, and gives teachers live intervention dashboards showing who needs help.

#### Task 4 — Specific Problem (Algeria)
- **Concrete challenge:** Steep first-year university transition struggles and hidden foundational gaps in STEM/engineering programs when students move from Arabic-medium high schools (*Baccalauréat*) to French- or English-medium university instruction.
- **Causes:** Sudden shift in technical terminology alongside large lecture-hall sizes, limited 1-on-1 office hours, and global AI tutors that rarely handle Algerian curriculum prerequisites or Arabic/French/English code-switching well.
- **People affected:** First-year university students (especially from interior wilayas or non-bilingual school tracks) and university instructors/TAs managing large cohorts.

#### Initial Project Idea
- **What it could do:** A **trilingual (Arabic–French–English) Socratic diagnostic study assistant** that pinpoints whether a student is stuck on a *math/CS concept* or *technical terminology*, and guides them with step-by-step hints.
- **Who benefits:** First-year university students needing judgment-free help outside class and instructors who gain aggregated class-level gap insights.
- **Key ethical focus:** Preventing AI over-reliance/cheating, not doing graded work for students, and avoiding discrimination or punitive profiling based on language background.

---

### Track 3 — AI and Environmental Sustainability

#### Existing AI Applications
- **Greyparrot Analyzer:** An **AI waste-intelligence system** mounted over recycling-plant conveyor belts. High-speed industrial cameras stream video to an Object Detection Model trained on billions of waste data points, classifying 100% of passing items in real time (e.g., PET, aluminum, cardboard, hazardous batteries), populating live purity dashboards, and guiding robotic sorting arms or triggering jam/hazard alerts.
- **Google Flood Hub:** An AI **river-flood forecasting platform** predicting floods up to 7 days in advance—especially in data-scarce regions. It pairs a **Hydrologic Model** (LSTM time-series deep learning on rainfall, satellite, and river-gauge data to forecast river levels) with an **Inundation Model** (topography and elevation maps) to visualize exactly which areas will flood and how deep.
- **Climate TRACE:** An independent global **greenhouse-gas tracking initiative** that monitors emissions at the asset level (specific power plants, factories, ships, pipelines) rather than relying on slow self-reported national estimates. It applies computer vision and ML (calibrated with ground-truth measurements) to imagery from 300+ satellites and ground sensors to detect plumes, heat signatures, and industrial activity.

#### Task 4 — Specific Problem (Algeria)
- **Concrete challenge:** Agricultural water waste and over-extraction of groundwater in farming regions (e.g., Mitidja, Biskra, El Oued, Hauts Plateaux) alongside urban water-distribution losses and rationing.
- **Causes:** Fixed-schedule or flood irrigation that ignores soil moisture and heatwaves, undetected leaks in aging municipal pipes, and lack of affordable precision-monitoring tools for small farmers.
- **People affected:** Small and medium farmers (rising pumping costs and depleting aquifers), urban households facing water cuts, and local water utilities.

#### Initial Project Idea
- **What it could do:** A **low-cost AI smart-irrigation and leak-alert advisor** combining open satellite imagery and weather forecasts (plus optional low-cost sensors) to send simple Arabic/French watering recommendations to farmers and flag probable municipal pipe-leak zones.
- **Who benefits:** Smallholder farmers (lower water/energy waste), municipal water teams, and urban residents.
- **Key ethical focus:** Equitable access for small farmers (not just large agribusinesses), farmer data ownership, and accounting for the AI system's own compute/hardware footprint.

---

### Track 4 — AI and the Future of Work

#### Existing AI Applications
- **Eightfold AI:** An enterprise **talent-intelligence platform** for recruitment, internal mobility, and upskilling. Using NLP/LLMs and a deep skills taxonomy, it extracts normalized skills from resumes, project descriptions, and job requirements—matching candidates based on *transferable potential* rather than exact past job titles, and showing employees missing skills and targeted learning steps.
- **LinkedIn Career Explorer (Economic Graph):** A career-transition tool built on LinkedIn's **Economic Graph** (a global data map of jobs, skills, profiles, and courses). ML models infer user skills and compare them against labor-market demand to show percentage skill similarity with target roles, highlight missing skills, and recommend relevant learning courses.
- **Coursera Skills Graph:** An AI **knowledge-graph layer** connecting skills, job roles, and university/industry courses. Using NLP on labor-market data and learner interactions, it maps relationships between competencies and curricula so learners can search by skill and follow personalized learning pathways ("Skills Tracks") toward target careers.

#### Task 4 — Specific Problem (Algeria)
- **Concrete challenge:** Persistent skills mismatch and opaque job matching for Algerian university graduates (in IT, engineering, and business) entering the local job market, startups, or remote freelancing.
- **Causes:** Rapidly shifting industry tech stacks outpacing university syllabi, mixed-language CVs (Arabic/French/English), and hiring practices that rely heavily on personal networks or rigid keyword screening that overlooks practical student projects.
- **People affected:** Final-year students and young graduates (especially outside major economic hubs), career-center/ANEM advisors, and local SMEs/startups struggling to assess junior talent.

#### Initial Project Idea
- **What it could do:** A **multilingual (Arabic/French/English) AI skills-gap and career-roadmap assistant** that evaluates a student's academic and club projects against real local and international job requirements, explains *which* skills are missing, and recommends free learning paths.
- **Who benefits:** University students and career advisors—acting as a transparent guidance tool for candidates rather than an automated rejection filter.
- **Key ethical focus:** Explainability (no black-box scoring), auditing against gender/regional/university-prestige bias, and keeping hiring decisions under human accountability.

---

### Track 5 — AI and Social Inclusion

#### Existing AI Applications
- **Microsoft Seeing AI:** A free **"talking camera" app** for blind and low-vision users. It uses fast, task-specific computer vision and OCR models organized into specialized channels (*Short Text*, *Document*, *Product Barcode*, *Currency*, *Light* pitch cues) that provide near-instant audio feedback as the user points their phone camera.
- **Be My AI (Be My Eyes):** A **conversational visual assistant** built into the Be My Eyes app. A user snaps a photo of a room, appliance, or printed page, and a multimodal vision-language LLM generates a rich narrative description and answers interactive follow-up questions (with seamless escalation to a live human volunteer if needed).
- **Voiceitt:** An **assistive speech-recognition AI** built for people with non-standard or atypical speech (e.g., due to dysarthria, cerebral palsy, stroke, or aging), whom standard voice assistants fail to understand. After recording ~50 baseline phrases, personalized acoustic ML models learn the individual's unique vocal patterns and translate their speech in real time into clear synthesized speech, text, or smart-home/LLM commands.

#### Task 4 — Specific Problem (Algeria)
- **Concrete challenge:** Accessibility barriers faced by deaf/hard-of-hearing citizens, visually impaired citizens, and elderly or dialect-speaking citizens when using public administrative offices (*baladiya*, *daïra*, CNAS, hospitals) or digital e-government portals.
- **Causes:** Shortage of sign-language interpreters at public counters, administrative forms and automated systems that fail on Algerian Arabic (*Darja*) or Tamazight, and poorly accessible layouts on public-service portals.
- **People affected:** Citizens with hearing, visual, or speech disabilities, elderly citizens, and people who currently must rely on relatives to handle private administrative or medical paperwork.

#### Initial Project Idea
- **What it could do:** An **on-device, privacy-first assistive companion for public-service counters** providing real-time simplified captioning, step-by-step visual form guidance, and Darja/Arabic/French speech-to-text support.
- **Who benefits:** Citizens with hearing/speech impairments or dialect barriers and public-service staff serving diverse communities.
- **Key ethical focus:** Strict local on-device privacy (zero retention of sensitive citizen ID/audio data under Law No. 18-07), clear confidence indicators on misrecognized words, and guaranteed human-staff fallback so no one is locked out by an AI error.

---

### Track 6 — AI and Smart Cities

#### Existing AI Applications
- **Google Project Green Light:** An AI **traffic-signal optimization** system that reduces stop-and-go congestion and vehicle emissions without new roadside hardware. It uses aggregated, anonymized Google Maps driving trends (speeds, wait times, flow) as virtual sensors to model intersection behavior and recommend optimized timing plans ("green waves") that city traffic engineers review and deploy via existing controllers.
- **Surtrac (Scalable Urban Traffic Control):** A **decentralized real-time adaptive traffic control** system originally developed at Carnegie Mellon. Instead of fixed timers or a central bottleneck, each intersection uses roadside cameras/radar and a local AI agent that computes a rolling-horizon signal schedule every second and shares projected traffic outflows with neighboring intersections.
- **Smart Grid AI Demand Forecasting (e.g., IBM / Siemens):** Machine-learning systems used by urban utilities to dynamically balance electricity supply and demand. By feeding smart-meter telemetry, weather forecasts, and historical consumption into time-series models (like LSTMs or gradient boosting), grids forecast demand spikes and renewable-energy drops (solar/wind) to prevent blackouts and minimize fossil-fuel backup generation.

#### Task 4 — Specific Problem (Algeria)
- **Concrete challenge:** Severe peak-hour traffic gridlock and unpredictable public-bus arrival times along major urban commuter corridors (e.g., Algiers, Oran, Constantine).
- **Causes:** Fixed traffic-signal timers that do not adapt to rush-hour surges or bottlenecks, lack of signal priority for public buses, double-parking/roadwork choke points, and scarce real-time transit arrival info.
- **People affected:** Daily public-transport commuters (university students and workers), emergency vehicles delayed in traffic, bus operators, and residents/schools exposed to high exhaust emissions near congested junctions.

#### Initial Project Idea
- **What it could do:** An **AI corridor-flow and bus-priority advisor** using anonymized public-bus GPS and aggregated traffic flow to predict bottlenecks and recommend green-wave signal timings and bus-priority adjustments to city traffic engineers.
- **Who benefits:** Public-transit riders, emergency responders, urban residents (cleaner air), and municipal traffic operators.
- **Key ethical focus:** Preventing location re-identification from mobility data, auditing fairness so wealthy car-heavy neighborhoods are not prioritized over public-transit/pedestrian corridors, and requiring human operator approval for safety-critical signal changes.
