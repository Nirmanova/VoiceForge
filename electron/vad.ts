import { BrowserWindow } from "electron";
import * as path from "path";
import { logger } from "./utils";

const SILENCE_MS = 1500;
const MIN_RECORDING_MS = 500;
const SPEECH_THRESHOLD = 0.02;
const CHECK_INTERVAL_MS = 100;

let vadWindow: BrowserWindow | null = null;
let active = false;
let speechStartTime = 0;

function getVadPreloadPath(): string {
  return path.join(__dirname, "vad-preload.js");
}

function getVadDataUrl(): string {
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
  const THRESHOLD = ${SPEECH_THRESHOLD};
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

  window.vadStart = function(deviceId) {
    stop();
    const constraints = deviceId ? { audio: { deviceId: { exact: deviceId } } } : { audio: true };
    navigator.mediaDevices.getUserMedia(constraints).then(function(s) {
      stream = s;
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const src = audioContext.createMediaStreamSource(stream);
      analyser = audioContext.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      lastLoudAt = 0;
      started = false;
      intervalId = setInterval(function() {
        if (!analyser) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length / 255;
        const now = Date.now();
        if (avg > THRESHOLD) {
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

export function startVAD(micDeviceId?: string): Promise<void> {
  if (vadWindow && !vadWindow.isDestroyed()) {
    vadWindow.webContents.send("vad:run", micDeviceId);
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

  vadWindow.loadURL(getVadDataUrl());
  active = true;

  return new Promise((resolve) => {
    vadWindow!.webContents.once("did-finish-load", () => {
      vadWindow!.webContents.executeJavaScript(
        `window.vadStart(${micDeviceId ? JSON.stringify(micDeviceId) : ""})`
      ).then(resolve).catch((e) => {
        logger("error", "VAD start failed", e);
        active = false;
        resolve();
      });
    });
  });
}

export function stopVAD(): void {
  active = false;
  if (vadWindow && !vadWindow.isDestroyed()) {
    vadWindow.webContents.executeJavaScript("window.vadStop && window.vadStop()").catch(() => {});
    vadWindow.close();
  }
  vadWindow = null;
}

export function isVADActive(): boolean {
  return active;
}

export function getVadWindow(): BrowserWindow | null {
  return vadWindow;
}
