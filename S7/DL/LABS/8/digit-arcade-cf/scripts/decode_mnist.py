"""Decode stored 28x28 PNGs (from a wrangler --json export) into the pixel arrays the verifier sees."""
import base64, io, json, sys, warnings
from PIL import Image

warnings.filterwarnings('ignore', category=DeprecationWarning)
rows = json.load(open(sys.argv[1]))[0]['results']
out = []
for r in rows:
    im = Image.open(io.BytesIO(base64.b64decode(r['mnist_b64']))).convert('RGBA')
    assert im.size == (28, 28), (r['id'], im.size)
    out.append({'id': r['id'], 'label': r['label'], 'px': [p[0] for p in im.getdata()]})  # red channel = getImageData()[i*4]
json.dump(out, open(sys.argv[2], 'w'))
print(len(out), 'decoded')
