package ai.moss.cloudmobile;

import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.Locale;
import org.json.JSONObject;

final class WorkspaceSpeech {
  private final WorkspaceBridge bridge;
  private TextToSpeech engine;
  private boolean ready;
  private JSONObject pending;

  WorkspaceSpeech(WorkspaceBridge bridge) { this.bridge = bridge; }

  void speak(JSONObject request) {
    cancel();
    pending = request;
    if (ready) { play(); return; }
    if (engine != null) return;
    engine = new TextToSpeech(bridge.activity, status -> new Handler(Looper.getMainLooper()).post(() -> {
      if (engine == null) return;
      if (status != TextToSpeech.SUCCESS) {
        if (pending != null) bridge.speechEvent("error", pending.optString("id"));
        close();
        return;
      }
      engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
        @Override public void onStart(String id) { bridge.speechEvent("start", id); }
        @Override public void onDone(String id) { bridge.speechEvent("end", id); }
        @Override public void onError(String id) { bridge.speechEvent("error", id); }
      });
      ready = true;
      if (pending != null) play();
    }));
  }

  private void play() {
    String id = pending.optString("id");
    String text = pending.optString("text");
    Locale language = Locale.forLanguageTag(pending.optString("lang"));
    pending = null;
    if (text.isEmpty() || text.length() > TextToSpeech.getMaxSpeechInputLength() ||
        engine.setLanguage(language) < TextToSpeech.LANG_AVAILABLE ||
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) {
      bridge.speechEvent("error", id);
    }
  }

  void cancel() {
    pending = null;
    if (ready) engine.stop();
  }

  void close() {
    cancel();
    if (engine != null) engine.shutdown();
    engine = null;
    ready = false;
  }
}
