// Native inference stays in a separate process. Only text and in-memory PCM
// cross this boundary, including when the model is still warming up.
const path = require('node:path');
const sherpa = require(path.resolve('sherpa-onnx.node'));

const recognizer = sherpa.createOnlineRecognizer({
  featConfig: { sampleRate: 16000, featureDim: 80 },
  modelConfig: {
    transducer: { encoder: 'encoder.int8.onnx', decoder: 'decoder.onnx', joiner: 'joiner.int8.onnx' },
    tokens: 'tokens.txt',
    modelingUnit: 'cjkchar+bpe',
    bpeVocab: 'bpe.vocab',
    provider: 'cpu', numThreads: 2, debug: 0,
  },
  decodingMethod: 'modified_beam_search',
  maxActivePaths: 4,
  hotwordsFile: 'moss-hotwords.txt',
  hotwordsScore: 1.5,
  enableEndpoint: 1,
  rule1MinTrailingSilence: 2.4,
  rule2MinTrailingSilence: 1.4,
  rule3MinUtteranceLength: 30,
});

let stream;
let current;
let previous = '';
function ingest(samples, finishing = false) {
  sherpa.acceptWaveformOnline(stream, { samples, sampleRate: 16000 });
  if (finishing) sherpa.inputFinished(stream);
  let decoded = false;
  while (sherpa.isOnlineStreamReady(recognizer, stream)) {
    sherpa.decodeOnlineStream(recognizer, stream);
    decoded = true;
  }
  if (!decoded && !finishing) return;
  const result = JSON.parse(sherpa.getOnlineStreamResultAsJson(recognizer, stream));
  const text = result.text.replace(/([，。！？；：、])\s+(?=\p{Script=Han})/gu, '$1');
  const final = finishing || sherpa.isEndpoint(recognizer, stream);
  if (final || text !== previous) {
    process.send({ sessionId: current, type: final ? 'final' : 'interim', text });
    previous = final ? '' : text;
  }
  if (final && !finishing) sherpa.reset(recognizer, stream);
}

process.on('message', ({ action, sessionId, samples }) => {
  if (action === 'start') {
    current = sessionId;
    stream = sherpa.createOnlineStream(recognizer);
    previous = '';
  } else if (current && sessionId === current) {
    if (action === 'audio') {
      ingest(samples);
    } else if (action === 'stop') {
      // Flush right context immediately, without recording extra silence.
      ingest(new Float32Array(20480), true);
      process.send({ sessionId, type: 'end' });
      stream = current = null;
    } else if (action === 'cancel') {
      stream = current = null;
    }
  }
});
process.on('disconnect', () => process.exit(0));
process.send({ type: 'loaded' });
