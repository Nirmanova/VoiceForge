import { BrowserWindow } from "electron";
import * as path from "path";
import { logger } from "./utils";

const SILENCE_MS = 1500;
const MIN_RECORDING_MS = 500;
const CHECK_INTERVAL_MS = 100;

let vadWindow: BrowserWindow | null = null;
let active = false;
let speechStartTime = 0;

function getVadPreloadPath(): string {
  return path.join(__dirname, "vad-preload.js");
}

function getVadDataUrl(sensitivity: number): string {
  const threshold = sensitivity * 0.05;
  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body>
<script>
(function() {
  if (!window.vadAPI) return;
  let audioContext = null;
  let stream = null;
  let analyser = null;
  let lastLoudAt = 0;
  let started = false;
  let intervalId = null;
  const SILENCE_MS = ${SILENCE_MS};
  const MIN_MS = ${MIN_RECORDING_MS};
  const THRESHOLD = ${threshold};
  const CHECK_MS = ${CHECK_INTERVAL_MS};

  function stop() {
    if (intervalId) clearInterval(intervalId);
    intervalId = null;
    if (stream) stream.getTracks().forEach(function(t) { t.stop(); });
    if (audioContext) audioContext.close();
    stream = null;
    audioContext = null;
    analyser = null;
    started = false;
  }

  window.vadStart = function(deviceId, sens) {
    stop();
    var thr = (typeof sens === 'number') ? sens * 0.05 : THRESHOLD;
    var constraints = deviceId ? { audio: { deviceId: { exact: deviceId } } } : { audio: true };
    navigator.mediaDevices.getUserMedia(constraints).then(function(s) {
      stream = s;
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      var src = audioContext.createMediaStreamSource(stream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      src.connect(analyser);
      var data = new Uint8Array(analyser.frequencyBinCount);
      lastLoudAt = 0;
      started = false;
      intervalId = setInterval(function() {
        if (!analyser) return;
        analyser.getByteFrequencyData(data);
        var sum = 0;
        for (var i = 0; i < data.length; i++) sum += data[i];
        var avg = sum / data.length / 255;
        var now = Date.now();
        if (avg > thr) {
          lastLoudAt = now;
          if (!started) {
            started = true;
            speechStartTime = now;
            window.vadAPI.send('vad:speech-start');
          }
        } else {
          if (started && (now - lastLoudAt) >= SILENCE_MS) {
            if (now - speechStartTime >= MIN_MS) {
              window.vadAPI.send('vad:speech-end');
            }
            started = false;
          }
        }
      }, CHECK_MS);
    }).catch(function(err) {
      window.vadAPI.send('vad:error', err.message);
    });
  };
  window.vadStop = stop;
})();
</script>
</body>
</html>
`;
  return "data:text/html;charset=utf-8," + encodeURIComponent(html);
}

export function startVAD(micDeviceId?: string, sensitivity: number = 0.5): Promise<void> {
  if (vadWindow && !vadWindow.isDestroyed()) {
    vadWindow.webContents.executeJavaScript(
      `window.vadStart(${micDeviceId ? JSON.stringify(micDeviceId) : "null"}, ${sensitivity})`
    ).catch((e) => logger("error", "VAD restart failed", e));
    active = true;
    return Promise.resolve();
  }

  vadWindow = new BrowserWindow({
    width: 1,
    height: 1,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: getVadPreloadPath(),
    },
  });

  vadWindow.loadURL(getVadDataUrl(sensitivity));
  active = true;

  return new Promise((resolve) => {
    vadWindow!.webContents.once("did-finish-load", () => {
      vadWindow!.webContents.executeJavaScript(
        `window.vadStart(${micDeviceId ? JSON.stringify(micDeviceId) : "null"}, ${sensitivity})`
      ).then(resolve).catch((e) => {
        logger("error", "VAD start failed", e);
        active = false;
        resolve();
      });
    });
  });
}

export async function stopVAD(): Promise<void> {
  active = false;
  if (vadWindow && !vadWindow.isDestroyed()) {
    try {
      await vadWindow.webContents.executeJavaScript(
        "window.vadStop && window.vadStop()"
      );
      await new Promise((r) => setTimeout(r, 150));
    } catch { /* ignore */ }
    if (!vadWindow.isDestroyed()) vadWindow.close();
  }
  vadWindow = null;
}

export function isVADActive(): boolean {
  return active;
}

export function getVadWindow(): BrowserWindow | null {
  return vadWindow;
}
