import { decodePng28, predictLeNet5, slicesFrom, type LeNetMeta } from './lenet';
export interface SampleRow {
  id: number;
  filename: string;
  label: number;
  game: string;
  detail: string;
  player_id: string;
  device: string;
  split: string;
  stroke_width: number;
  mean_intensity: number;
  active_pct: number;
  created_at: string;
  status?: string;
  confidence?: number | null;
  ai_top1?: number | null;
  mnist_b64?: string;
  raw_b64?: string;
}

interface ScoreRow {
  player_id: string;
  nickname: string;
  score: number;
  metric: string;
}

const VALID_GAMES = new Set(['digit_drop', 'mystery_ensia', 'bomb_defusal']);
const VALID_SPLITS = new Set(['train_set1', 'test_set2']);

function jsonResponse(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function logEvent(level: 'info' | 'warn' | 'error', event: string, details: Record<string, unknown> = {}): void {
  const payload = JSON.stringify({ ts: new Date().toISOString(), level, event, ...details });
  if (level === 'error') {
    console.error(payload);
  } else {
    console.log(payload);
  }
}

async function isAuthorizedAdmin(request: Request, url: URL, env: Env): Promise<boolean> {
  const expected = env.ADMIN_KEY || '';
  const provided = request.headers.get('X-Admin-Key') ?? url.searchParams.get('key') ?? '';
  if (!expected || !provided) return false;

  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(provided)),
    crypto.subtle.digest('SHA-256', enc.encode(expected)),
  ]);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual(a: BufferSource, b: BufferSource): boolean;
  };
  return subtle.timingSafeEqual(hashA, hashB);
}

function stripDataUrlPrefix(b64: string): string {
  const idx = b64.indexOf(',');
  return idx >= 0 ? b64.slice(idx + 1).trim() : b64.trim();
}

// Server-side verifier: same model as the game, loaded once per isolate from the static assets.
let lenetSlices: Promise<Float32Array[] | null> | null = null;
function getLeNet(env: Env): Promise<Float32Array[] | null> {
  lenetSlices ??= (async () => {
    const [m, w] = await Promise.all([
      env.ASSETS.fetch('https://assets.local/assets/lenet5v2_meta.json'),
      env.ASSETS.fetch('https://assets.local/assets/lenet5v2_weights.bin'),
    ]);
    if (!m.ok || !w.ok) throw new Error('verifier weights unavailable');
    return slicesFrom((await m.json()) as LeNetMeta[], await w.arrayBuffer());
  })().catch(() => {
    lenetSlices = null; // retry on the next request
    return null;
  });
  return lenetSlices;
}

async function scoreOnServer(env: Env, mnistB64: string): Promise<number[] | null> {
  const slices = await getLeNet(env);
  if (!slices) return null;
  const img = await decodePng28(decodeBase64Bytes(mnistB64)).catch(() => null);
  return img ? predictLeNet5(img, slices) : null;
}

function verifierFields(probs: number[] | null, label: number) {
  if (!probs) return { aiProbs: null, confidence: null, aiTop1: null };
  return {
    aiProbs: JSON.stringify(probs.map((v) => Number(v.toFixed(4)))),
    confidence: Number(probs[label].toFixed(4)),
    aiTop1: probs.indexOf(Math.max(...probs)),
  };
}

function decodeBase64Bytes(b64: string): Uint8Array<ArrayBuffer> {
  const clean = stripDataUrlPrefix(b64);
  const bin = atob(clean);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// D1 bills every row a query reads. The per-digit counts and best scores live in small tables that
// triggers keep current (see schema.sql), so the game never scans samples or scores.
// New-player split assignment is cached per isolate: it needs a COUNT DISTINCT over samples, but only
// runs for a player's first save.
// The split ratio only steers new players toward ~80/20; a 10-minute-old count is fine and avoids a full-table scan per minute.
const SPLIT_TTL_MS = 600_000;
let splitPlayers: { train: number; test: number; at: number } | null = null;
const playerSplit = new Map<string, 'train_set1' | 'test_set2'>();

async function getLabelCounts(db: D1Database): Promise<number[]> {
  const { results } = await db.prepare('SELECT label, n FROM label_counts').all<{ label: number; n: number }>();
  const counts = new Array<number>(10).fill(0);
  for (const row of results) {
    if (row.label >= 0 && row.label <= 9) counts[row.label] = Number(row.n) || 0;
  }
  return counts;
}

async function getBalancedTargets(db: D1Database): Promise<{ targets: number[]; counts: number[] }> {
  const counts = await getLabelCounts(db);

  // Pick 15 targets weighted toward digits with the smallest sample counts
  const simulated = [...counts];
  const targets: number[] = [];
  for (let k = 0; k < 15; k++) {
    const minVal = Math.min(...simulated);
    const candidates: number[] = [];
    for (let d = 0; d < 10; d++) {
      if (simulated[d] === minVal) candidates.push(d);
    }
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];
    targets.push(chosen);
    simulated[chosen]++;
  }
  return { targets: shuffleInPlace(targets), counts };
}

// Players merged in the admin data (same name on several devices; each kept the ID with the most
// drawings). Each device still sends its old ID, so map it here and its drawings/scores keep landing on
// the merged player (one split per writer).
// ponytail: hard-coded list; move to a D1 table if merges become routine.
const PLAYER_ALIASES: Record<string, string> = {
  p_yj11uj: 'p_32l5pc',
  p_7vn3eb: 'p_hl894r',
  p_d9i64z: 'p_hl894r',
  p_m2g0l0: 'p_hl894r',
  p_o1mpr4: 'p_hl894r',
  p_x0ug9o: 'p_hl894r',
  p_zxhac5: 'p_3bo377',
  p_i64w8h: 'p_oh2xao',
  p_6t0s8s: 'p_r2a0xz',
  p_0ge6vw: 'p_3f2ssz',
  p_ywr4p5: 'p_etwvnm',
  p_n8sesm: 'p_juusk0',
  p_brwulq: 'p_w57ybb',
  p_704rsn: 'p_w57ybb',
  p_vpp73h: 'p_w57ybb',
};
const canonicalPlayer = (id: string) => PLAYER_ALIASES[id] ?? id;

async function assignSplitForPlayer(db: D1Database, playerId: string): Promise<'train_set1' | 'test_set2'> {
  // Keep every contributor strictly inside one split to prevent writer data leakage
  const known = playerSplit.get(playerId);
  if (known) return known;
  const existing = await db
    .prepare('SELECT split FROM samples WHERE player_id = ? LIMIT 1')
    .bind(playerId)
    .first<{ split: string }>();

  if (existing && (existing.split === 'train_set1' || existing.split === 'test_set2')) {
    playerSplit.set(playerId, existing.split);
    return existing.split;
  }

  // New writer: route ~20% of unique writers to Set 2 (independent test), ~80% to Set 1 (train)
  if (!splitPlayers || Date.now() - splitPlayers.at >= SPLIT_TTL_MS) {
    const { results } = await db
      .prepare('SELECT split, COUNT(DISTINCT player_id) as players FROM samples GROUP BY split')
      .all<{ split: string; players: number }>();
    splitPlayers = { train: 0, test: 0, at: Date.now() };
    for (const r of results) {
      if (r.split === 'train_set1') splitPlayers.train = Number(r.players) || 0;
      if (r.split === 'test_set2') splitPlayers.test = Number(r.players) || 0;
    }
  }
  const trainPlayers = splitPlayers.train;
  const testPlayers = splitPlayers.test;

  const totalPlayers = trainPlayers + testPlayers;
  // Send first new player to train_set1; when train has >= 4x test (e.g. 5th, 10th player...), assign test_set2
  const split = totalPlayers > 0 && trainPlayers >= (testPlayers + 1) * 4 ? 'test_set2' : 'train_set1';
  splitPlayers[split === 'test_set2' ? 'test' : 'train']++;
  playerSplit.set(playerId, split);
  return split;
}

function cleanNickname(raw: unknown): string {
  return typeof raw === 'string' ? raw.replace(/[^\w\- ]/g, '').trim().slice(0, 20) : '';
}

/** Returns true only when the row was created or the nickname actually changed: an unchanged
 *  nickname writes nothing (this runs on every save, and D1 bills every written row). */
async function upsertPlayer(db: D1Database, playerId: string, nickname: string): Promise<boolean> {
  if (!playerId || !nickname) return false;
  const res = await db
    .prepare(
      `INSERT INTO players (player_id, nickname, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(player_id) DO UPDATE SET nickname = excluded.nickname, updated_at = excluded.updated_at
       WHERE players.nickname != excluded.nickname`,
    )
    .bind(playerId, nickname, new Date().toISOString())
    .run();
  return (Number(res.meta?.changes) || 0) > 0;
}

// Named per-player stats for the admin dashboard: digits contributed + best score in each game.
async function buildAdminLeaderboard(db: D1Database, players: Array<{ player_id: string; device: string; count: number; test_count: number; last_seen: string }>) {
  const names = new Map<string, string>();
  const { results: scoreRows } = await db
    .prepare('SELECT player_id, game, MAX(score) AS best, MAX(created_at) AS last_at, nickname FROM scores GROUP BY player_id, game')
    .all<{ player_id: string; game: string; best: number; last_at: string; nickname: string }>();
  for (const r of scoreRows) if (r.nickname) names.set(r.player_id, r.nickname);
  const { results: nameRows } = await db.prepare('SELECT player_id, nickname FROM players').all<{ player_id: string; nickname: string }>();
  for (const r of nameRows) names.set(r.player_id, r.nickname);

  type Entry = { player_id: string; nickname: string; device: string; digits: number; test_digits: number; last_seen: string;
    digit_drop: number; mystery_ensia: number; bomb_defusal: number; total_score: number };
  const map = new Map<string, Entry>();
  const get = (pid: string): Entry => {
    let e = map.get(pid);
    if (!e) {
      e = { player_id: pid, nickname: '', device: '-', digits: 0, test_digits: 0, last_seen: '',
        digit_drop: 0, mystery_ensia: 0, bomb_defusal: 0, total_score: 0 };
      map.set(pid, e);
    }
    return e;
  };
  for (const p of players) {
    const e = get(p.player_id);
    e.device = p.device;
    e.digits = p.count;
    e.test_digits = p.test_count;
    e.last_seen = p.last_seen;
  }
  for (const r of scoreRows) {
    if (!VALID_GAMES.has(r.game)) continue;
    const e = get(r.player_id);
    const best = Number(r.best) || 0;
    e[r.game as 'digit_drop' | 'mystery_ensia' | 'bomb_defusal'] = best;
    e.total_score += best;
    if ((r.last_at || '') > e.last_seen) e.last_seen = r.last_at;
  }
  for (const e of map.values()) e.nickname = names.get(e.player_id) || '(no name yet)';
  return Array.from(map.values()).sort((a, b) => b.digits - a.digits || b.total_score - a.total_score);
}

async function getLeaderboard(db: D1Database, game: string, playerId: string) {
  const safeGame = VALID_GAMES.has(game) ? game : 'digit_drop';
  // best_scores holds one row per player (kept by a trigger); the index serves the top 10 directly.
  const [top, me, total] = await db.batch([
    db.prepare('SELECT player_id, nickname, score, metric FROM best_scores WHERE game = ? ORDER BY score DESC, first_id ASC LIMIT 10')
      .bind(safeGame),
    db.prepare(
      `SELECT b.score, (SELECT COUNT(*) FROM best_scores o WHERE o.game = b.game
         AND (o.score > b.score OR (o.score = b.score AND o.first_id < b.first_id))) + 1 AS rank
       FROM best_scores b WHERE b.game = ? AND b.player_id = ?`,
    ).bind(safeGame, playerId),
    db.prepare('SELECT COUNT(*) AS n FROM best_scores WHERE game = ?').bind(safeGame),
  ]);
  const ranked = (top.results || []) as unknown as ScoreRow[];
  const mine = (me.results?.[0] || null) as { score: number; rank: number } | null;

  const entries = ranked.map((entry, idx) => ({
    rank: idx + 1,
    nickname: entry.nickname || 'Player',
    score: Number(entry.score) || 0,
    metric: entry.metric || '-',
    is_me: entry.player_id === playerId,
  }));

  return {
    game: safeGame,
    entries,
    total_players: Number((total.results?.[0] as { n?: number } | undefined)?.n) || 0,
    my_best: mine ? Number(mine.score) || 0 : 0,
    my_rank: mine ? Number(mine.rank) : null,
  };
}

function buildSummary(rows: SampleRow[]) {
  const total = rows.length;
  const byLabel: Record<string, number> = {};
  for (let d = 0; d < 10; d++) byLabel[String(d)] = 0;

  const byGame: Record<string, number> = {
    digit_drop: 0,
    mystery_ensia: 0,
    bomb_defusal: 0,
  };
  const bySplit: Record<string, number> = {
    train_set1: 0,
    test_set2: 0,
  };

  const matrix = Array.from({ length: 10 }, (_, d) => ({
    digit: d,
    total: 0,
    train_set1: 0,
    test_set2: 0,
    share_pct: 0,
    digit_drop: 0,
    mystery_ensia: 0,
    bomb_defusal: 0,
    avg_intensity: 0,
    avg_active_pct: 0,
    _sumIntensity: 0,
    _sumActive: 0,
  }));

  const byDevice: Record<string, number> = {};
  const byStrokeWidth: Record<string, number> = {};
  const playerMap = new Map<
    string,
    { player_id: string; device: string; count: number; test_count: number; last_seen: string }
  >();

  let globalIntensitySum = 0;
  let globalActiveSum = 0;
  let firstTimestamp = '';
  let lastTimestamp = '';

  for (const r of rows) {
    const label = Number(r.label);
    if (label < 0 || label > 9) continue;

    const split = r.split === 'test_set2' ? 'test_set2' : 'train_set1';
    const game = r.game || 'unknown';
    const device = r.device || 'unknown';
    const strokeKey = String(r.stroke_width || 18);
    const intensity = Number(r.mean_intensity) || 0;
    const active = Number(r.active_pct) || 0;

    byLabel[String(label)] = (byLabel[String(label)] || 0) + 1;
    bySplit[split] = (bySplit[split] || 0) + 1;
    byGame[game] = (byGame[game] || 0) + 1;
    byDevice[device] = (byDevice[device] || 0) + 1;
    byStrokeWidth[strokeKey] = (byStrokeWidth[strokeKey] || 0) + 1;

    const m = matrix[label];
    m.total++;
    if (split === 'test_set2') m.test_set2++;
    else m.train_set1++;
    if (game === 'digit_drop') m.digit_drop++;
    else if (game === 'mystery_ensia') m.mystery_ensia++;
    else if (game === 'bomb_defusal') m.bomb_defusal++;
    m._sumIntensity += intensity;
    m._sumActive += active;

    globalIntensitySum += intensity;
    globalActiveSum += active;

    const ts = r.created_at || '';
    if (ts && (!firstTimestamp || ts < firstTimestamp)) firstTimestamp = ts;
    if (ts && (!lastTimestamp || ts > lastTimestamp)) lastTimestamp = ts;

    const pEntry = playerMap.get(r.player_id) || {
      player_id: r.player_id,
      device,
      count: 0,
      test_count: 0,
      last_seen: ts,
    };
    pEntry.count++;
    if (split === 'test_set2') pEntry.test_count++;
    if (device !== 'unknown') pEntry.device = device;
    if (ts > pEntry.last_seen) pEntry.last_seen = ts;
    playerMap.set(r.player_id, pEntry);
  }

  const classMatrix = matrix.map((m) => ({
    digit: m.digit,
    total: m.total,
    train_set1: m.train_set1,
    test_set2: m.test_set2,
    share_pct: total > 0 ? Number(((m.total / total) * 100).toFixed(1)) : 0,
    digit_drop: m.digit_drop,
    mystery_ensia: m.mystery_ensia,
    bomb_defusal: m.bomb_defusal,
    avg_intensity: m.total > 0 ? Number((m._sumIntensity / m.total).toFixed(1)) : 0,
    avg_active_pct: m.total > 0 ? Number((m._sumActive / m.total).toFixed(1)) : 0,
  }));

  const counts = classMatrix.map((m) => m.total);
  const minCount = counts.length ? Math.min(...counts) : 0;
  const maxCount = counts.length ? Math.max(...counts) : 0;
  const meanCount = counts.reduce((a, b) => a + b, 0) / 10;
  const variance = counts.reduce((acc, c) => acc + (c - meanCount) ** 2, 0) / 10;
  const stdDev = Number(Math.sqrt(variance).toFixed(2));
  const imbalanceRatio: number | string | null =
    total === 0 ? null : minCount === 0 ? 'inf' : Number((maxCount / minCount).toFixed(2));

  const underSet1 = classMatrix.filter((m) => m.train_set1 < 20).map((m) => m.digit);
  const underSet2 = classMatrix.filter((m) => m.test_set2 < 5).map((m) => m.digit);

  const players = Array.from(playerMap.values()).sort((a, b) => b.count - a.count);
  const playerCounts = players.map((p) => p.count).sort((a, b) => a - b);
  const mid = Math.floor(playerCounts.length / 2);
  const medianPerPlayer =
    playerCounts.length === 0
      ? 0
      : playerCounts.length % 2 === 1
        ? playerCounts[mid]
        : Number(((playerCounts[mid - 1] + playerCounts[mid]) / 2).toFixed(1));

  const topPlayer = players[0] || null;
  const topPlayerSharePct =
    topPlayer && total > 0 ? Number(((topPlayer.count / total) * 100).toFixed(1)) : 0;

  return {
    total,
    vault_dir: 'Cloudflare D1 (ensia-arcade-db)',
    by_label: byLabel,
    by_game: byGame,
    by_split: bySplit,
    class_matrix: classMatrix,
    balance_metrics: {
      set1_ready_classes: 10 - underSet1.length,
      set2_ready_classes: 10 - underSet2.length,
      underrepresented_set1: underSet1,
      underrepresented_set2: underSet2,
      min_count: minCount,
      max_count: maxCount,
      imbalance_ratio: imbalanceRatio,
      std_dev: stdDev,
    },
    bias_metrics: {
      unique_players: players.length,
      median_per_player: medianPerPlayer,
      top_player_id: topPlayer ? topPlayer.player_id : null,
      top_player_count: topPlayer ? topPlayer.count : 0,
      top_player_share_pct: topPlayerSharePct,
      by_device: byDevice,
      by_stroke_width: byStrokeWidth,
      first_timestamp: firstTimestamp || null,
      last_timestamp: lastTimestamp || null,
      global_avg_intensity: total > 0 ? Number((globalIntensitySum / total).toFixed(1)) : 0,
      global_avg_active_pct: total > 0 ? Number((globalActiveSum / total).toFixed(1)) : 0,
    },
    players,
  };
}

function buildMarkdownReport(summary: ReturnType<typeof buildSummary>): string {
  const bm = summary.balance_metrics;
  const bias = summary.bias_metrics;
  const lines: string[] = [
    '# ENSIA Digit Arcade — Lab 8 Dataset Collection Report',
    '',
    `Generated: \`${new Date().toISOString()}\``,
    `Storage: \`${summary.vault_dir}\``,
    '',
    '## 1. Collection Overview & Lab 8 Targets',
    `- **Total Samples**: ${summary.total}`,
    `- **Set 1 (Train — Target >= 20/class = 200 total)**: ${summary.by_split.train_set1} (${bm.set1_ready_classes}/10 classes ready)`,
    `- **Set 2 (Test — Target >= 5/class = 50 total)**: ${summary.by_split.test_set2} (${bm.set2_ready_classes}/10 classes ready)`,
    `- **Unique Contributors (writer-disjoint splits)**: ${bias.unique_players}`,
    `- **Imbalance Ratio (Max/Min)**: ${bm.imbalance_ratio ?? '-'} · **Class Std Dev**: ${bm.std_dev}`,
    `- **Mean Foreground Brightness**: ${bias.global_avg_intensity} / 255 · **Mean Active Ink**: ${bias.global_avg_active_pct}%`,
    '',
    '## 2. Per-Class Breakdown (Digits 0–9)',
    '| Digit | Total | Set 1 (Train) | Set 2 (Test) | Share % | Star Shooter | Mystery ENSIA | Bomb Defusal | Avg Brightness | Active Ink % |',
    '| :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |',
  ];

  for (const m of summary.class_matrix) {
    lines.push(
      `| ${m.digit} | ${m.total} | ${m.train_set1} | ${m.test_set2} | ${m.share_pct}% | ${m.digit_drop} | ${m.mystery_ensia} | ${m.bomb_defusal} | ${m.avg_intensity} | ${m.avg_active_pct}% |`,
    );
  }

  lines.push('', '## 3. Device & Contributor Bias');
  for (const [dev, cnt] of Object.entries(bias.by_device)) {
    const pct = summary.total > 0 ? ((cnt / summary.total) * 100).toFixed(1) : '0.0';
    lines.push(`- **${dev}**: ${cnt} (${pct}%)`);
  }
  lines.push(`- **Top Contributor Share**: ${bias.top_player_id || '-'} (${bias.top_player_count} samples, ${bias.top_player_share_pct}%)`);
  lines.push(`- **Median Samples / Contributor**: ${bias.median_per_player}`);
  lines.push(`- **First Sample**: ${bias.first_timestamp || '-'}`);
  lines.push(`- **Latest Sample**: ${bias.last_timestamp || '-'}`);

  return lines.join('\n') + '\n';
}

// Pure-JS Store-mode ZIP builder with IEEE 802.3 CRC32 for zero-dependency Workers export
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipArchive(files: Array<{ name: string; data: Uint8Array }>): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = enc.encode(file.name);
    const data = file.data;
    const crc = crc32(data);

    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Store (no compression; PNGs are already compressed)
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nameBytes, 30);

    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nameBytes, 46);

    localChunks.push(localHeader, data);
    centralChunks.push(centralHeader);
    offset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const c of centralChunks) centralSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalLen = offset + centralSize + eocd.length;
  const out = new Uint8Array(new ArrayBuffer(totalLen));
  let pos = 0;
  for (const chunk of localChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  for (const chunk of centralChunks) {
    out.set(chunk, pos);
    pos += chunk.length;
  }
  out.set(eocd, pos);
  return out;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    // Maintenance switch (deploy with --var MAINTENANCE:1): refuse every API call so nothing is written.
    // Pages keep unsent drawings in their queue and resend them on the next drawing after it's lifted.
    if ((env as unknown as { MAINTENANCE?: string }).MAINTENANCE === '1' && pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Maintenance: back in a minute' }, 503);
    }

    // Deployed version id: open game tabs poll this and reload themselves after a deploy.
    if (pathname === '/api/version') {
      return jsonResponse({ version: (env as unknown as { CF_VERSION_METADATA?: { id: string } }).CF_VERSION_METADATA?.id ?? '' }, 200, { 'Cache-Control': 'no-store' });
    }

    try {
      // Serve hidden admin page at /admin cleanly via Cloudflare Assets clean-URLs
      if (pathname === '/admin' || pathname === '/admin/') {
        return env.ASSETS.fetch(new Request(new URL('/admin', url.origin), request));
      }

      // Public API: balanced target digits
      if (pathname === '/api/targets' && request.method === 'GET') {
        const { targets } = await getBalancedTargets(env.DB);
        return jsonResponse({ targets });
      }

      // Public API: collect drawn sample
      // /api/drawing is the live name: ad blockers (EasyPrivacy, Brave Shields) block '/api/collect' as analytics.
      // /api/collect stays for tabs still running the old page.
      if ((pathname === '/api/drawing' || pathname === '/api/collect') && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body) return jsonResponse({ error: 'Invalid JSON body' }, 400);

        const label = Number(body.label);
        if (!Number.isInteger(label) || label < 0 || label > 9) {
          return jsonResponse({ error: 'Invalid digit label (0-9 required)' }, 400);
        }

        const mnist28 = typeof body.mnist28 === 'string' ? stripDataUrlPrefix(body.mnist28) : '';
        const raw280 = typeof body.raw280 === 'string' ? stripDataUrlPrefix(body.raw280) : '';
        if (!mnist28 || !raw280) {
          return jsonResponse({ error: 'Missing image payload' }, 400);
        }

        const game = typeof body.game === 'string' && VALID_GAMES.has(body.game) ? body.game : 'digit_drop';
        const detail = typeof body.detail === 'string' ? body.detail.slice(0, 64) : '';
        const playerId = typeof body.player_id === 'string' && body.player_id.trim()
          ? canonicalPlayer(body.player_id.trim().slice(0, 64))
          : `anon_${crypto.randomUUID().slice(0, 8)}`;
        const device = typeof body.device === 'string' ? body.device.slice(0, 32) : 'unknown';
        const strokeWidth = Number.isFinite(Number(body.stroke_width)) ? Math.round(Number(body.stroke_width)) : 18;
        const meanIntensity = Number.isFinite(Number(body.mean_intensity)) ? Number(body.mean_intensity) : 0;
        const activePct = Number.isFinite(Number(body.active_pct)) ? Number(body.active_pct) : 0;

        await upsertPlayer(env.DB, playerId, cleanNickname(body.nickname));
        // Verifier output: keep all 10 probabilities so confidence can be recomputed after a relabel.
        // Pages that didn't send them (outdated tab, model not loaded on the phone) get scored here.
        const rawProbs = Array.isArray(body.ai_probs) ? body.ai_probs.map(Number) : [];
        // Probabilities must also sum to ~1: a broken page (e.g. weights/code mismatch -> NaN -> all zeros) gets re-scored here.
        const probsOk = rawProbs.length === 10 && rawProbs.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)
          && Math.abs(rawProbs.reduce((a, v) => a + v, 0) - 1) < 0.05;
        // The game's own scores are trusted; the server only scores when they're missing or invalid.
        const serverProbs = probsOk ? null : await scoreOnServer(env, mnist28);
        const { aiProbs, confidence, aiTop1 } = verifierFields(probsOk ? rawProbs : serverProbs, label);

        // Same bar as the in-game check, enforced here too so outdated pages (which also accepted
        // any runner-up) and phones where the model never loaded can't add mislabelled digits.
        const MIN_TARGET_PROB = 0.08;
        // A page whose scores were invalid also judged with them, so only trust its verdict when the scores were valid.
        const status = (probsOk && body.status === 'rejected') || (confidence !== null && confidence < MIN_TARGET_PROB)
          ? 'rejected'
          : 'accepted';
        const split = await assignSplitForPlayer(env.DB, playerId);
        const createdAt = new Date().toISOString();
        const uid = crypto.randomUUID().slice(0, 8);
        const filename = `${label}_${game}_${Date.now()}_${uid}.png`;

        await env.DB.prepare(
          `INSERT INTO samples (
            filename, label, game, detail, player_id, device, split,
            stroke_width, mean_intensity, active_pct, mnist_b64, raw_b64, created_at,
            ai_probs, confidence, ai_top1, status, original_label, original_status, original_confidence
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
          .bind(
            filename,
            label,
            game,
            detail,
            playerId,
            device,
            split,
            strokeWidth,
            meanIntensity,
            activePct,
            mnist28,
            raw280,
            createdAt,
            aiProbs,
            confidence,
            aiTop1,
            status,
            label,
            status,
            confidence,
          )
          .run();

        const counts = await getLabelCounts(env.DB); // already includes this sample (trigger)
        const minCount = Math.min(...counts);
        const minDigits: number[] = [];
        for (let d = 0; d < 10; d++) {
          if (counts[d] === minCount) minDigits.push(d);
        }
        const nextHint = minDigits[Math.floor(Math.random() * minDigits.length)];

        logEvent('info', 'sample_collected', { label, game, split, playerId, detail });
        return jsonResponse({ ok: true, next_hint: nextHint });
      }

      // Public API: submit score / sync nickname
      if (pathname === '/api/score' && request.method === 'POST') {
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
        if (!body) return jsonResponse({ error: 'Invalid JSON body' }, 400);

        const game = typeof body.game === 'string' && VALID_GAMES.has(body.game) ? body.game : 'digit_drop';
        const playerId = typeof body.player_id === 'string' && body.player_id.trim()
          ? canonicalPlayer(body.player_id.trim().slice(0, 64))
          : '';
        if (!playerId) return jsonResponse({ error: 'Missing player_id' }, 400);

        const nickname = cleanNickname(body.nickname) || 'Player';
        const renamed = await upsertPlayer(env.DB, playerId, cleanNickname(body.nickname));
        const score = Number.isFinite(Number(body.score)) ? Math.max(0, Math.round(Number(body.score))) : 0;
        const metric = typeof body.metric === 'string' ? body.metric.slice(0, 48) : '';

        // Rewriting the player's old score rows (a full scan of scores) only when the name changed.
        if (renamed) {
          await env.DB.prepare('UPDATE scores SET nickname = ? WHERE player_id = ? AND nickname != ?')
            .bind(nickname, playerId, nickname).run();
        }

        if (score > 0) {
          await env.DB.prepare(
            'INSERT INTO scores (player_id, nickname, game, score, metric, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          )
            .bind(playerId, nickname, game, score, metric, new Date().toISOString())
            .run();
        }

        const lb = await getLeaderboard(env.DB, game, playerId);
        return jsonResponse(lb);
      }

      // Public API: leaderboard
      if (pathname === '/api/leaderboard' && request.method === 'GET') {
        const game = url.searchParams.get('game') || 'digit_drop';
        const playerId = canonicalPlayer(url.searchParams.get('player_id') || '');
        const lb = await getLeaderboard(env.DB, game, playerId);
        return jsonResponse(lb);
      }

      // Protected Admin APIs
      if (pathname.startsWith('/api/admin/')) {
        if (!(await isAuthorizedAdmin(request, url, env))) {
          logEvent('warn', 'admin_auth_failed', { pathname });
          return jsonResponse({ error: 'Unauthorized' }, 401);
        }

        if (pathname === '/api/admin/summary' && request.method === 'GET') {
          // One table scan: rejected rows are only counted, not summarised.
          const { results: all } = await env.DB.prepare(
            `SELECT id, filename, label, game, detail, player_id, device, split,
                    stroke_width, mean_intensity, active_pct, created_at, status
             FROM samples ORDER BY id ASC`,
          ).all<SampleRow & { status: string }>();
          const results = all.filter((r) => r.status === 'accepted');
          const summary = buildSummary(results);
          const rejectedRow = { n: all.length - results.length };
          const leaderboard = await buildAdminLeaderboard(env.DB, summary.players);
          const nameOf = new Map(leaderboard.map((e) => [e.player_id, e.nickname]));
          const players = summary.players.map((p) => ({ ...p, nickname: nameOf.get(p.player_id) || '(no name yet)' }));
          return jsonResponse({ ...summary, players, leaderboard, rejected_total: Number(rejectedRow?.n) || 0 });
        }

        if (pathname === '/api/admin/samples' && request.method === 'GET') {
          const labelParam = url.searchParams.get('label') || 'all';
          const gameParam = url.searchParams.get('game') || 'all';
          const splitParam = url.searchParams.get('split') || 'all';
          const playerParam = url.searchParams.get('player') || 'all';
          const limit = Math.min(500, Math.max(1, Number(url.searchParams.get('limit') || 150) || 150));
          const offset = Math.max(0, Number(url.searchParams.get('offset') || 0) || 0);

          const conditions: string[] = [];
          const params: Array<string | number> = [];

          if (labelParam !== 'all') {
            const lbl = Number(labelParam);
            if (Number.isInteger(lbl) && lbl >= 0 && lbl <= 9) {
              conditions.push('label = ?');
              params.push(lbl);
            }
          }
          if (gameParam !== 'all') {
            conditions.push('game = ?');
            params.push(gameParam);
          }
          if (splitParam !== 'all') {
            conditions.push('split = ?');
            params.push(splitParam);
          }
          if (playerParam !== 'all') {
            conditions.push('player_id = ?');
            params.push(playerParam);
          }

          conditions.push("status = 'accepted'");
          // Confidence range filter, as fractions 0..1 (the page sends percent / 100).
          const minConf = Number(url.searchParams.get('min'));
          const maxConf = Number(url.searchParams.get('max'));
          if (url.searchParams.has('min') && Number.isFinite(minConf)) {
            conditions.push('confidence >= ?');
            params.push(minConf);
          }
          if (url.searchParams.has('max') && Number.isFinite(maxConf)) {
            conditions.push('confidence <= ?');
            params.push(maxConf);
          }
          const sort = url.searchParams.get('sort') || 'newest';
          const orderSql = sort === 'conf_asc'
            ? 'ORDER BY confidence ASC, id DESC'
            : sort === 'conf_desc'
              ? 'ORDER BY confidence DESC, id DESC'
              : 'ORDER BY id DESC';

          const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
          // The total needs a full count, so it's only computed for the first page (scroll pages pass count=0).
          const countRow = url.searchParams.get('count') === '0'
            ? null
            : await env.DB.prepare(`SELECT COUNT(*) as total FROM samples ${whereSql}`).bind(...params).first<{ total: number }>();

          const { results } = await env.DB.prepare(
            `SELECT id, filename, label, game, detail, player_id, device, split,
                    stroke_width, mean_intensity, active_pct, created_at, confidence, ai_top1, status
             FROM samples ${whereSql}
             ${orderSql}
             LIMIT ? OFFSET ?`,
          )
            .bind(...params, limit, offset)
            .all<SampleRow>();

          return jsonResponse({ total: countRow ? Number(countRow.total) || 0 : null, samples: results });
        }

        if (pathname.startsWith('/api/admin/image/') && request.method === 'GET') {
          const id = Number(pathname.replace('/api/admin/image/', ''));
          if (!Number.isInteger(id) || id <= 0) return jsonResponse({ error: 'Invalid sample id' }, 400);

          const kind = url.searchParams.get('kind') === 'raw280' ? 'raw280' : 'mnist28';
          const row = await env.DB.prepare('SELECT mnist_b64, raw_b64 FROM samples WHERE id = ?')
            .bind(id)
            .first<{ mnist_b64: string; raw_b64: string }>();

          if (!row) return jsonResponse({ error: 'Sample not found' }, 404);
          const b64 = kind === 'raw280' ? row.raw_b64 : row.mnist_b64;
          const bytes = decodeBase64Bytes(b64);

          return new Response(bytes, {
            status: 200,
            headers: {
              'Content-Type': 'image/png',
              'Cache-Control': 'private, max-age=3600',
            },
          });
        }

        if (pathname === '/api/admin/sample-grid.png' && request.method === 'GET') {
          // Handled cleanly via client-side <canvas> renderer in admin.js without browser console 4xx/5xx noise
          return jsonResponse({ useClientFallback: true }, 200);
        }

        if (pathname === '/api/admin/relabel' && request.method === 'POST') {
          const body = (await request.json().catch(() => null)) as { id?: unknown; new_label?: unknown } | null;
          const id = Number(body?.id);
          const newLabel = Number(body?.new_label);
          if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(newLabel) || newLabel < 0 || newLabel > 9) {
            return jsonResponse({ error: 'Invalid relabel arguments' }, 400);
          }

          // CAST: D1 binds JS numbers as REAL, which would make the JSON path '$[3.0]' (invalid).
          await env.DB.prepare(
            `UPDATE samples SET label = ?, reviewed = 1, status = 'accepted', review_action = 'relabel', reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
               confidence = CASE WHEN ai_probs IS NULL THEN NULL ELSE json_extract(ai_probs, '$[' || CAST(? AS INTEGER) || ']') END
             WHERE id = ?`,
          ).bind(newLabel, newLabel, id).run();
          logEvent('info', 'admin_relabel', { id, newLabel });
          return jsonResponse({ ok: true, id, label: newLabel });
        }

        if (pathname === '/api/admin/review-queue' && request.method === 'GET') {
          // A sample leaves the queue once it is reviewed (kept, excluded or relabelled) or deleted.
          const QUEUES: Record<string, { where: string; order: string }> = {
            low: { where: "status = 'accepted' AND reviewed = 0 AND confidence < 0.5", order: 'confidence ASC, id ASC' },
            rejected: { where: "status = 'rejected' AND reviewed = 0", order: 'confidence DESC, id ASC' },
          };
          const kind = QUEUES[url.searchParams.get('kind') || ''] ? (url.searchParams.get('kind') as string) : 'low';
          const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 60) || 60));
          const offset = Math.max(0, Math.floor(Number(url.searchParams.get('offset') || 0) || 0));
          const { results } = await env.DB.prepare(
            `SELECT id, label, game, detail, player_id, split, confidence, ai_top1, status, created_at
             FROM samples WHERE ${QUEUES[kind].where} ORDER BY ${QUEUES[kind].order} LIMIT ? OFFSET ?`,
          ).bind(limit, offset).all();
          // Counts + statistics scan the whole table, so they're only sent with the first page;
          // further scroll pages pass meta=0.
          if (url.searchParams.get('meta') === '0') return jsonResponse({ kind, samples: results });
          // One scan for queue counts, review statistics and last review time (was four).
          const { results: groups } = await env.DB.prepare(
            `SELECT original_status,
                    COUNT(*) AS total,
                    SUM(status = 'accepted' AND review_action IS NOT 'relabel') AS kept,
                    SUM(review_action = 'relabel') AS relabelled,
                    SUM(review_action IS NULL AND status = 'rejected') AS unreviewed_out,
                    SUM(status = 'accepted') AS in_dataset,
                    SUM(status = 'accepted' AND reviewed = 0 AND confidence < 0.5) AS q_low,
                    SUM(status = 'rejected' AND reviewed = 0) AS q_rejected,
                    SUM(reviewed = 1 AND status = 'accepted') AS q_kept,
                    SUM(reviewed = 1 AND status = 'rejected') AS q_excluded,
                    MAX(reviewed_at) AS last_t
             FROM samples GROUP BY original_status ORDER BY original_status`,
          ).all<Record<string, number | string | null>>();
          const c = (k: string) => groups.reduce((a, g) => a + (Number(g[k]) || 0), 0);
          const reviewStats = groups.map(({ original_status, total, kept, relabelled, unreviewed_out, in_dataset }) =>
            ({ original_status, total, kept, relabelled, unreviewed_out, in_dataset }));
          const lastT = groups.map((g) => g.last_t as string | null).filter(Boolean).sort().pop() ?? null;
          const { results: relabelPairs } = await env.DB.prepare(
            `SELECT original_label AS from_label, label AS to_label, COUNT(*) AS n
             FROM samples WHERE review_action = 'relabel' AND label != original_label
             GROUP BY 1, 2 ORDER BY n DESC, from_label LIMIT 12`,
          ).all();
          return jsonResponse({
            kind,
            counts: { low: c('q_low'), rejected: c('q_rejected'), kept: c('q_kept'), excluded: c('q_excluded') },
            samples: results,
            review_stats: reviewStats,
            relabel_pairs: relabelPairs,
            last_reviewed_at: lastT,
          });
        }

        if (pathname === '/api/admin/review' && request.method === 'POST') {
          const body = (await request.json().catch(() => null)) as { ids?: unknown; action?: unknown } | null;
          const status = body?.action === 'keep' ? 'accepted' : ''; // keep-only: no delete or exclude, so no sample or stat is ever lost
          const ids = (Array.isArray(body?.ids) ? body.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);
          if (!status || ids.length === 0) return jsonResponse({ error: 'Provide ids and action keep' }, 400);
          for (let i = 0; i < ids.length; i += 50) {
            const chunk = ids.slice(i, i + 50);
            await env.DB.prepare(`UPDATE samples SET status = ?, reviewed = 1, review_action = 'keep', reviewed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id IN (${chunk.map(() => '?').join(',')})`)
              .bind(status, ...chunk)
              .run();
          }
          logEvent('info', 'admin_review', { count: ids.length, status });
          return jsonResponse({ ok: true, status, count: ids.length });
        }

        if (pathname === '/api/admin/set-split' && request.method === 'POST') {
          const body = (await request.json().catch(() => null)) as {
            split?: unknown;
            player_id?: unknown;
            ids?: unknown;
          } | null;
          const split = typeof body?.split === 'string' && VALID_SPLITS.has(body.split) ? body.split : '';
          if (!split) return jsonResponse({ error: 'Invalid split' }, 400);
          // Forget cached split assignments so new saves follow the admin's choice.
          playerSplit.clear();
          splitPlayers = null;

          if (typeof body?.player_id === 'string' && body.player_id.trim()) {
            await env.DB.prepare('UPDATE samples SET split = ? WHERE player_id = ?')
              .bind(split, body.player_id.trim())
              .run();
            logEvent('info', 'admin_set_split_player', { playerId: body.player_id.trim(), split });
            return jsonResponse({ ok: true, split });
          }

          const rawIds = Array.isArray(body?.ids) ? body.ids : [];
          const ids = rawIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
          if (ids.length === 0) return jsonResponse({ error: 'Provide player_id or ids' }, 400);

          for (let i = 0; i < ids.length; i += 50) {
            const chunk = ids.slice(i, i + 50);
            const placeholders = chunk.map(() => '?').join(',');
            await env.DB.prepare(`UPDATE samples SET split = ? WHERE id IN (${placeholders})`)
              .bind(split, ...chunk)
              .run();
          }
          logEvent('info', 'admin_set_split_ids', { count: ids.length, split });
          return jsonResponse({ ok: true, split });
        }

        if (pathname === '/api/admin/report.md' && request.method === 'GET') {
          const { results } = await env.DB.prepare(
            `SELECT id, filename, label, game, detail, player_id, device, split,
                    stroke_width, mean_intensity, active_pct, created_at
             FROM samples WHERE status = 'accepted' ORDER BY id ASC`,
          ).all<SampleRow>();
          const md = buildMarkdownReport(buildSummary(results));
          return new Response(md, {
            status: 200,
            headers: {
              'Content-Type': 'text/markdown; charset=utf-8',
              'Content-Disposition': 'attachment; filename="lab8_dataset_stats.md"',
              'Cache-Control': 'no-store',
            },
          });
        }

        if (pathname === '/api/admin/export.zip' && request.method === 'GET') {
          const format = url.searchParams.get('format') || 'both';
          const split = url.searchParams.get('split') || 'all';
          const wantMnist = format === 'both' || format === 'mnist28';
          const wantRaw = format === 'both' || format === 'raw280';

          const cols = [
            'id',
            'filename',
            'label',
            'game',
            'detail',
            'player_id',
            'device',
            'split',
            'stroke_width',
            'mean_intensity',
            'active_pct',
            'created_at',
            'confidence',
            'ai_top1',
            'original_label',
            'original_status',
            'original_confidence',
            'reviewed',
            'review_action',
            'reviewed_at',
          ];
          if (wantMnist) cols.push('mnist_b64');
          if (wantRaw) cols.push('raw_b64');

          const whereSql = VALID_SPLITS.has(split) ? "WHERE status = 'accepted' AND split = ?" : "WHERE status = 'accepted'";
          const stmt = env.DB.prepare(`SELECT ${cols.join(', ')} FROM samples ${whereSql} ORDER BY id ASC`);
          const { results } = VALID_SPLITS.has(split)
            ? await stmt.bind(split).all<SampleRow>()
            : await stmt.all<SampleRow>();

          const files: Array<{ name: string; data: Uint8Array }> = [];
          const csvRows = [
            'id,filename,label,split,game,detail,player_id,device,stroke_width,mean_intensity,active_pct,created_at,confidence,ai_top1',
          ];

          for (const r of results) {
            const safeSplit = r.split === 'test_set2' ? 'test_set2' : 'train_set1';
            const csvSafe = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
            csvRows.push(
              [
                r.id,
                csvSafe(r.filename),
                r.label,
                safeSplit,
                csvSafe(r.game),
                csvSafe(r.detail),
                csvSafe(r.player_id),
                csvSafe(r.device),
                r.stroke_width,
                r.mean_intensity,
                r.active_pct,
                csvSafe(r.created_at),
                r.confidence ?? '',
                r.ai_top1 ?? '',
              ].join(','),
            );

            if (wantMnist && r.mnist_b64) {
              files.push({
                name: `dataset_arcade/${safeSplit}/mnist28/${r.label}/${r.filename}`,
                data: decodeBase64Bytes(r.mnist_b64),
              });
            }
            if (wantRaw && r.raw_b64) {
              files.push({
                name: `dataset_arcade/${safeSplit}/raw280/${r.label}/${r.filename}`,
                data: decodeBase64Bytes(r.raw_b64),
              });
            }
          }

          files.push({
            name: 'dataset_arcade/metadata.csv',
            data: new TextEncoder().encode(csvRows.join('\n') + '\n'),
          });

          const zipBytes = buildZipArchive(files);
          const safeFileFmt = wantMnist && wantRaw ? 'both' : wantRaw ? 'raw280' : 'mnist28';
          const safeFileSplit = VALID_SPLITS.has(split) ? split : 'all';

          return new Response(zipBytes, {
            status: 200,
            headers: {
              'Content-Type': 'application/zip',
              'Content-Disposition': `attachment; filename="ensia_digit_arcade_${safeFileSplit}_${safeFileFmt}.zip"`,
              'Cache-Control': 'no-store',
            },
          });
        }

        return jsonResponse({ error: 'Unknown admin endpoint' }, 404);
      }

      if (pathname.startsWith('/api/')) {
        return jsonResponse({ error: 'Not found' }, 404);
      }

      return env.ASSETS.fetch(request);
    } catch (err) {
      logEvent('error', 'worker_unhandled_error', {
        pathname,
        method: request.method,
        message: err instanceof Error ? err.message : String(err),
      });
      return jsonResponse({ error: 'Internal server error' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
