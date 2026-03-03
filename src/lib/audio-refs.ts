export const audioRefs = {
  mediaRecorder: null as MediaRecorder | null,
  audioContext: null as AudioContext | null,
  analyserNode: null as AnalyserNode | null,
  stream: null as MediaStream | null,
};

export function cleanupAudioRefs(): void {
  if (audioRefs.stream) {
    audioRefs.stream.getTracks().forEach((t) => t.stop());
  }
  if (audioRefs.audioContext?.state !== "closed") {
    audioRefs.audioContext?.close();
  }
  audioRefs.mediaRecorder = null;
  audioRefs.audioContext = null;
  audioRefs.analyserNode = null;
  audioRefs.stream = null;
}
