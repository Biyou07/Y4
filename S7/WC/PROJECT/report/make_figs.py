"""Draw the report figures at print size, from the dataset and the files saved by the notebook.

Same data and computations as notebooks/AMC_Intermediate_Tasks_1_to_3.ipynb; only the layout differs.
Each figure is saved at the size it has in the PDF, so the font sizes below are the printed sizes.
Run from the project root:  .venv/bin/python report/make_figs.py
"""
import pickle
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from matplotlib.ticker import MaxNLocator

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "outputs/task3_vtcnn2"
DST = Path(__file__).resolve().parent / "figs"

MODS = ["BPSK", "QPSK", "8PSK", "QAM16", "QAM64", "CPFSK", "AM-DSB", "WBFM"]
SNRS = [-10, 0, 10]
CM = 1 / 2.54
WIDTH = 17.8 * CM  # \textwidth

sns.set_theme(style="whitegrid")
plt.rcParams.update({
    "font.size": 9, "axes.titlesize": 10, "axes.titleweight": "bold", "axes.labelsize": 9,
    "xtick.labelsize": 8, "ytick.labelsize": 8, "legend.fontsize": 8.5,
    "axes.titlepad": 4, "axes.labelpad": 2, "xtick.major.pad": 0, "ytick.major.pad": 0,
    "pdf.fonttype": 42,
})


def save(fig, name):
    fig.savefig(DST / f"{name}.pdf", dpi=300)
    plt.close(fig)


def time_domain(data, height):
    fig, axes = plt.subplots(len(MODS), len(SNRS), figsize=(WIDTH, height * CM),
                             sharex=True, layout="constrained")
    fig.get_layout_engine().set(h_pad=0.01, w_pad=0.02, hspace=0.01, wspace=0.01)
    for i, mod in enumerate(MODS):
        lim = 1.15 * max(np.abs(data[(mod, s)][0]).max() for s in SNRS)
        for j, snr in enumerate(SNRS):
            ax, sig = axes[i, j], data[(mod, snr)][0]
            ax.plot(sig[0], color="#1f77b4", lw=1.0, label="In-phase I[n]")
            ax.plot(sig[1], color="#ff7f0e", lw=1.0, label="Quadrature Q[n]")
            ax.axhline(0, color="gray", lw=0.6, ls=":")
            ax.set(xlim=(0, 127), ylim=(-lim, lim))
            ax.yaxis.set_major_locator(MaxNLocator(3))
            ax.set_xticks([0, 32, 64, 96])
            if j:
                ax.tick_params(labelleft=False)
            else:
                ax.set_ylabel(mod, fontweight="bold")
            if i == 0:
                ax.set_title(f"SNR = {snr:+d} dB")
    fig.supxlabel("Sample index n", fontsize=9)
    fig.legend(*axes[0, 0].get_legend_handles_labels(), loc="outside upper center", ncol=2, frameon=False)
    save(fig, "time_domain")


def constellations(data, height):
    """Two blocks of 4 modulations (columns) x 3 SNRs (rows)."""
    fig = plt.figure(figsize=(WIDTH, height * CM), layout="constrained")
    fig.get_layout_engine().set(h_pad=0.01, w_pad=0.01, hspace=0.0, wspace=0.0)
    for block, mods in zip(fig.subfigures(2, 1, hspace=0.015), (MODS[:4], MODS[4:])):
        axes = block.subplots(len(SNRS), 4)
        for j, mod in enumerate(mods):
            pts = np.concatenate([data[(mod, s)][:20].reshape(-1) for s in SNRS])
            lim = max(0.015, float(np.percentile(np.abs(pts), 99.5)) * 1.2)
            for i, snr in enumerate(SNRS):
                ax, sig = axes[i, j], data[(mod, snr)][:20]
                ax.scatter(sig[:, 0].ravel(), sig[:, 1].ravel(), s=2.5, alpha=0.30, c="#2ca02c",
                           edgecolors="none", rasterized=True)
                ax.axhline(0, color="gray", lw=0.6, ls=":")
                ax.axvline(0, color="gray", lw=0.6, ls=":")
                ax.set(xlim=(-lim, lim), ylim=(-lim, lim))
                ax.xaxis.set_major_locator(MaxNLocator(3))
                ax.yaxis.set_major_locator(MaxNLocator(3))
                ax.tick_params(labelleft=False, labelbottom=i == len(SNRS) - 1, labelsize=7)
                ax.set_box_aspect(1)
                if i == 0:
                    ax.set_title(mod)
                if j == 0:
                    ax.set_ylabel(f"{snr:+d} dB", fontweight="bold")
    save(fig, "constellations")


def spectrum_db(signals):
    z = (signals[:, 0] + 1j * signals[:, 1]) * np.hanning(128)
    power = np.mean(np.abs(np.fft.fftshift(np.fft.fft(z, n=128), axes=-1)) ** 2, axis=0)
    db = 10 * np.log10(power + 1e-12)
    return db - db.max()


def spectra(data, height):
    freqs = np.fft.fftshift(np.fft.fftfreq(128))
    fig, axes = plt.subplots(2, 1, figsize=(WIDTH, height * CM), sharex=True, layout="constrained")
    groups = [("Linear digital modulations", MODS[:5]),
              ("Digital vs. FSK and analog modulations", ["BPSK", "CPFSK", "AM-DSB", "WBFM"])]
    for ax, (title, mods) in zip(axes, groups):
        for mod in mods:
            ax.plot(freqs, spectrum_db(data[(mod, 10)][:200]), lw=1.4, label=mod)
        ax.set(title=title, ylabel="Rel. magnitude (dB)", ylim=(-45, 2), xlim=(-0.5, 0.5))
        ax.legend(loc="upper right", ncol=2)
    axes[1].set_xlabel("Normalized frequency (f / Fs)")
    save(fig, "spectra")


def accuracy(height_overall, height_per_class):
    m = pd.read_csv(OUT / "metrics_vs_snr.csv")
    fig, ax = plt.subplots(figsize=(WIDTH, height_overall * CM), layout="constrained")
    ax.plot(m.SNR, m.accuracy, "o-", lw=1.8, ms=4, label="Accuracy (test)")
    ax.plot(m.SNR, m.macro_f1, "s--", lw=1.6, ms=4, label="Macro-F1 (test)")
    ax.axhline(1 / 11, color="gray", ls=":", label="Chance (0.091)")
    ax.set(xlabel="SNR (dB)", ylabel="Score", ylim=(0, 1), xticks=m.SNR,
           title="Overall accuracy and macro-F1 versus SNR")
    ax.legend(loc="upper left")
    save(fig, "accuracy_overall")

    p = pd.read_csv(OUT / "accuracy_per_modulation_vs_snr.csv", index_col=0)
    snrs = p.columns.astype(int)
    colors = sns.color_palette("tab10", 10) + [(0, 0, 0)]  # 11 distinct colours
    fig, ax = plt.subplots(figsize=(WIDTH, height_per_class * CM), layout="constrained")
    for (mod, row), color, marker in zip(p.iterrows(), colors, "osD^v<>PX*h"):
        ax.plot(snrs, row.values, marker=marker, ms=4, lw=1.4, color=color, label=mod)
    ax.set(xlabel="SNR (dB)", ylabel="Accuracy", ylim=(0, 1.02), xticks=snrs,
           title="Accuracy per modulation versus SNR")
    fig.legend(loc="outside right center", handlelength=2.2)
    save(fig, "accuracy_per_class")


def confusion(height):
    names = list(pd.read_csv(OUT / "accuracy_per_modulation_vs_snr.csv", index_col=0).index)
    m = pd.read_csv(OUT / "metrics_vs_snr.csv", index_col="SNR")
    counts = np.load(OUT / "confusion_matrices_counts.npz")
    fig, axes = plt.subplots(2, 2, figsize=(WIDTH, height * CM), sharex=True, sharey=True,
                             layout="constrained")
    fig.get_layout_engine().set(h_pad=0.03, w_pad=0.02)
    for ax, snr in zip(axes.ravel(), [-10, 0, 10, 18]):
        c = counts[f"snr_{snr}"]
        norm = c / c.sum(axis=1, keepdims=True)
        # "1.00" -> "1", "0.83" -> ".83", zeros left blank so the digits can be larger
        text = np.array([["" if v < 0.005 else "1" if v >= 0.995 else f"{v:.2f}"[1:] for v in r] for r in norm])
        sns.heatmap(norm, annot=text, fmt="", cmap="Blues", vmin=0, vmax=1, cbar=False, ax=ax,
                    xticklabels=names, yticklabels=names, annot_kws={"size": 7.5},
                    linewidths=0.4, linecolor="#d9d9d9")
        ax.set_title(f"{snr:+d} dB (acc. {m.accuracy[snr]:.3f}, F1 {m.macro_f1[snr]:.3f})", fontsize=9)
        ax.tick_params(axis="x", rotation=90, labelsize=7.5, length=0)
        ax.tick_params(axis="y", rotation=0, labelsize=7.5, length=0)
    fig.supxlabel("Predicted class", fontsize=9)
    fig.supylabel("True class", fontsize=9)
    save(fig, "confusion")


if __name__ == "__main__":
    with open(ROOT / "dataset/RML2016.10a/RML2016.10a_dict.pkl", "rb") as f:
        data = pickle.load(f, encoding="latin1")
    DST.mkdir(exist_ok=True)
    # heights in cm
    time_domain(data, 15.5)
    constellations(data, 19.2)
    spectra(data, 9.0)
    accuracy(5.1, 6.7)
    confusion(15.5)
