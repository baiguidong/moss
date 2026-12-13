package ai.moss.cloudmobile;

import android.net.Uri;
import android.webkit.WebMessage;
import android.webkit.WebMessagePort;
import android.webkit.WebView;
import android.widget.Toast;
import java.io.InputStream;
import java.util.Scanner;
import java.util.UUID;
import org.json.JSONException;
import org.json.JSONObject;

final class WorkspaceBridge {
  final WorkspaceActivity activity;
  final WorkspaceDownload download;
  final WorkspaceSpeech speech;
  private final WebMessagePort port;
  private boolean closed;

  WorkspaceBridge(WorkspaceActivity activity, WebView web, Uri origin) {
    this.activity = activity;
    download = new WorkspaceDownload(this);
    speech = new WorkspaceSpeech(this);
    WebMessagePort[] channel = web.createWebMessageChannel();
    port = channel[0];
    port.setWebMessageCallback(new WebMessagePort.WebMessageCallback() {
      @Override public void onMessage(WebMessagePort from, WebMessage message) {
        if (closed) return;
        try {
          JSONObject value = new JSONObject(message.getData());
          String type = value.getString("type");
          if ("speak".equals(type)) speech.speak(value);
          else if ("cancelSpeech".equals(type)) speech.cancel();
          else if ("busy".equals(type)) notice("正在下载，请稍后再试");
          else download.receive(type, value);
        } catch (JSONException ignored) {}
      }
    });
    String token = UUID.randomUUID().toString();
    try (InputStream input = activity.getResources().openRawResource(R.raw.workspace_bridge);
         Scanner scanner = new Scanner(input, "UTF-8")) {
      String script = scanner.useDelimiter("\\A").next();
      web.evaluateJavascript("(" + script + ")(" + JSONObject.quote(token) + "," + JSONObject.quote(origin.toString()) + ")", result -> {
        if (closed) channel[1].close();
        else web.postWebMessage(new WebMessage(token, new WebMessagePort[] {channel[1]}), origin);
      });
    } catch (java.io.IOException e) { throw new IllegalStateException(e); }
  }

  void speechEvent(String event, String id) {
    // The renderer allocates numeric IDs and ignores callbacks for stopped utterances.
    try {
      reply("{\"type\":" + JSONObject.quote(event) + ",\"id\":" + Long.parseLong(id) + "}");
    } catch (NumberFormatException ignored) {}
  }

  void chooseDownload(String name, String mime) {
    activity.runOnUiThread(() -> {
      if (!closed) activity.chooseDownload(this, name, mime);
    });
  }

  void downloadReply(boolean ok, boolean canceled) {
    reply("{\"type\":\"download\",\"ok\":" + ok + ",\"canceled\":" + canceled + "}");
  }

  private void reply(String json) {
    activity.runOnUiThread(() -> {
      if (!closed) port.postMessage(new WebMessage(json));
    });
  }

  void notice(String text) {
    activity.runOnUiThread(() -> {
      if (!closed) Toast.makeText(activity, text, Toast.LENGTH_SHORT).show();
    });
  }

  void close() {
    closed = true;
    port.close();
    speech.close();
    download.close();
  }
}
