import { encodeWav } from './wav';

/** Capture mono PCM in short chunks for progressive transcription. */
export async function startCapture(onClip, maxDurationMs = 300000, onLimit = () => {}) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true } });
  let context;
  let lock;
  let source;
  let node;
  let blocks = [];
  let samples = 0;
  let quiet = 0;
  let finishFlush;
  let stopped = false;
  let captured = 0;
  let reached = false;
  function emit() {
    if (samples < context.sampleRate / 20) { blocks = []; samples = 0; return; }
    const wav = encodeWav(blocks, context.sampleRate);
    blocks = []; samples = 0; quiet = 0;
    onClip(wav);
  }
  try {
    context = new AudioContext();
    await context.audioWorklet.addModule('/capture-worklet.js');
    source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, 'kissa-capture');
    node.port.onmessage = event => {
      if (event.data === 'flushed') { finishFlush?.(); return; }
      const remaining = Math.max(0, Math.floor(context.sampleRate * maxDurationMs / 1000) - captured);
      const block = event.data.subarray(0, remaining);
      if (!block.length) return;
      captured += block.length;
      blocks.push(block); samples += block.length;
      const energy = Math.sqrt(block.reduce((sum, value) => sum + value * value, 0) / block.length);
      quiet = energy < 0.015 ? quiet + block.length : 0;
      const seconds = samples / context.sampleRate;
      if (seconds >= 10 || (seconds >= 4 && quiet >= context.sampleRate * 0.45)) emit();
      if (!reached && captured >= Math.floor(context.sampleRate * maxDurationMs / 1000)) {
        reached = true;
        emit();
        onLimit();
      }
    };
    source.connect(node);
    node.connect(context.destination);
    await context.resume();
    try { lock = await navigator.wakeLock?.request('screen'); } catch { /* Optional capability. */ }
    return {
      async stop() {
        if (stopped) return;
        stopped = true;
        try {
          source.disconnect();
          await new Promise(resolve => {
            finishFlush = resolve;
            node.port.postMessage('flush');
            setTimeout(resolve, 500);
          });
          emit();
        } finally {
          node.port.onmessage = null;
          node.disconnect();
          stream.getTracks().forEach(track => track.stop());
          await context.close();
          if (lock && !lock.released) await lock.release();
        }
      }
    };
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    if (context && context.state !== 'closed') await context.close();
    throw error;
  }
}
