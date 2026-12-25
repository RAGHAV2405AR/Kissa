class KissaCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(4096);
    this.used = 0;
    this.port.onmessage = event => {
      if (event.data === 'flush') {
        if (this.used) this.port.postMessage(this.buffer.slice(0, this.used));
        this.port.postMessage('flushed');
        this.used = 0;
      }
    };
  }
  process(inputs) {
    const input = inputs[0]?.[0];
    if (input) {
      for (const sample of input) {
        this.buffer[this.used++] = sample;
        if (this.used === this.buffer.length) {
          this.port.postMessage(this.buffer);
          this.buffer = new Float32Array(4096);
          this.used = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('kissa-capture', KissaCapture);
