// Backfill verifier probabilities using the exact predictDigitLeNet5 source from app.js.
const fs = require('fs');
const [appJs, metaPath, binPath, pixPath, rowsPath, sqlOut] = process.argv.slice(2);
const src = fs.readFileSync(appJs, 'utf8');
const start = src.indexOf('  function predictDigitLeNet5(img28) {');
const end = src.indexOf('  function verifyDrawnDigit(');
if (start < 0 || end < 0) throw new Error('predict function not found');
const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
const b = fs.readFileSync(binPath);
const all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
const lenet = { ready: true, slices: meta.map((m) => all.subarray(m.offset, m.offset + m.length)) };
const predict = new Function('lenet', src.slice(start, end) + '\nreturn predictDigitLeNet5;')(lenet);

const detailById = new Map(JSON.parse(fs.readFileSync(rowsPath, 'utf8'))[0].results.map((r) => [r.id, r]));
const rows = JSON.parse(fs.readFileSync(pixPath, 'utf8'));
let agree = 0, disagree = 0, hardTagged = 0, hardMatch = 0;
const sql = [];
const buckets = { '<50%': 0, '50-80%': 0, '>=80%': 0 };
for (const r of rows) {
  const probs = predict(Float32Array.from(r.px, (v) => v / 255));
  const p4 = probs.map((v) => Number(v.toFixed(4)));
  const top1 = probs.indexOf(Math.max(...probs));
  const conf = p4[r.label];
  buckets[conf < 0.5 ? '<50%' : conf < 0.8 ? '50-80%' : '>=80%']++;
  // Consistency with the verdict the live verifier made at play time (label may have been relabeled since).
  const m = /\|ai_(\d)/.exec(detailById.get(r.id)?.detail || '');
  if (m) { hardTagged++; if (Number(m[1]) === top1) hardMatch++; }
  else if (top1 === r.label) agree++; else disagree++;
  sql.push(`UPDATE samples SET ai_probs = '${JSON.stringify(p4)}', confidence = ${conf}, ai_top1 = ${top1} WHERE id = ${r.id} AND ai_probs IS NULL;`);
}
fs.writeFileSync(sqlOut, sql.join('\n') + '\n');
console.log(JSON.stringify({ scored: rows.length, untagged_top1_is_label: agree, untagged_top1_differs: disagree, hard_tagged: hardTagged, hard_tag_matches_top1: hardMatch, buckets }));
