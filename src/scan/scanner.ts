import { BarcodeDetector as ZXingDetector, prepareZXingModule } from "barcode-detector/ponyfill";
import wasmUrl from "zxing-wasm/reader/zxing_reader.wasm?url";

// Serve the WebAssembly decoder from our own site (works offline, no third-party CDN).
prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path) } });

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "qr_code"] as const;
type Detector = { detect(src: ImageBitmapSource): Promise<{ rawValue: string }[]> };

async function makeDetector(): Promise<Detector> {
  const Native = (globalThis as { BarcodeDetector?: { new (o: object): Detector; getSupportedFormats(): Promise<string[]> } }).BarcodeDetector;
  if (Native) {
    try {
      const ok = await Native.getSupportedFormats();
      if (FORMATS.every((f) => ok.includes(f))) return new Native({ formats: [...FORMATS] });
    } catch { /* fall back to ZXing */ }
  }
  return new ZXingDetector({ formats: [...FORMATS] });
}

export type ScanError = "no-camera" | "denied" | "failed";

// Without a size, browsers often give 640x480: too few dots for a barcode unless it is held closer than the lens can focus.
const VIDEO = { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } };
/** Camera extras TypeScript's DOM types don't list yet. */
type Extras = { focusMode?: string; zoom?: number; torch?: boolean };
type Caps = { focusMode?: string[]; zoom?: { min: number; max: number }; torch?: boolean };

/** The part of the camera picture around the marked box, in camera dots. The video fills its area ("cover"), so its edges are cut off. */
export function boxArea(vw: number, vh: number, cw: number, ch: number): { x: number; y: number; w: number; h: number } {
  const scale = cw && ch ? Math.max(cw / vw, ch / vh) : 1;
  const w = Math.round(Math.min(vw, (cw || vw) / scale) * 0.96), h = Math.round(Math.min(vh, (ch || vh) / scale) * 0.64);
  return { x: Math.round((vw - w) / 2), y: Math.round((vh - h) / 2), w, h };
}

function draw(canvas: HTMLCanvasElement, src: CanvasImageSource, x: number, y: number, w: number, h: number, dw = w, dh = h): HTMLCanvasElement {
  canvas.width = dw; canvas.height = dh;
  canvas.getContext("2d", { willReadFrequently: true })!.drawImage(src, x, y, w, h, 0, 0, dw, dh);
  return canvas;
}

export interface Scanner { stop: () => void; torch?: (on: boolean) => Promise<void> } // torch only when the phone has one

/** Opens the back camera in `video` and keeps scanning. onCode fires once per barcode; the same one fires again
 * only after it has left the frame for a second (so one can = one count). */
export async function startScanner(video: HTMLVideoElement, onCode: (code: string) => void): Promise<Scanner> {
  if (!navigator.mediaDevices?.getUserMedia) throw "no-camera" as ScanError;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: VIDEO, audio: false });
  } catch (e) {
    throw ((e as DOMException)?.name === "NotAllowedError" ? "denied" : "no-camera") as ScanError;
  }
  video.srcObject = stream;
  video.playsInline = true;
  video.muted = true;
  await video.play().catch(() => {});

  const track = stream.getVideoTracks()[0];
  const caps = (track?.getCapabilities?.() ?? {}) as Caps;
  const extras: Extras = {};
  // Each call replaces every earlier setting, so always send the whole set; one entry per extra, so an unsupported one is skipped alone.
  const apply = () => track.applyConstraints({ ...VIDEO, advanced: Object.entries(extras).map(([k, v]) => ({ [k]: v })) as MediaTrackConstraintSet[] });
  if (caps.focusMode?.includes("continuous")) extras.focusMode = "continuous";
  if (caps.zoom && caps.zoom.max >= 1.5) extras.zoom = Math.max(caps.zoom.min, Math.min(2, caps.zoom.max)); // hold it further away, where the lens can focus
  if (Object.keys(extras).length) await apply().catch(() => {});

  const detector = await makeDetector();
  const canvas = document.createElement("canvas");
  let stopped = false, last = "", lastSeen = 0, pass = 0;
  const stop = () => { stopped = true; stream.getTracks().forEach((t) => t.stop()); video.srcObject = null; };
  const tick = async () => {
    if (stopped) return;
    try {
      if (video.readyState >= 2 && video.videoWidth) {
        const a = boxArea(video.videoWidth, video.videoHeight, video.clientWidth, video.clientHeight);
        // mostly the marked box; every third look takes in the whole picture (big QR codes, a pack held off-centre)
        const hit = (await detector.detect(pass++ % 3 === 2 ? video : draw(canvas, video, a.x, a.y, a.w, a.h)))[0];
        if (hit?.rawValue && !stopped) {
          const now = Date.now(), fresh = hit.rawValue !== last || now - lastSeen > 1000;
          last = hit.rawValue; lastSeen = now;
          if (fresh) onCode(hit.rawValue);
        }
      }
    } catch { /* a bad frame; keep trying */ }
    setTimeout(tick, 50);
  };
  tick();
  return { stop, ...(caps.torch && { torch: (on: boolean) => { extras.torch = on; return apply(); } }) };
}

/** Finds a barcode in a photo. The phone's own camera app focuses better than a web page can. null = nothing readable. */
export async function readPhoto(file: Blob): Promise<string | null> {
  const img = await createImageBitmap(file);
  try {
    const detector = await makeDetector(), canvas = document.createElement("canvas"), long = Math.max(img.width, img.height);
    for (const size of [3000, 1600, 900]) { // smaller copies smooth out noise and blur
      const k = Math.min(1, size / long);
      const hit = (await detector.detect(draw(canvas, img, 0, 0, img.width, img.height, Math.round(img.width * k), Math.round(img.height * k))))[0];
      if (hit?.rawValue) return hit.rawValue;
    }
    return null;
  } finally { img.close(); }
}
