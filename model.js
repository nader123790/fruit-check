// Runs the fruit model (EfficientNet-B0 v3, exported to ONNX) inside the browser with onnxruntime-web.
// Preprocessing copies app/classifier.py: shrink to <=1024 px, pad to a square with a fixed colour,
// resize to 224, normalise with ImageNet mean/std. Probabilities use the temperature fitted on val.
const MODEL = {
  url: "model.onnx",
  classes: ["apple_bad", "apple_good", "banana_bad", "banana_good", "guava_bad", "guava_good",
            "lime_bad", "lime_good", "orange_bad", "orange_good", "pomegranate_bad", "pomegranate_good"],
  temperature: 0.7177795893177258,
  size: 224,
  fill: [124, 116, 104],
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  version: "v3",
};

let _session = null;

async function loadModel(onProgress) {
  if (_session) return _session;
  ort.env.wasm.numThreads = 1; // GitHub Pages has no cross-origin isolation, so no threads
  const res = await fetch(MODEL.url);
  if (!res.ok) throw new Error("model download failed: " + res.status);
  const total = +res.headers.get("content-length") || 16.1e6;
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    if (onProgress) onProgress(Math.min(1, got / total));
  }
  const buf = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { buf.set(p, o); o += p.length; }
  _session = await ort.InferenceSession.create(buf, { executionProviders: ["wasm"] });
  return _session;
}

// image: anything drawImage accepts (ImageBitmap / HTMLImageElement), already EXIF-rotated by the browser.
// Returns the 224x224 canvas the model sees.
function modelView(image) {
  const w = image.width, h = image.height;
  const k = Math.min(1, 1024 / Math.max(w, h));           // like PIL thumbnail(1024)
  const sw = Math.max(1, Math.round(w * k)), sh = Math.max(1, Math.round(h * k));
  let m = Math.max(sw, sh);
  let c = document.createElement("canvas");
  c.width = c.height = m;
  let ctx = c.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = `rgb(${MODEL.fill.join(",")})`;
  ctx.fillRect(0, 0, m, m);
  ctx.drawImage(image, Math.floor((m - sw) / 2), Math.floor((m - sh) / 2), sw, sh);
  // shrink in halves (close to the antialiased resize used in training), then to 224
  while (m > 2 * MODEL.size) {
    const n = Math.ceil(m / 2);
    const d = document.createElement("canvas");
    d.width = d.height = n;
    const dc = d.getContext("2d");
    dc.imageSmoothingEnabled = true;
    dc.imageSmoothingQuality = "high";
    dc.drawImage(c, 0, 0, n, n);
    c = d; m = n;
  }
  const out = document.createElement("canvas");
  out.width = out.height = MODEL.size;
  const oc = out.getContext("2d", { willReadFrequently: true });
  oc.imageSmoothingEnabled = true;
  oc.imageSmoothingQuality = "high";
  oc.drawImage(c, 0, 0, MODEL.size, MODEL.size);
  return out;
}

function toTensor(view) {
  const S = MODEL.size, px = view.getContext("2d").getImageData(0, 0, S, S).data;
  const x = new Float32Array(3 * S * S);
  for (let i = 0; i < S * S; i++) {
    for (let ch = 0; ch < 3; ch++) {
      x[ch * S * S + i] = (px[i * 4 + ch] / 255 - MODEL.mean[ch]) / MODEL.std[ch];
    }
  }
  return new ort.Tensor("float32", x, [1, 3, S, S]);
}

// Returns {probs: {class: p} sorted high->low, view: canvas}
async function predict(image) {
  const s = await loadModel();
  const view = modelView(image);
  const out = await s.run({ input: toTensor(view) });
  const logits = Array.from(out.logits.data).map(v => v / MODEL.temperature);
  const mx = Math.max(...logits);
  const e = logits.map(v => Math.exp(v - mx));
  const sum = e.reduce((a, b) => a + b, 0);
  const pairs = MODEL.classes.map((c, i) => [c, e[i] / sum]).sort((a, b) => b[1] - a[1]);
  return { probs: Object.fromEntries(pairs), view };
}

// File -> image with the phone's EXIF rotation applied
async function fileToImage(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch (e) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  }
}
