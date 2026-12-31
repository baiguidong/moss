// Windows system dictation and X-ASR share the same 16 kHz mono capture.
export function captureVoiceAudio(sessionId: string, onReady: () => void, onError: (error: Error) => void) {
  let closed = false;
  let ready = false;
  let stream: MediaStream | undefined;
  let context: AudioContext | undefined;
  let processor: AudioWorkletNode | undefined;
  let samples = new Float32Array(640);
  let offset = 0;

  const fail = (message: string) => {
    if (closed) return;
    close();
    onError(new Error(message));
  };

  function flush() {
    if (!offset) return;
    void window.agentDesktop.ipcInvoke('voice-native:audio', {
      sessionId, samples: offset === samples.length ? samples : samples.slice(0, offset),
    }).catch(() => fail('音频传输中断，请重试。'));
    samples = new Float32Array(640);
    offset = 0;
  }

  function close(commit = false) {
    if (closed) return;
    closed = true;
    stream?.getTracks().forEach(track => track.stop());
    processor?.port.close();
    processor?.disconnect();
    void context?.close().catch(() => undefined);
    if (commit) flush();
  }

  async function start() {
    // A live MediaStream does not buffer speech while the worklet is loading.
    context = new AudioContext({ sampleRate: 16000 });
    await context.audioWorklet.addModule(new URL('./voice-processor.js', import.meta.url));
    if (closed) return;
    processor = new AudioWorkletNode(context, 'moss-voice', {
      numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit',
    });
    processor.onprocessorerror = () => fail('音频采集异常，请重试。');
    processor.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      if (closed) return;
      if (!ready) {
        ready = true;
        onReady();
      }
      for (let start = 0; start < data.length;) {
        const count = Math.min(samples.length - offset, data.length - start);
        samples.set(data.subarray(start, start + count), offset);
        start += count;
        offset += count;
        if (offset === samples.length) flush();
      }
    };
    await context.resume();
    if (closed) return;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, noiseSuppression: true, autoGainControl: true, echoCancellation: true },
      video: false,
    });
    if (closed) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    stream.getAudioTracks()[0].onended = () => fail('麦克风已断开，请检查输入设备。');
    context.createMediaStreamSource(stream).connect(processor);
  }
  void start().catch(error => fail(error.name === 'NotAllowedError'
    ? '麦克风权限被拒绝，请在系统设置中允许 Moss 访问麦克风。'
    : '麦克风启动失败，请检查输入设备后重试。'));
  return close;
}
