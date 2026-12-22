// Runs on the audio thread and hands microphone blocks to the page.
class Capture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0][0];

    if (channel) this.port.postMessage(channel.slice());

    return true;
  }
}

registerProcessor('yad-capture', Capture);
