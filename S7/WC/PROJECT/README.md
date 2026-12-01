# Automatic Modulation Classification Using Deep Learning (RML2016.10a)

Wireless Communication Networks and Systems, ENSIA 2026–2027. Semester project, intermediate assessment (Tasks 1–3).

## Contents of this folder

| File | What it is |
|---|---|
| `AMC_Intermediate_Tasks_1_to_3.ipynb` | The notebook, already executed on Colab: Task 1 (dataset exploration), Task 2 (signal visualization), Task 3 (data preparation and VT-CNN2 baseline). All outputs and plots are saved in it. |
| `colab_outputs.zip` | Everything the notebook wrote during that run: trained model and weights, metrics, figures (see below) |
| `RML2016.10a_dict.pkl` | The dataset (copy used by the notebook) |

## Dataset

RadioML `RML2016.10a` by DeepSig, https://www.deepsig.ai/datasets (CC BY-NC-SA 4.0).
File: `RML2016.10a_dict.pkl`, 640,919,653 bytes, 11 modulations × 20 SNRs (−20 to +18 dB) × 1,000 frames of shape (2, 128).

## How to view or run the notebook

- **To view the results:** open `AMC_Intermediate_Tasks_1_to_3.ipynb` with Google Colaboratory. No need to run anything; all outputs are saved.
- **To re-run it:** in Colab, choose *Runtime → Change runtime type → T4 GPU*, then *Runtime → Run all*. The notebook downloads the dataset from this folder automatically. A full run takes about 30 minutes (normalization study about 11 minutes, final training about 17 minutes). The new results are written to `/content/outputs/task3_vtcnn2/` in the Colab session.

## Reproducibility

- Seed `SEED = 42` for the data split and model initialization (`tf.keras.utils.set_random_seed`, reset before each model is built), with TensorFlow op determinism enabled.
- Stratified 70 / 15 / 15 split on (modulation, SNR); the indices are saved in `split_indices.npz`. The test set is used only for the final evaluation.
- Normalization (`l2_frame`) is per frame and uses no statistics from the validation or test sets.
- All hyperparameters are in the configuration cell of the notebook and are saved in `results_summary.json`.
- Versions used (Colab, Tesla T4): Python 3.13.16, TensorFlow 2.21.0, Keras 3.13.2, NumPy 2.4.6.

## Results (test set)

VT-CNN2 as in Table 1 of the assignment (dropout 0.5, Dense 128):

| Metric | Value |
|---|---|
| Accuracy | 0.5356 |
| Macro-F1 / precision / recall | 0.5461 / 0.6497 / 0.5356 |
| Mean accuracy, SNR ≥ 0 dB / < 0 dB | 0.7983 / 0.2729 |
| Parameters | 1,477,211 |
| Training time (T4) | 1,029 s, 60 epochs (best epoch 50) |

## Contents of `colab_outputs.zip` (`outputs/task3_vtcnn2/`)

- `vtcnn2_baseline.keras`, `vtcnn2_baseline.weights.h5`: trained model and weights; `vtcnn2_architecture.txt`: model summary
- `label_mapping.json`, `split_indices.npz`: label encoding and data split
- `results_summary.json`, `metrics_vs_snr.csv`, `accuracy_per_modulation_vs_snr.csv`, `confusion_matrices_counts.npz`: evaluation results
- `training_history.csv`, `computational_cost.csv`, `normalization_study.csv`, `normalization_statistics.csv`
- `figures/`: all plots from Tasks 1–3
