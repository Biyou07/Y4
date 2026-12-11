#!/usr/bin/env python3
"""ENSIA Digit Arcade server with private SQLite + disk dataset storage and Admin API.

- Public routes serve ONLY the player arcade UI and silent digit submission (/api/collect).
- Player UI receives zero dataset statistics or collection details.
- Admin Dashboard (/admin) and /api/admin/* require the persistent Admin Key.
- Data is persisted immediately on disk under --data-dir (default: ../arcade_vault).
"""

from __future__ import annotations

import argparse
import base64
import csv
import io
import json
import math
import os
import re
import secrets
import shutil
import socket
import sqlite3
import statistics
import threading
import time
import urllib.parse
import zipfile
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from PIL import Image, ImageDraw

APP_DIR = Path(__file__).resolve().parent
DEFAULT_VAULT_DIR = APP_DIR.parent / "arcade_vault"
DATA_URL_RE = re.compile(r"^data:image/png;base64,([A-Za-z0-9+/=]+)$")
ALLOWED_GAMES = {"digit_drop", "mystery_ensia", "bomb_defusal"}
ALLOWED_SPLITS = {"train_set1", "test_set2"}


def sanitize_token(value: str, fallback: str = "item") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_-]", "_", str(value or ""))
    return cleaned.strip("_")[:32] or fallback


def decode_png(data_url: str) -> Image.Image:
    match = DATA_URL_RE.match(str(data_url or "").strip())
    if not match:
        raise ValueError("Invalid PNG data URL")
    raw = base64.b64decode(match.group(1))
    if len(raw) > 2_000_000:
        raise ValueError("Image payload too large")
    return Image.open(io.BytesIO(raw)).convert("L")


def get_lan_ip() -> str:
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"


def load_or_create_admin_key(vault_dir: Path, override_key: str | None) -> str:
    vault_dir.mkdir(parents=True, exist_ok=True)
    key_file = vault_dir / ".admin_key"
    if override_key:
        return override_key.strip()
    env_key = os.environ.get("ARCADE_ADMIN_KEY", "").strip()
    if env_key:
        return env_key
    if key_file.exists():
        stored = key_file.read_text(encoding="utf-8").strip()
        if stored:
            return stored
    generated = secrets.token_urlsafe(12)
    key_file.write_text(generated + "\n", encoding="utf-8")
    try:
        os.chmod(key_file, 0o600)
    except OSError:
        pass
    return generated


class VaultStore:
    """Thread-safe SQLite + filesystem dataset vault."""

    def __init__(self, vault_dir: Path) -> None:
        self.vault_dir = vault_dir
        self.mnist_dir = vault_dir / "mnist_28x28"
        self.raw_dir = vault_dir / "raw_280x280"
        self.db_path = vault_dir / "arcade.db"
        self.meta_path = vault_dir / "metadata.csv"
        self._lock = threading.Lock()

        self.vault_dir.mkdir(parents=True, exist_ok=True)
        for d in range(10):
            (self.mnist_dir / str(d)).mkdir(parents=True, exist_ok=True)
            (self.raw_dir / str(d)).mkdir(parents=True, exist_ok=True)

        self.conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        with self._lock:
            self.conn.execute("PRAGMA journal_mode=WAL;")
            self.conn.execute(
                """
                CREATE TABLE IF NOT EXISTS samples (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    filename TEXT NOT NULL,
                    label INTEGER NOT NULL CHECK(label >= 0 AND label <= 9),
                    game TEXT NOT NULL,
                    detail TEXT DEFAULT '',
                    player_id TEXT NOT NULL,
                    device TEXT DEFAULT 'unknown',
                    split TEXT NOT NULL DEFAULT 'train_set1',
                    stroke_width INTEGER DEFAULT 18,
                    mean_intensity REAL DEFAULT 0,
                    active_pct REAL DEFAULT 0,
                    created_at TEXT NOT NULL
                )
                """
            )
            cols = {r[1] for r in self.conn.execute("PRAGMA table_info(samples)").fetchall()}
            if "mean_intensity" not in cols:
                self.conn.execute("ALTER TABLE samples ADD COLUMN mean_intensity REAL DEFAULT 0")
            if "active_pct" not in cols:
                self.conn.execute("ALTER TABLE samples ADD COLUMN active_pct REAL DEFAULT 0")
            self.conn.execute(
                """
                CREATE TABLE IF NOT EXISTS scores (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    player_id TEXT NOT NULL,
                    nickname TEXT NOT NULL,
                    game TEXT NOT NULL,
                    score INTEGER NOT NULL,
                    metric TEXT DEFAULT '',
                    created_at TEXT NOT NULL
                )
                """
            )
            self.conn.commit()
            self._backfill_ink_stats_locked()
            self._sync_metadata_csv_locked()

    @staticmethod
    def _compute_ink_stats(img28: Image.Image) -> tuple[float, float]:
        pixels = list(img28.getdata())
        if not pixels:
            return 0.0, 0.0
        mean_val = sum(pixels) / len(pixels)
        active = sum(1 for p in pixels if p > 25)
        return round(mean_val, 2), round((active / len(pixels)) * 100.0, 2)

    def _backfill_ink_stats_locked(self) -> None:
        rows = self.conn.execute(
            "SELECT id, filename, label FROM samples WHERE mean_intensity = 0 AND active_pct = 0"
        ).fetchall()
        for r in rows:
            p = self.mnist_dir / str(r["label"]) / r["filename"]
            if p.exists():
                with Image.open(p) as im:
                    m, a = self._compute_ink_stats(im.convert("L"))
                self.conn.execute(
                    "UPDATE samples SET mean_intensity = ?, active_pct = ? WHERE id = ?",
                    (m, a, r["id"]),
                )
        if rows:
            self.conn.commit()

    def close(self) -> None:
        with self._lock:
            self.conn.close()

    def submit_score(self, payload: dict) -> dict:
        game = str(payload.get("game", ""))
        if game not in ALLOWED_GAMES:
            raise ValueError("Unknown game")
        player_id = sanitize_token(payload.get("player_id", "anon"), "anon")
        raw_nick = re.sub(r"[^a-zA-Z0-9 _.-]", "", str(payload.get("nickname", "")).strip())[:18]
        nickname = raw_nick or player_id
        score = max(0, int(payload.get("score", 0)))
        metric = str(payload.get("metric", ""))[:32]
        created_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

        with self._lock:
            # Keep player's latest nickname synced across their scores
            self.conn.execute(
                "UPDATE scores SET nickname = ? WHERE player_id = ?",
                (nickname, player_id),
            )
            if score > 0:
                self.conn.execute(
                    """
                    INSERT INTO scores (player_id, nickname, game, score, metric, created_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (player_id, nickname, game, score, metric, created_at),
                )
            self.conn.commit()
        return self.get_leaderboard(game=game, player_id=player_id)

    def get_leaderboard(self, game: str, player_id: str = "") -> dict:
        if game not in ALLOWED_GAMES:
            raise ValueError("Unknown game")
        with self._lock:
            rows = self.conn.execute(
                """
                SELECT s.player_id,
                       s.nickname,
                       s.score AS best_score,
                       s.metric,
                       s.created_at
                FROM scores s
                INNER JOIN (
                    SELECT player_id, MAX(score) AS max_score
                    FROM scores
                    WHERE game = ?
                    GROUP BY player_id
                ) best
                ON s.player_id = best.player_id AND s.score = best.max_score AND s.game = ?
                GROUP BY s.player_id
                ORDER BY best_score DESC, MIN(s.id) ASC
                """,
                (game, game),
            ).fetchall()

        board = []
        my_best = 0
        my_rank = None
        for idx, r in enumerate(rows, start=1):
            entry = {
                "rank": idx,
                "nickname": r["nickname"],
                "score": int(r["best_score"]),
                "metric": r["metric"],
                "is_me": bool(player_id and r["player_id"] == player_id),
            }
            if entry["is_me"]:
                my_best = entry["score"]
                my_rank = idx
            if idx <= 10:
                board.append(entry)

        return {
            "game": game,
            "entries": board,
            "total_players": len(rows),
            "my_best": my_best,
            "my_rank": my_rank,
        }

    def _sync_metadata_csv_locked(self) -> None:
        rows = self.conn.execute(
            "SELECT id, filename, label, game, detail, player_id, device, split, "
            "stroke_width, mean_intensity, active_pct, created_at "
            "FROM samples ORDER BY id ASC"
        ).fetchall()
        with self.meta_path.open("w", newline="", encoding="utf-8") as fh:
            w = csv.writer(fh)
            w.writerow([
                "id", "filename", "label", "game", "detail", "player_id", "device",
                "split", "stroke_width", "mean_intensity", "active_pct", "created_at"
            ])
            for r in rows:
                w.writerow([
                    r["id"], r["filename"], r["label"], r["game"], r["detail"],
                    r["player_id"], r["device"], r["split"], r["stroke_width"],
                    r["mean_intensity"], r["active_pct"], r["created_at"]
                ])

    def collect(self, payload: dict) -> dict:
        label = int(payload["label"])
        if label < 0 or label > 9:
            raise ValueError("Label must be 0..9")

        game = str(payload.get("game", "digit_drop"))
        if game not in ALLOWED_GAMES:
            raise ValueError("Unknown game")

        player_id = sanitize_token(payload.get("player_id", "anon"), "anon")
        device = sanitize_token(payload.get("device", "unknown"), "unknown")
        detail = str(payload.get("detail", ""))[:80]
        stroke_width = int(payload.get("stroke_width", 18))
        created_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())

        img28 = decode_png(payload["mnist28"]).resize((28, 28), Image.Resampling.BILINEAR)
        img280 = decode_png(payload["raw280"]).resize((280, 280), Image.Resampling.BILINEAR)
        mean_intensity, active_pct = self._compute_ink_stats(img28)

        stamp = time.strftime("%Y%m%d_%H%M%S")
        nonce = secrets.token_hex(3)
        filename = f"{player_id}_{game}_{stamp}_{nonce}.png"

        with self._lock:
            img28.save(self.mnist_dir / str(label) / filename, format="PNG")
            img280.save(self.raw_dir / str(label) / filename, format="PNG")
            cur = self.conn.execute(
                """
                INSERT INTO samples (
                    filename, label, game, detail, player_id, device, split,
                    stroke_width, mean_intensity, active_pct, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?, 'train_set1', ?, ?, ?, ?)
                """,
                (filename, label, game, detail, player_id, device, stroke_width, mean_intensity, active_pct, created_at),
            )
            self.conn.commit()
            row_id = cur.lastrowid
            with self.meta_path.open("a", newline="", encoding="utf-8") as fh:
                csv.writer(fh).writerow([
                    row_id, filename, label, game, detail, player_id, device,
                    "train_set1", stroke_width, mean_intensity, active_pct, created_at
                ])

            hint_digit = self._pick_balanced_digit_locked()
        return {"ok": True, "next_hint": hint_digit}

    def _pick_balanced_digit_locked(self) -> int:
        counts = {d: 0 for d in range(10)}
        for r in self.conn.execute("SELECT label, COUNT(*) AS c FROM samples GROUP BY label"):
            counts[int(r["label"])] = int(r["c"])
        min_c = min(counts.values())
        candidates = [d for d, c in counts.items() if c <= min_c + 1]
        return secrets.choice(candidates)

    def get_balance_batch(self, size: int = 12) -> list[int]:
        with self._lock:
            counts = {d: 0 for d in range(10)}
            for r in self.conn.execute("SELECT label, COUNT(*) AS c FROM samples GROUP BY label"):
                counts[int(r["label"])] = int(r["c"])
        min_c = min(counts.values())
        low = [d for d, c in counts.items() if c <= min_c + 2]
        batch = []
        for _ in range(size):
            pool = low if secrets.randbelow(10) < 7 else list(range(10))
            batch.append(secrets.choice(pool))
        return batch

    def admin_summary(self) -> dict:
        with self._lock:
            total = self.conn.execute("SELECT COUNT(*) FROM samples").fetchone()[0]
            by_label = {str(d): 0 for d in range(10)}
            for r in self.conn.execute("SELECT label, COUNT(*) AS c FROM samples GROUP BY label"):
                by_label[str(r["label"])] = int(r["c"])

            by_game = {"digit_drop": 0, "mystery_ensia": 0, "bomb_defusal": 0}
            for r in self.conn.execute("SELECT game, COUNT(*) AS c FROM samples GROUP BY game"):
                by_game[r["game"]] = int(r["c"])

            by_split = {"train_set1": 0, "test_set2": 0}
            for r in self.conn.execute("SELECT split, COUNT(*) AS c FROM samples GROUP BY split"):
                by_split[r["split"]] = int(r["c"])

            class_matrix = []
            for d in range(10):
                row = self.conn.execute(
                    """
                    SELECT
                        COUNT(*) AS total,
                        SUM(CASE WHEN split='train_set1' THEN 1 ELSE 0 END) AS train_set1,
                        SUM(CASE WHEN split='test_set2' THEN 1 ELSE 0 END) AS test_set2,
                        SUM(CASE WHEN game='digit_drop' THEN 1 ELSE 0 END) AS digit_drop,
                        SUM(CASE WHEN game='mystery_ensia' THEN 1 ELSE 0 END) AS mystery_ensia,
                        SUM(CASE WHEN game='bomb_defusal' THEN 1 ELSE 0 END) AS bomb_defusal,
                        AVG(mean_intensity) AS avg_intensity,
                        AVG(active_pct) AS avg_active_pct
                    FROM samples WHERE label = ?
                    """,
                    (d,),
                ).fetchone()
                cnt = int(row["total"] or 0)
                class_matrix.append({
                    "digit": d,
                    "total": cnt,
                    "train_set1": int(row["train_set1"] or 0),
                    "test_set2": int(row["test_set2"] or 0),
                    "share_pct": round((cnt / total) * 100.0, 1) if total else 0.0,
                    "digit_drop": int(row["digit_drop"] or 0),
                    "mystery_ensia": int(row["mystery_ensia"] or 0),
                    "bomb_defusal": int(row["bomb_defusal"] or 0),
                    "avg_intensity": round(float(row["avg_intensity"] or 0.0), 1),
                    "avg_active_pct": round(float(row["avg_active_pct"] or 0.0), 1),
                })

            by_device = {}
            for r in self.conn.execute("SELECT device, COUNT(*) AS c FROM samples GROUP BY device ORDER BY c DESC"):
                by_device[r["device"]] = int(r["c"])

            by_stroke = {}
            for r in self.conn.execute("SELECT stroke_width, COUNT(*) AS c FROM samples GROUP BY stroke_width ORDER BY stroke_width ASC"):
                by_stroke[str(r["stroke_width"])] = int(r["c"])

            by_day = {}
            for r in self.conn.execute("SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS c FROM samples GROUP BY day ORDER BY day ASC"):
                by_day[r["day"]] = int(r["c"])

            span = self.conn.execute(
                "SELECT MIN(created_at) AS first_ts, MAX(created_at) AS last_ts, "
                "AVG(mean_intensity) AS avg_int, AVG(active_pct) AS avg_act FROM samples"
            ).fetchone()

            players = []
            for r in self.conn.execute(
                """
                SELECT player_id,
                       MAX(device) AS device,
                       COUNT(*) AS count,
                       SUM(CASE WHEN split='test_set2' THEN 1 ELSE 0 END) AS test_count,
                       MIN(created_at) AS first_seen,
                       MAX(created_at) AS last_seen
                FROM samples
                GROUP BY player_id
                ORDER BY count DESC, last_seen DESC
                """
            ):
                players.append(dict(r))

        counts_list = [m["total"] for m in class_matrix]
        min_c = min(counts_list) if counts_list else 0
        max_c = max(counts_list) if counts_list else 0
        mean_c = round(sum(counts_list) / 10.0, 2) if total else 0.0
        std_c = round(statistics.pstdev(counts_list), 2) if total else 0.0
        imbalance_ratio = round(max_c / min_c, 2) if min_c > 0 else (None if max_c == 0 else float("inf"))

        set1_under_20 = [m["digit"] for m in class_matrix if m["train_set1"] < 20]
        set2_under_5 = [m["digit"] for m in class_matrix if m["test_set2"] < 5]

        player_counts = [p["count"] for p in players]
        top_player = players[0] if players else None
        top_share = round((top_player["count"] / total) * 100.0, 1) if (top_player and total) else 0.0
        median_player = round(statistics.median(player_counts), 1) if player_counts else 0.0

        return {
            "total": total,
            "vault_dir": str(self.vault_dir),
            "by_label": by_label,
            "by_game": by_game,
            "by_split": by_split,
            "class_matrix": class_matrix,
            "balance_metrics": {
                "min_count": min_c,
                "max_count": max_c,
                "mean_count": mean_c,
                "std_dev": std_c,
                "imbalance_ratio": imbalance_ratio if imbalance_ratio != float("inf") else "inf",
                "set1_ready_classes": 10 - len(set1_under_20),
                "set2_ready_classes": 10 - len(set2_under_5),
                "underrepresented_set1": set1_under_20,
                "underrepresented_set2": set2_under_5,
            },
            "bias_metrics": {
                "by_device": by_device,
                "by_stroke_width": by_stroke,
                "by_day": by_day,
                "unique_players": len(players),
                "top_player_id": top_player["player_id"] if top_player else None,
                "top_player_count": top_player["count"] if top_player else 0,
                "top_player_share_pct": top_share,
                "median_per_player": median_player,
                "first_timestamp": span["first_ts"] if span else None,
                "last_timestamp": span["last_ts"] if span else None,
                "global_avg_intensity": round(float(span["avg_int"] or 0.0), 1),
                "global_avg_active_pct": round(float(span["avg_act"] or 0.0), 1),
            },
            "players": players,
        }

    def build_sample_grid_png(self, cols: int = 8, split: str = "all") -> bytes:
        cols = max(1, min(12, cols))
        tile_sz = 56
        pad = 6
        label_w = 34
        width = label_w + cols * (tile_sz + pad) + pad
        height = 10 * (tile_sz + pad) + pad

        canvas = Image.new("RGB", (width, height), (11, 17, 32))
        draw = ImageDraw.Draw(canvas)

        with self._lock:
            for d in range(10):
                y = pad + d * (tile_sz + pad)
                draw.text((10, y + tile_sz // 2 - 5), str(d), fill=(56, 189, 248))
                query = "SELECT filename FROM samples WHERE label = ?"
                params: list = [d]
                if split in ALLOWED_SPLITS:
                    query += " AND split = ?"
                    params.append(split)
                query += " ORDER BY id DESC LIMIT ?"
                params.append(cols)
                rows = self.conn.execute(query, params).fetchall()
                for c_idx in range(cols):
                    x = label_w + pad + c_idx * (tile_sz + pad)
                    draw.rectangle([x - 1, y - 1, x + tile_sz, y + tile_sz], outline=(42, 58, 92))
                    if c_idx < len(rows):
                        p = self.mnist_dir / str(d) / rows[c_idx]["filename"]
                        if p.exists():
                            with Image.open(p) as im:
                                scaled = im.convert("RGB").resize((tile_sz, tile_sz), Image.Resampling.NEAREST)
                            canvas.paste(scaled, (x, y))

        out = io.BytesIO()
        canvas.save(out, format="PNG")
        return out.getvalue()

    def build_markdown_report(self) -> str:
        s = self.admin_summary()
        total = s["total"]
        bm = s["balance_metrics"]
        bias = s["bias_metrics"]
        lines = [
            "# Lab 8 Dataset Statistics Report — ENSIA Digit Arcade",
            "",
            "## 1. Overview & Lab 8 Targets",
            f"- **Total Samples:** {total}",
            f"- **Set 1 (Train/Eval):** {s['by_split']['train_set1']} / 200 recommended ({bm['set1_ready_classes']}/10 classes >= 20)",
            f"- **Set 2 (Independent Test):** {s['by_split']['test_set2']} / 50–100 recommended ({bm['set2_ready_classes']}/10 classes >= 5)",
            f"- **Collection Window:** {bias['first_timestamp'] or 'N/A'} to {bias['last_timestamp'] or 'N/A'}",
            "",
            "## 2. Per-Class Distribution & Ink Statistics",
            "| Digit | Total | Set 1 | Set 2 | Share % | Digit Drop | Mystery ENSIA | Bomb Defusal | Avg Intensity | Active Pixels % |",
            "| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |",
        ]
        for m in s["class_matrix"]:
            lines.append(
                f"| {m['digit']} | {m['total']} | {m['train_set1']} | {m['test_set2']} | {m['share_pct']}% | "
                f"{m['digit_drop']} | {m['mystery_ensia']} | {m['bomb_defusal']} | {m['avg_intensity']} | {m['avg_active_pct']}% |"
            )

        lines.extend([
            "",
            "## 3. Balance, Bias & Difficulty Factors",
            f"- **Class Balance:** min={bm['min_count']}, max={bm['max_count']}, mean={bm['mean_count']}, std={bm['std_dev']}, max/min ratio={bm['imbalance_ratio']}",
            f"- **Unique Contributors:** {bias['unique_players']} anonymous writers (median {bias['median_per_player']} digits/writer; top writer: {bias['top_player_count']} samples / {bias['top_player_share_pct']}%)",
            f"- **Devices:** " + (", ".join(f"{k}: {v} ({round(v/total*100, 1)}%)" for k, v in bias["by_device"].items()) if total else "none"),
            f"- **Capture Modes:** Digit Drop (fast arcade)={s['by_game'].get('digit_drop', 0)}, Bomb Defusal (timed)={s['by_game'].get('bomb_defusal', 0)}, Mystery ENSIA (calm)={s['by_game'].get('mystery_ensia', 0)}",
            f"- **Pen Stroke Widths (px):** " + (", ".join(f"{k}px: {v}" for k, v in bias["by_stroke_width"].items()) if total else "none"),
            f"- **Image Ink Metrics:** global mean intensity={bias['global_avg_intensity']}/255, active pixels (>25)={bias['global_avg_active_pct']}%",
            "",
            "## 4. Preprocessing & Folder Structure",
            "- Format: `28x28` grayscale PNG (`L`), white foreground on black background, aspect-preserving scale into `20x20` + center-of-mass centering (raw `280x280` also retained).",
            "- Folder structure: `dataset_arcade/mnist_28x28/0..9/` and `dataset_arcade/raw_280x280/0..9/` + `metadata.csv`.",
        ])
        return "\n".join(lines) + "\n"

    def admin_samples(self, label: str = "all", game: str = "all", split: str = "all", player: str = "all", limit: int = 120, offset: int = 0) -> dict:
        where = []
        params: list = []
        if label != "all":
            where.append("label = ?")
            params.append(int(label))
        if game != "all":
            where.append("game = ?")
            params.append(game)
        if split != "all":
            where.append("split = ?")
            params.append(split)
        if player != "all":
            where.append("player_id = ?")
            params.append(player)

        clause = ("WHERE " + " AND ".join(where)) if where else ""
        with self._lock:
            total_filtered = self.conn.execute(f"SELECT COUNT(*) FROM samples {clause}", params).fetchone()[0]
            rows = self.conn.execute(
                f"SELECT * FROM samples {clause} ORDER BY id DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
        return {"total": total_filtered, "samples": [dict(r) for r in rows]}

    def get_image_path(self, sample_id: int, kind: str) -> Path | None:
        if kind not in {"mnist28", "raw280"}:
            return None
        with self._lock:
            row = self.conn.execute("SELECT filename, label FROM samples WHERE id = ?", (sample_id,)).fetchone()
        if not row:
            return None
        base = self.mnist_dir if kind == "mnist28" else self.raw_dir
        path = base / str(row["label"]) / row["filename"]
        return path if path.exists() else None

    def relabel_sample(self, sample_id: int, new_label: int) -> dict:
        if new_label < 0 or new_label > 9:
            raise ValueError("new_label must be 0..9")
        with self._lock:
            row = self.conn.execute("SELECT id, filename, label FROM samples WHERE id = ?", (sample_id,)).fetchone()
            if not row:
                raise ValueError("Sample not found")
            old_label = int(row["label"])
            if old_label != new_label:
                for base in (self.mnist_dir, self.raw_dir):
                    src = base / str(old_label) / row["filename"]
                    dst = base / str(new_label) / row["filename"]
                    if src.exists():
                        shutil.move(str(src), str(dst))
                self.conn.execute("UPDATE samples SET label = ? WHERE id = ?", (new_label, sample_id))
                self.conn.commit()
                self._sync_metadata_csv_locked()
        return {"ok": True, "id": sample_id, "label": new_label}

    def delete_samples(self, ids: list[int]) -> dict:
        clean_ids = [int(i) for i in ids]
        if not clean_ids:
            return {"ok": True, "deleted": 0}
        placeholders = ",".join("?" for _ in clean_ids)
        with self._lock:
            rows = self.conn.execute(f"SELECT id, filename, label FROM samples WHERE id IN ({placeholders})", clean_ids).fetchall()
            for r in rows:
                for base in (self.mnist_dir, self.raw_dir):
                    p = base / str(r["label"]) / r["filename"]
                    if p.exists():
                        p.unlink()
            self.conn.execute(f"DELETE FROM samples WHERE id IN ({placeholders})", clean_ids)
            self.conn.commit()
            self._sync_metadata_csv_locked()
        return {"ok": True, "deleted": len(rows)}

    def set_split(self, split: str, player_id: str | None = None, ids: list[int] | None = None) -> dict:
        if split not in ALLOWED_SPLITS:
            raise ValueError("Invalid split")
        with self._lock:
            if player_id:
                cur = self.conn.execute("UPDATE samples SET split = ? WHERE player_id = ?", (split, player_id))
            elif ids:
                clean_ids = [int(i) for i in ids]
                ph = ",".join("?" for _ in clean_ids)
                cur = self.conn.execute(f"UPDATE samples SET split = ? WHERE id IN ({ph})", [split, *clean_ids])
            else:
                raise ValueError("Provide player_id or ids")
            self.conn.commit()
            self._sync_metadata_csv_locked()
            updated = cur.rowcount
        return {"ok": True, "updated": updated, "split": split}

    def build_zip_bytes(self, fmt: str = "both", split: str = "all") -> bytes:
        if fmt not in {"both", "mnist28", "raw280"}:
            raise ValueError("Invalid format")
        if split not in {"all", "train_set1", "test_set2"}:
            raise ValueError("Invalid split")

        with self._lock:
            query = "SELECT * FROM samples"
            params: list = []
            if split != "all":
                query += " WHERE split = ?"
                params.append(split)
            query += " ORDER BY id ASC"
            rows = [dict(r) for r in self.conn.execute(query, params).fetchall()]

        buf = io.BytesIO()
        csv_buf = io.StringIO()
        csv_w = csv.writer(csv_buf)
        csv_w.writerow(["id", "filename", "label", "game", "detail", "player_id", "device", "split", "stroke_width", "created_at"])

        with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for r in rows:
                lbl = str(r["label"])
                fn = r["filename"]
                if fmt in {"both", "mnist28"}:
                    src = self.mnist_dir / lbl / fn
                    if src.exists():
                        arc = f"dataset_arcade/mnist_28x28/{lbl}/{fn}" if fmt == "both" else f"dataset_arcade/{lbl}/{fn}"
                        zf.write(src, arcname=arc)
                if fmt in {"both", "raw280"}:
                    src = self.raw_dir / lbl / fn
                    if src.exists():
                        arc = f"dataset_arcade/raw_280x280/{lbl}/{fn}" if fmt == "both" else f"dataset_arcade/{lbl}/{fn}"
                        zf.write(src, arcname=arc)
                csv_w.writerow([
                    r["id"], fn, r["label"], r["game"], r["detail"],
                    r["player_id"], r["device"], r["split"], r["stroke_width"], r["created_at"]
                ])
            zf.writestr("dataset_arcade/metadata.csv", csv_buf.getvalue())

        return buf.getvalue()


def make_handler(store: VaultStore, admin_key: str):
    class ArcadeHandler(SimpleHTTPRequestHandler):
        extensions_map = {
            **SimpleHTTPRequestHandler.extensions_map,
            ".webp": "image/webp",
            ".json": "application/json",
        }

        def __init__(self, *args, **kwargs):
            super().__init__(*args, directory=str(APP_DIR), **kwargs)

        def log_message(self, format: str, *args) -> None:
            return

        def list_directory(self, path):
            self.send_error(404, "Not found")
            return None

        def _send_json(self, status: int, body: dict) -> None:
            raw = json.dumps(body).encode("utf-8")
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(raw)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(raw)

        def _send_bytes(self, status: int, content_type: str, data: bytes, extra_headers: dict | None = None) -> None:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.end_headers()
            self.wfile.write(data)

        def _read_json(self) -> dict:
            length = int(self.headers.get("Content-Length", "0"))
            if length > 5_000_000:
                raise ValueError("Payload too large")
            raw = self.rfile.read(length)
            return json.loads(raw.decode("utf-8"))

        def _is_authorized(self, query_params: dict[str, list[str]]) -> bool:
            header_key = self.headers.get("X-Admin-Key", "").strip()
            query_key = (query_params.get("key", [""])[0]).strip()
            candidate = header_key or query_key
            return bool(candidate) and secrets.compare_digest(candidate, admin_key)

        def do_GET(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)

            # Block hidden dotfiles or direct server.py download
            if "/." in path or path.endswith(".py") or path.endswith(".db"):
                self.send_error(404, "Not found")
                return

            if path == "/admin" or path == "/admin/":
                self.path = "/admin.html"
                super().do_GET()
                return

            if path == "/api/targets":
                batch = store.get_balance_batch(15)
                self._send_json(200, {"targets": batch})
                return

            if path == "/api/leaderboard":
                game = qs.get("game", ["digit_drop"])[0]
                pid = qs.get("player_id", [""])[0]
                try:
                    self._send_json(200, store.get_leaderboard(game=game, player_id=pid))
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if path.startswith("/api/admin/"):
                if not self._is_authorized(qs):
                    self._send_json(401, {"error": "Unauthorized"})
                    return

                if path == "/api/admin/summary":
                    self._send_json(200, store.admin_summary())
                    return

                if path == "/api/admin/samples":
                    data = store.admin_samples(
                        label=qs.get("label", ["all"])[0],
                        game=qs.get("game", ["all"])[0],
                        split=qs.get("split", ["all"])[0],
                        player=qs.get("player", ["all"])[0],
                        limit=min(300, max(1, int(qs.get("limit", ["120"])[0]))),
                        offset=max(0, int(qs.get("offset", ["0"])[0])),
                    )
                    self._send_json(200, data)
                    return

                if path.startswith("/api/admin/image/"):
                    try:
                        sid = int(path.split("/")[-1])
                    except ValueError:
                        self.send_error(400, "Invalid id")
                        return
                    kind = qs.get("kind", ["mnist28"])[0]
                    img_path = store.get_image_path(sid, kind)
                    if not img_path:
                        self.send_error(404, "Image not found")
                        return
                    self._send_bytes(200, "image/png", img_path.read_bytes())
                    return

                if path == "/api/admin/sample-grid.png":
                    cols = int(qs.get("cols", ["8"])[0])
                    split = qs.get("split", ["all"])[0]
                    png_bytes = store.build_sample_grid_png(cols=cols, split=split)
                    self._send_bytes(
                        200,
                        "image/png",
                        png_bytes,
                        {"Content-Disposition": 'inline; filename="lab8_sample_grid.png"'},
                    )
                    return

                if path == "/api/admin/report.md":
                    md = store.build_markdown_report().encode("utf-8")
                    self._send_bytes(
                        200,
                        "text/markdown; charset=utf-8",
                        md,
                        {"Content-Disposition": 'attachment; filename="lab8_dataset_stats.md"'},
                    )
                    return

                if path == "/api/admin/export.zip":
                    fmt = qs.get("format", ["both"])[0]
                    split = qs.get("split", ["all"])[0]
                    data = store.build_zip_bytes(fmt=fmt, split=split)
                    fname = f"dataset_arcade_{split}_{fmt}.zip"
                    self._send_bytes(
                        200,
                        "application/zip",
                        data,
                        {"Content-Disposition": f'attachment; filename="{fname}"'},
                    )
                    return

                self._send_json(404, {"error": "Not found"})
                return

            super().do_GET()

        def do_POST(self) -> None:
            parsed = urllib.parse.urlparse(self.path)
            path = parsed.path
            qs = urllib.parse.parse_qs(parsed.query)

            if path == "/api/collect":
                try:
                    payload = self._read_json()
                    res = store.collect(payload)
                    self._send_json(200, res)
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if path == "/api/score":
                try:
                    payload = self._read_json()
                    res = store.submit_score(payload)
                    self._send_json(200, res)
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            if path.startswith("/api/admin/"):
                if not self._is_authorized(qs):
                    self._send_json(401, {"error": "Unauthorized"})
                    return
                try:
                    payload = self._read_json()
                    if path == "/api/admin/relabel":
                        res = store.relabel_sample(int(payload["id"]), int(payload["new_label"]))
                        self._send_json(200, res)
                    elif path == "/api/admin/set-split":
                        res = store.set_split(
                            str(payload["split"]),
                            player_id=payload.get("player_id"),
                            ids=payload.get("ids"),
                        )
                        self._send_json(200, res)
                    else:
                        self._send_json(404, {"error": "Not found"})
                except Exception as exc:
                    self._send_json(400, {"error": str(exc)})
                return

            self._send_json(404, {"error": "Not found"})

    return ArcadeHandler


def main() -> None:
    parser = argparse.ArgumentParser(description="Run ENSIA Digit Arcade server.")
    parser.add_argument("--host", default="0.0.0.0", help="Bind address (default: 0.0.0.0 for phone/LAN access)")
    parser.add_argument("--port", type=int, default=8000, help="Port (default: 8000)")
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=DEFAULT_VAULT_DIR,
        help=f"Private dataset vault directory (default: {DEFAULT_VAULT_DIR})",
    )
    parser.add_argument("--admin-key", default=None, help="Set custom Admin Dashboard passcode")
    args = parser.parse_args()

    vault_dir = args.data_dir.resolve()
    admin_key = load_or_create_admin_key(vault_dir, args.admin_key)
    store = VaultStore(vault_dir)
    lan_ip = get_lan_ip()

    server = ThreadingHTTPServer((args.host, args.port), make_handler(store, admin_key))
    print("=" * 64)
    print(f"ENSIA Digit Arcade (Players):  http://127.0.0.1:{args.port}/")
    if args.host == "0.0.0.0":
        print(f"Phone / LAN URL (same Wi-Fi):  http://{lan_ip}:{args.port}/")
    print(f"Private Admin Dashboard:       http://127.0.0.1:{args.port}/admin")
    print(f"Admin Key:                     {admin_key}")
    print(f"Persistent Vault Directory:    {vault_dir}")
    print("=" * 64)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down.")
        server.server_close()
        store.close()


if __name__ == "__main__":
    main()
