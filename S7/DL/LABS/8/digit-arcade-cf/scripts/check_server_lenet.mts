// Check: the server-side verifier (src/lenet.ts: own PNG decoder + copied model) must match the
// in-game verifier (public/app.js model on Pillow-decoded pixels) on real stored digits.
// Usage: node scripts/check_server_lenet.mts <wrangler --json export with id,label,mnist_b64>
import fs from 'node:fs';
import { decodePng28, predictLeNet5, slicesFrom } from '../src/lenet.ts';
import { execFileSync } from 'node:child_process';

const exportPath = process.argv[2];
const meta = JSON.parse(fs.readFileSync('public/assets/lenet5v2_meta.json', 'utf8'));
const bin = fs.readFileSync('public/assets/lenet5v2_weights.bin');
const slices = slicesFrom(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));

// Reference: the browser's model code from app.js on Pillow-decoded pixels.
const pixPath = exportPath + '.pixels.json';
execFileSync('python3', ['-I', 'scripts/decode_mnist.py', exportPath, pixPath]);
const src = fs.readFileSync('public/app.js', 'utf8');
const fnSrc = src.slice(src.indexOf('  function predictDigitLeNet5(img28) {'), src.indexOf('  function verifyDrawnDigit('));
const browserPredict = new Function('lenet', fnSrc + '\nreturn predictDigitLeNet5;')({ ready: true, slices });
const ref = new Map(JSON.parse(fs.readFileSync(pixPath, 'utf8')).map((r: any) => [r.id, browserPredict(Float32Array.from(r.px, (v: number) => v / 255))]));

let n = 0, maxDiff = 0, top1Mismatch = 0, undecodable = 0;
for (const r of JSON.parse(fs.readFileSync(exportPath, 'utf8'))[0].results) {
  const img = await decodePng28(Buffer.from(r.mnist_b64, 'base64'));
  if (!img) { undecodable++; continue; }
  const p = predictLeNet5(img, slices), q = ref.get(r.id) as number[];
  maxDiff = Math.max(maxDiff, ...p.map((v, i) => Math.abs(v - q[i])));
  if (p.indexOf(Math.max(...p)) !== q.indexOf(Math.max(...q))) top1Mismatch++;
  n++;
}
console.log({ compared: n, undecodable, top1Mismatch, maxProbDiff: maxDiff });
if (undecodable || top1Mismatch || maxDiff > 1e-6) { console.error('MISMATCH'); process.exit(1); }
console.log('OK: server verifier matches the in-game verifier');
