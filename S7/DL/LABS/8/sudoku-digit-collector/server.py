#!/usr/bin/env python3
"""Lightweight local server for Sudoku Digit Collector.

Serves the web UI and exports verified handwritten digits directly into
MNIST-compatible 0/..9/ dataset folders with metadata.csv.
"""

from __future__ import annotations

import argparse
import base64
import csv
import io
import json
import re
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from PIL import Image

APP_DIR = Path(__file__).resolve().parent
DEFAULT_DATASET_DIR = APP_DIR.parent / "dataset_sudoku"
DATA_URL_RE = re.compile(r"^data:image/png;base64,([A-Za-z0-9+/=]+)$")


def decode_png(data_url: str, grayscale: bool = False) -> Image.Image:
    match = DATA_URL_RE.match(data_url.strip())
    if not match:
        raise ValueError("Invalid PNG data URL")
    raw = base64.b64decode(match.group(1))
    img = Image.open(io.BytesIO(raw))
    return img.convert("L") if grayscale else img.convert("RGB")


def sanitize_token(value: str, fallback: str = "item") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "_", str(value or ""))
    return cleaned.strip("_") or fallback


def save_export(payload: dict, output_root: Path) -> dict:
    fmt = payload.get("format", "both")
    if fmt not in {"both", "mnist28", "raw280"}:
        raise ValueError(f"Unsupported export format: {fmt}")

    samples = payload.get("samples", [])
    if not isinstance(samples, list) or not samples:
        raise ValueError("No samples provided")

    output_root.mkdir(parents=True, exist_ok=True)
    batch_tag = time.strftime("%Y%m%d_%H%M%S")
    counts = {str(d): 0 for d in range(10)}
    saved_count = 0

    meta_path = output_root / "metadata.csv"
    write_header = not meta_path.exists()
    meta_rows = []

    for idx, sample in enumerate(samples, start=1):
        label = int(sample["label"])
        if label < 0 or label > 9:
            raise ValueError(f"Invalid digit label: {label}")

        writer = sanitize_token(sample.get("writerId", "writer_1"), "writer_1")
        split = sanitize_token(sample.get("split", "train_set1"), "train_set1")
        fname = f"{writer}_{split}_{batch_tag}_{idx:04d}.png"

        if fmt in {"both", "mnist28"}:
            sub = output_root / "mnist_28x28" / str(label) if fmt == "both" else output_root / str(label)
            sub.mkdir(parents=True, exist_ok=True)
            img28 = decode_png(sample["mnist28"], grayscale=True).resize((28, 28), Image.Resampling.BILINEAR)
            img28.save(sub / fname, format="PNG")

        if fmt in {"both", "raw280"}:
            sub = output_root / "raw_280x280" / str(label) if fmt == "both" else output_root / str(label)
            sub.mkdir(parents=True, exist_ok=True)
            img280 = decode_png(sample["raw280"], grayscale=True)
            img280.save(sub / fname, format="PNG")

        counts[str(label)] += 1
        saved_count += 1
        meta_rows.append([
            fname,
            label,
            sample.get("targetDigit", label),
            bool(sample.get("isSudokuCorrect", True)),
            sample.get("source", "sudoku"),
            sample.get("cell", ""),
            writer,
            split,
            sample.get("mode", ""),
            sample.get("strokeWidth", ""),
            sample.get("timestamp", ""),
            fmt,
        ])

    with meta_path.open("a", newline="", encoding="utf-8") as fh:
        writer_csv = csv.writer(fh)
        if write_header:
            writer_csv.writerow([
                "filename",
                "label",
                "target_digit",
                "is_sudoku_correct",
                "source",
                "cell",
                "writer_id",
                "split",
                "mode",
                "stroke_width",
                "timestamp",
                "export_format",
            ])
        writer_csv.writerows(meta_rows)

    summary = ", ".join(f"{d}:{counts[str(d)]}" for d in range(10) if counts[str(d)] > 0)
    return {
        "saved_count": saved_count,
        "output_dir": str(output_root),
        "per_class_counts": counts,
        "summary": summary,
    }


def make_handler(output_root: Path):
    class CollectorHandler(SimpleHTTPRequestHandler):
        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(APP_DIR), **kwargs)

        def log_message(self, format: str, *args) -> None:
            # Keep server output clean
            return

        def _send_json(self, status: int, body: dict) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_POST(self) -> None:
            if self.path != "/api/export":
                self._send_json(404, {"error": "Not found"})
                return

            try:
                length = int(self.headers.get("Content-Length", "0"))
                raw = self.rfile.read(length)
                payload = json.loads(raw.decode("utf-8"))
                result = save_export(payload, output_root)
                self._send_json(200, result)
            except Exception as exc:
                self._send_json(400, {"error": str(exc)})

    return CollectorHandler


def main() -> None:
    parser = argparse.ArgumentParser(description="Run Sudoku Digit Collector server.")
    parser.add_argument("--host", default="127.0.0.1", help="Bind address (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8000, help="Port (default: 8000)")
    parser.add_argument(
        "--out",
        type=Path,
        default=DEFAULT_DATASET_DIR,
        help=f"Output dataset directory (default: {DEFAULT_DATASET_DIR})",
    )
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), make_handler(args.out.resolve()))
    print(f"Sudoku Digit Collector running at http://{args.host}:{args.port}")
    print(f"Dataset export directory: {args.out.resolve()}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
        server.server_close()


if __name__ == "__main__":
    main()
