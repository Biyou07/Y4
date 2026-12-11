// Server-side copy of the in-game verifier (Part I LeNet-5), so every saved digit gets a confidence
// even when the player's page is outdated or the model failed to load on their phone.
// predictLeNet5 is copied verbatim from predictDigitLeNet5 in public/app.js (types added only).

export interface LeNetMeta { offset: number; length: number }

export function slicesFrom(meta: LeNetMeta[], weights: ArrayBuffer): Float32Array[] {
  const all = new Float32Array(weights);
  return meta.map((m) => all.subarray(m.offset, m.offset + m.length));
}

const PNG_SIG = [137, 80, 78, 71, 13, 10, 26, 10];
const CHANNELS: Record<number, number> = { 0: 1, 2: 3, 4: 2, 6: 4 }; // gray, RGB, gray+alpha, RGBA

/** Decode a 28x28, 8-bit, non-interlaced PNG (what the game's canvas produces) to the
 *  first channel scaled to 0..1 -- the same values the game feeds the model. Null if unsupported. */
export async function decodePng28(bytes: Uint8Array): Promise<Float32Array | null> {
  if (bytes.length < 33 || PNG_SIG.some((v, i) => bytes[i] !== v)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0, height = 0, channels = 0;
  const idat: Uint8Array[] = [];
  for (let pos = 8; pos + 8 <= bytes.length; ) {
    const len = view.getUint32(pos);
    const type = String.fromCharCode(...bytes.subarray(pos + 4, pos + 8));
    const data = bytes.subarray(pos + 8, pos + 8 + len);
    if (type === 'IHDR') {
      width = view.getUint32(pos + 8);
      height = view.getUint32(pos + 12);
      const bitDepth = data[8], colorType = data[9], interlace = data[12];
      if (bitDepth !== 8 || interlace !== 0 || !(colorType in CHANNELS)) return null;
      channels = CHANNELS[colorType];
    } else if (type === 'IDAT') {
      idat.push(data);
    } else if (type === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  if (width !== 28 || height !== 28 || !channels || idat.length === 0) return null;

  const zipped = new Blob(idat as BlobPart[]).stream().pipeThrough(new DecompressionStream('deflate'));
  const raw = new Uint8Array(await new Response(zipped).arrayBuffer());
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) return null;

  const px = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? px[y * stride + x - channels] : 0; // left
      const b = y > 0 ? px[(y - 1) * stride + x] : 0; // up
      const c = x >= channels && y > 0 ? px[(y - 1) * stride + x - channels] : 0; // up-left
      let v = line[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) return null;
      px[y * stride + x] = v & 255;
    }
  }
  const img = new Float32Array(784);
  for (let i = 0; i < 784; i++) img[i] = px[i * channels] / 255.0;
  return img;
}

export function predictLeNet5(img28: Float32Array, slices: Float32Array[]): number[] {
  const [c1w, c1b, c2w, c2b, d1w, d1b, d2w, d2b, d3w, d3b] = slices;

  // Conv2D(6, 5x5, valid) + ReLU -> (24,24,6)
  const c1 = new Float32Array(24 * 24 * 6);
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      for (let f = 0; f < 6; f++) {
        let sum = c1b[f];
        for (let ky = 0; ky < 5; ky++) {
          const rowBase = (y + ky) * 28 + x;
          const wRow = ky * 5;
          for (let kx = 0; kx < 5; kx++) {
            sum += img28[rowBase + kx] * c1w[(wRow + kx) * 6 + f];
          }
        }
        c1[(y * 24 + x) * 6 + f] = sum > 0 ? sum : 0;
      }
    }
  }

  // MaxPool2D(2,2) -> (12,12,6)
  const p1 = new Float32Array(12 * 12 * 6);
  for (let y = 0; y < 12; y++) {
    for (let x = 0; x < 12; x++) {
      const y0 = y * 2, x0 = x * 2;
      for (let f = 0; f < 6; f++) {
        const a = c1[(y0 * 24 + x0) * 6 + f];
        const b = c1[(y0 * 24 + x0 + 1) * 6 + f];
        const c = c1[((y0 + 1) * 24 + x0) * 6 + f];
        const d = c1[((y0 + 1) * 24 + x0 + 1) * 6 + f];
        p1[(y * 12 + x) * 6 + f] = Math.max(a, b, c, d);
      }
    }
  }

  // Conv2D(16, 5x5, valid) + ReLU -> (8,8,16)
  const c2 = new Float32Array(8 * 8 * 16);
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      for (let f = 0; f < 16; f++) {
        let sum = c2b[f];
        for (let ky = 0; ky < 5; ky++) {
          for (let kx = 0; kx < 5; kx++) {
            const pBase = ((y + ky) * 12 + (x + kx)) * 6;
            const wBase = (ky * 5 + kx) * 6 * 16 + f;
            for (let cin = 0; cin < 6; cin++) {
              sum += p1[pBase + cin] * c2w[wBase + cin * 16];
            }
          }
        }
        c2[(y * 8 + x) * 16 + f] = sum > 0 ? sum : 0;
      }
    }
  }

  // MaxPool2D(2,2) -> (4,4,16) = 256
  const p2 = new Float32Array(256);
  for (let y = 0; y < 4; y++) {
    for (let x = 0; x < 4; x++) {
      const y0 = y * 2, x0 = x * 2;
      for (let f = 0; f < 16; f++) {
        const a = c2[(y0 * 8 + x0) * 16 + f];
        const b = c2[(y0 * 8 + x0 + 1) * 16 + f];
        const c = c2[((y0 + 1) * 8 + x0) * 16 + f];
        const d = c2[((y0 + 1) * 8 + x0 + 1) * 16 + f];
        p2[(y * 4 + x) * 16 + f] = Math.max(a, b, c, d);
      }
    }
  }

  const dense = (inp: Float32Array, w: Float32Array, b: Float32Array, outLen: number, relu: boolean) => {
    const out = new Float32Array(outLen);
    for (let j = 0; j < outLen; j++) {
      let sum = b[j];
      for (let i = 0; i < inp.length; i++) sum += inp[i] * w[i * outLen + j];
      out[j] = relu && sum < 0 ? 0 : sum;
    }
    return out;
  };

  const h1 = dense(p2, d1w, d1b, 120, true);
  const h2 = dense(h1, d2w, d2b, 84, true);
  const logits = dense(h2, d3w, d3b, 10, false);
  const maxL = Math.max(...logits);
  const exps = Array.from(logits, (v) => Math.exp(v - maxL));
  const sumE = exps.reduce((a, b) => a + b, 0);
  return exps.map((v) => v / sumE);
}
