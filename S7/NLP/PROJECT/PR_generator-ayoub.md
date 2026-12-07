**Title:** Generator: reviewed data, check set, and the training + evaluation notebook

## Summary

This branch prepares everything for the generator model (#1), the model that writes a safe Darija reply in at most 80 words using only the health passages it is given:

1. **Reviewed data.** All 90 AI-written drafts and 38 dialogue rows were reviewed by a native speaker.
2. **A new check set.** It measures things dev cannot.
3. **One notebook** that trains and compares three models end to end.

The full training run is **in progress** on Khalil's 48 GB GPU. Results will come in a follow-up commit on this branch.

Closes #12. Part of #1: it stays open until the results and the final test are in.

## What changed

### 1. Native-speaker review (closes #12)
- **90 drafts (`source = draft`):**
  - 37 approved, 53 edited, 0 dropped;
  - fixed Darija wording, the scope closing line and the safety replies.
- **38 dialogue rows:**
  - 8 were flagged and fixed, and 30 were spot-checked;
  - I removed numbers that were not in the passages and added the emergency number where it was missing.
  - **Dev rows D-AK-148, 783, 784, 785 and D-SB-004 had invented years in their reference answers.** They are fixed, so dev scores from before this branch are not comparable.
- The test split was not touched.

### 2. Check set: `models/generator/check_set.jsonl` (35 rows)
Dev has no rows with French passages and no rows where the model should refuse, so neither could be measured. The check set adds:
- **20 rows with a French passage;**
- **15 fallback rows:** 5 dosage, 5 off-topic, 5 "no reliable information".

They were **moved out of `dataset.jsonl`**, so training on `split = train` can't pick them up by mistake (train 709 → 674; dev and test unchanged).

Limit: they come from the same sources as train, so their scores are optimistic.

### 3. Notebook: `models/generator/generator_pipeline.ipynb` (plan steps 2–6)
It runs top to bottom with no edits, using **Run All** or `sbatch run_pipeline.slurm`.

**Models** (2026 instruct releases, none gated):
- Qwen3.5-9B
- Gemma 4 12B
- Jais 3 7B

**For each model, the notebook:**
1. Checks the environment and that the models are downloaded.
2. **Prepares the data:**
   - drops the 18 opt-in multi-turn drafts and 3 grounding-flagged rows, leaving 653 training rows;
   - never reads test.
3. **Evaluates the untrained model** as the baseline.
4. **Trains LoRA:**
   - bf16, r = 16, alpha = 32, all linear layers, loss on the reply only;
   - **search:** 2 learning rates (1e-4 and 2e-4) × 1–3 epochs, with an adapter saved after every epoch.
5. **Scores every adapter** with identical greedy settings on three sets:
   - dev;
   - the check set;
   - a "wrong passage" set, where the reply should say it has no reliable information.
6. **Metrics:**
   - numbers not found in the passages;
   - correct fallback;
   - share of replies over 80 words;
   - Arabic script;
   - leaked thinking text;
   - chrF.
7. **Picks the best adapter per model.** The score is dev chrF minus penalties, and safety problems cost the most. It also flags over- or under-fitting.
8. **Writes the comparison:**
   - a before/after table and bar chart;
   - loss curves;
   - `review_20.csv`, 20 replies for hand rating;
   - `send_me_results.zip`.

**Rules for the team:**
- **`transformers` must stay at `5.13.0`.** Jais 3's own code silently writes garbage on newer versions. I checked this on Colab, and the notebook stops if the version is wrong.
- **Don't train from `build/sft`, and don't read `split = test`.** Test is used once, for the final run (step 7), after the winner is frozen.
- Outputs go to `models/generator/runs/`, which git ignores (adapters are hundreds of MB). The final adapter will be shared as a link.

## How it was tested
- **Colab T4:** all three models went through the whole pipeline on small subsets with no errors. That run used 4-bit and fp16; its scores mean nothing.
- **Khalil's GPU:** the same short trial passed with no errors, so the setup there works.
- **CPU:** a run with a tiny model checks the code after each change.

## Still to do (follow-up commits on this branch)
- [ ] Full run results: the before/after table, the chart and the winner per model
- [ ] Hand rating of `review_20.csv`, then freeze the winner
- [ ] Step 7: run on test once and report the result as is
- [ ] `predict.py`, `RESULTS.md`, and a link to the adapter
- [ ] Update the row counts in `models/generator/README.md`: they still show train = 709, but it is now 674

## Known limits
- Most training data is AI-written. An earlier audit judged about 16% of sampled answers materially wrong.
- Few high-danger rows, little code-switching and little French in train.
- "No numbers outside the passages" is an automatic check, not a full fact check.
