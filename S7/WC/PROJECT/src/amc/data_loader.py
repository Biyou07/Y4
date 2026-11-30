"""Data loading and verification utilities for the RadioML RML2016.10a dataset."""

from __future__ import annotations

import pickle
from pathlib import Path

import numpy as np

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DATASET_PATH = PROJECT_ROOT / "dataset" / "RML2016.10a" / "RML2016.10a_dict.pkl"


def load_rml2016_raw(path: str | Path = DEFAULT_DATASET_PATH) -> dict[tuple[str, int], np.ndarray]:
    """Load the raw RML2016.10a pickle dictionary mapping (modulation, snr) -> ndarray."""
    file_path = Path(path)
    if not file_path.is_file():
        raise FileNotFoundError(f"Dataset file not found: {file_path}")

    # RML2016.10a was serialized with Python 2, so latin1 encoding is required in Python 3.
    with file_path.open("rb") as f:
        return pickle.load(f, encoding="latin1")
    


def unpack_rml2016(
    raw_data: dict[tuple[str, int], np.ndarray],
) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[str], list[int]]:
    """Unpack the raw RML2016.10a dict into stacked arrays (X, y, snrs) and sorted label lists."""
    mods = sorted({mod for mod, _ in raw_data})
    snr_levels = sorted({snr for _, snr in raw_data})
    mod_to_idx = {mod: idx for idx, mod in enumerate(mods)}

    x_chunks: list[np.ndarray] = []
    y_chunks: list[np.ndarray] = []
    snr_chunks: list[np.ndarray] = []

    for mod in mods:
        for snr in snr_levels:
            samples = raw_data[(mod, snr)]
            n = samples.shape[0]
            x_chunks.append(samples)
            y_chunks.append(np.full(n, mod_to_idx[mod], dtype=np.int64))
            snr_chunks.append(np.full(n, snr, dtype=np.int64))

    X = np.concatenate(x_chunks, axis=0)
    y = np.concatenate(y_chunks, axis=0)
    snrs = np.concatenate(snr_chunks, axis=0)
    return X, y, snrs, mods, snr_levels


def load_rml2016(
    path: str | Path = DEFAULT_DATASET_PATH,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, list[str], list[int]]:
    """Convenience wrapper to load and unpack RML2016.10a in one call."""
    return unpack_rml2016(load_rml2016_raw(path))


def verify_dataset(
    raw_data: dict[tuple[str, int], np.ndarray],
    path: str | Path = DEFAULT_DATASET_PATH,
) -> dict[str, object]:
    """Return file metadata and structural summary for Section 3.1 verification."""
    file_path = Path(path)
    mods = sorted({mod for mod, _ in raw_data})
    snr_levels = sorted({snr for _, snr in raw_data})
    first_arr = next(iter(raw_data.values()))
    counts = {k: v.shape[0] for k, v in raw_data.items()}

    return {
        "file_name": file_path.name,
        "file_format": "Python Pickle (.pkl)",
        "file_size_bytes": file_path.stat().st_size if file_path.is_file() else None,
        "num_keys": len(raw_data),
        "num_classes": len(mods),
        "classes": mods,
        "num_snrs": len(snr_levels),
        "snr_values": snr_levels,
        "total_observations": sum(counts.values()),
        "observation_shape": first_arr.shape[1:],
        "dtype": str(first_arr.dtype),
        "min_samples_per_pair": min(counts.values()),
        "max_samples_per_pair": max(counts.values()),
    }


if __name__ == "__main__":
    raw = load_rml2016_raw()
    info = verify_dataset(raw)
    size_mib = info["file_size_bytes"] / (1024**2) if info["file_size_bytes"] else 0.0
    print(f"File: {info['file_name']} ({info['file_format']}, {info['file_size_bytes']:,} bytes / {size_mib:.2f} MiB)")
    print(f"Classes ({info['num_classes']}): {info['classes']}")
    print(f"SNRs ({info['num_snrs']}): {info['snr_values']}")
    print(f"Total observations: {info['total_observations']:,}")
    print(f"Observation shape: {info['observation_shape']}, dtype: {info['dtype']}")
    print(f"Samples per (mod, snr) pair: min={info['min_samples_per_pair']}, max={info['max_samples_per_pair']}")
