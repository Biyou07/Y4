"""Crop rows out of the Task 2 grid figures in outputs/ (pixels unchanged) for the report."""
from pathlib import Path
from PIL import Image

SRC = Path(__file__).resolve().parent.parent / "outputs/task3_vtcnn2/figures"
DST = Path(__file__).resolve().parent / "figs"
MODS = ["BPSK", "QPSK", "8PSK", "QAM16", "QAM64", "CPFSK", "AM-DSB", "WBFM"]
# file: (x0 to drop the y-label, header rows, [row y-ranges in grid order])
GRIDS = {
    "task2_constellations.png": (62, (119, 137), [(152, 645), (673, 1166), (1195, 1688), (1717, 2209),
                                                  (2238, 2731), (2760, 3252), (3281, 3774), (3803, 4295)]),
    "task2_time_both.png": (75, (111, 129), [(141, 447), (466, 764), (788, 1086), (1110, 1407),
                                             (1431, 1729), (1753, 2051), (2075, 2373), (2397, 2740)]),
    "task2_fft_spectra.png": (62, (111, 129), [(144, 438), (467, 761), (790, 1085), (1114, 1408),
                                               (1437, 1731), (1760, 2054), (2083, 2377), (2406, 2740)]),
}
for name, (x0, (h0, h1), rows) in GRIDS.items():
    im = Image.open(SRC / name)
    stem = name.removesuffix(".png")
    im.crop((x0, h0, im.width, h1)).save(DST / f"{stem}_header.png")
    for mod, (y0, y1) in zip(MODS, rows):
        im.crop((x0, y0, im.width, y1)).save(DST / f"{stem}_{mod}.png")
