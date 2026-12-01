# AMC notebook: problems to verify independently

## Your job
Verify each item below against the sources. Do not trust this list: it was written by an AI session
and may be wrong or incomplete. Report each item as confirmed, wrong or uncertain, and add anything missed.
**Do not edit any file** unless asked.

## Rules the user set
- Each task section answers only what the assignment requests.
- No mentions of "Section X" in the notebook (the user asked to remove them).
- Question answers should be based on the course slides.
- The work should be the team's own; flag AI-written or changed content.

## Sources (relative to this folder)
| What | Path |
|---|---|
| Assignment | `Semester Project__Automatic Modulation Classification Using Deep Learning.pdf` |
| Course slides | `../Slides/` |
| Executed notebook (Colab, T4) | `notebooks/AMC_excuted.ipynb` |
| Same source, without the Colab outputs | `notebooks/AMC_Intermediate_Tasks_1_to_3.ipynb` |
| Colab results and figures | `notebooks/colab_outputs.zip` |
| Friends' originals | `notebooks/task2_signal_visualization.ipynb`, `notebooks/Task3_VT_CNN2_Baseline_RML2016.ipynb` |
| Earlier Task 1 notebook | `notebooks/task1_exploration.ipynb` |
| Older analysis (SMAIL Imadeddine) | `VT-CNN2_Baseline_Results_Analysis.pdf` |

State: findings refer to the files above. The user may since have pasted fixes into the Drive/Colab copy,
which was not checked.

## A. Task 2
1. The friend's "Frequency-Domain Interpretation & Limitations" text was dropped. The assignment asks to discuss
   the limits of identifying modulation from a spectrum alone; only one sentence in question 4 remains.
2. The friend's dropped text claims WBFM spreads over a wider bandwidth. In the +10 dB comparison plot WBFM is far
   narrower than CPFSK and the digital signals. AM-DSB sidebands also need checking.
3. Time-domain interpretation: claims clear symbol transitions for BPSK/8PSK at +10 dB (the plotted frames look
   irregular) and slowly varying AM-DSB/WBFM envelopes (the frames are almost flat).
4. Constellation interpretation: claims 8 visible phase states for 8PSK (not distinguishable), a ring for WBFM
   (a short arc), a line for AM-DSB (an arc), and rings or lobes for clouds at 0 dB (check each class).
5. Question 1: AWGN notation and minimum distance were not found by a text search of the slides. "Grows until sigma
   exceeds d_min/2" suggests a threshold. The earlier decision was to leave this answer.
6. Question 2: GFSK is never plotted; AM-DSB is listed as easiest and also in a hardest pair; QPSK/8PSK differ at
   +10 dB; "phase jitter" and "silent audio" are not shown.
7. Question 3: claims chance accuracy (9.09%) at -10 dB and below. Measured accuracy at -10 dB is 21.4%.
   Plots cover only 8 classes and nothing below -10 dB.
8. Question 4: "sharp phase inversions" not clearly visible; PAPR and periodicity not demonstrated; discarding phase
   alone does not explain identical spectra (symbol rate and filtering).
9. Friend's interpretation texts and answers were condensed or rewritten when merged. Compare them.

## B. Task 3, interpretation (last text cell)
10. "Plateau from 0 dB": accuracy is 0.753 at 0 dB, 0.772 at +2, 0.802 at +4, then about 0.80-0.81.
11. "Remaining error cannot be separated in 128 samples": cause not proven. Mean accuracy at SNR >= 10 dB is
    0.184 for QAM64 and 0.275 for WBFM.
12. WBFM to AM-DSB "physically identical" in silent segments: not tested.
13. "QAM16 <-> QAM64": mostly one way. QAM64 to QAM16 is 79-81% at 0/+10/+18 dB; the reverse is 10-17%.
14. -10 dB "typically analog" default classes: it is mainly AM-SSB (72-83% of PSK and FSK frames).
15. "Confirms the split is clean": close validation/test loss (1.2186 / 1.2218) does not prove that.
16. "Within run-to-run noise": never measured. Validation loss: none 1.3924, l2_frame 1.2570, maxabs 1.2712,
    zscore 1.2604. Note zscore had slightly higher validation accuracy (0.5218) than l2_frame (0.5204).
17. "Latency dominated by framework overhead": not measured.
18. "As seen in Task 2, all constellations are a Gaussian cloud" for -16 dB and below: Task 2 has no such plots.
19. Limitations: "caps separability regardless of SNR", "one simulated channel model" and "do not transfer" are
    stronger than the evidence in the notebook.
20. This whole cell was written by an earlier Claude session after reading the older analysis PDF.

## C. Task 3, other
21. Headings for the split (3.1) and normalization (3.2) have almost no explanation; the assignment asks to
    investigate and document preprocessing.
22. Model settings differ from the friend's: dropout 0.6 to 0.5, dense 256 to 128 (matches Table 1). Friend's test
    accuracy 0.5490, new run 0.5356. Do not mix the numbers in the report.
23. Removed or reduced from the friend's code: ModelCheckpoint, per-class accuracy file for selected SNRs,
    two timing measures, parts of the results summary. Check nothing requested was lost.
24. Zero-padding layers are not in Table 1; the claim that the original VT-CNN2 used them is unverified.
25. Saved weights file is 17.8 MB because it includes optimizer state (1,477,211 parameters, about 5.9 MB).
26. The `l2_frame` strategy is RMS (unit average power) normalization, not unit L2 norm. Check the wording.

## D. Task 1 and general
27. Task 1 answers were rewritten by Claude from the slides. Some links are inferences (frequency from changing
    phase; classifying at baseband; training across SNRs).
28. Unrequested extras the user chose to keep for now: the last sentence of the class-balance bullet and the I/Q
    min/max/mean/std printout.
29. Claude also removed signal statistics, the references list and simplified the setup cells. The assignment requires
    citing the dataset source (still linked in the notebook).
30. `README.md` is empty. Check that execution instructions, library versions and reproducibility meet the
    assignment. Colab used Python 3.13.16, TensorFlow 2.21.0, Keras 3.13.2.
31. The local run instruction lists libraries but was only partly tested (setup and Task 1-2 cells).
32. AI involvement: an Antigravity (Gemini) session built the merged notebook; Claude sessions edited it.
    The team should review the text and check course rules on AI use.

## E. Suggested replacement text from the last session (also verify)
33. The proposed 3.2 text says "compared on the validation set in Section 3.4". This breaks the no-"Section" rule;
    use "compared on the validation set only".
34. All proposed interpretation text was written from reading the plots; check each statement against the figures.

## Still required besides the notebook
- Executed notebook updated on Drive
- Trained weights and plots
- 6-8 page report
- 5-minute presentation and technical Q&A
