package ai.moss.cloudmobile;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;
import android.util.Base64;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

final class WorkspaceDownload {
  private final WorkspaceBridge bridge;
  private final ContentResolver resolver;
  private final ExecutorService writer = Executors.newSingleThreadExecutor();
  // Owned by the writer thread, including rollback on navigation or write failure.
  private Uri destination;
  private OutputStream stream;
  private File staged;
  private String stagedName;
  private String stagedMime;

  WorkspaceDownload(WorkspaceBridge bridge) {
    this.bridge = bridge;
    resolver = bridge.activity.getContentResolver();
  }

  void receive(String type, JSONObject message) {
    if ("begin".equals(type)) {
      String name = message.optString("name", "download").replaceAll("[\\p{Cntrl}/\\\\]", "_").trim();
      if (name.isEmpty() || name.equals(".") || name.equals("..")) name = "download";
      String mime = message.optString("mime", "application/octet-stream");
      if (Build.VERSION.SDK_INT < 29) {
        final String displayName = name;
        write(() -> {
          discard();
          staged = File.createTempFile("download-", ".part", bridge.activity.getCacheDir());
          stream = new FileOutputStream(staged);
          stagedName = displayName;
          stagedMime = mime;
        });
        return;
      }
      ContentValues values = new ContentValues();
      values.put(MediaStore.Downloads.DISPLAY_NAME, name);
      values.put(MediaStore.Downloads.MIME_TYPE, mime);
      values.put(MediaStore.Downloads.IS_PENDING, 1);
      write(() -> {
        discard();
        open(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values));
      });
    } else if ("chunk".equals(type)) {
      write(() -> {
        String data = message.getString("data");
        if (stream == null || data.length() > 43692) throw new IOException("Invalid chunk");
        stream.write(Base64.decode(data, Base64.NO_WRAP));
      });
    } else if ("finish".equals(type)) {
      if (Build.VERSION.SDK_INT < 29) {
        writer.execute(() -> {
          try {
            if (stream == null) throw new IOException("No file");
            stream.close();
            stream = null;
            bridge.chooseDownload(stagedName, stagedMime);
          } catch (IOException e) {
            discard();
            bridge.downloadReply(false, false);
          }
        });
        return;
      }
      write(() -> {
        if (stream == null) throw new IOException("No file");
        stream.close();
        stream = null;
        ContentValues done = new ContentValues();
        done.put(MediaStore.Downloads.IS_PENDING, 0);
        if (resolver.update(destination, done, null, null) != 1) throw new IOException("Cannot publish file");
        destination = null;
        bridge.notice("文件已保存到下载目录");
      });
    } else if ("abort".equals(type)) {
      writer.execute(this::discard);
      bridge.notice("下载失败，请重试");
    }
  }

  void selected(Uri uri) {
    if (uri == null) {
      writer.execute(this::discard);
      bridge.downloadReply(false, true);
      return;
    }
    // Legacy document providers can return an existing user-selected file. Finish
    // receiving the entire download before opening it, and never delete that URI.
    write(() -> {
      try (FileInputStream input = new FileInputStream(staged);
           OutputStream output = resolver.openOutputStream(uri, "wt")) {
        if (output == null) throw new IOException("Cannot open file");
        byte[] bytes = new byte[32768];
        int count;
        while ((count = input.read(bytes)) != -1) output.write(bytes, 0, count);
      } finally { discard(); }
      bridge.notice("文件已保存");
    });
  }

  private void open(Uri uri) throws IOException {
    if (uri == null) throw new IOException("Cannot create file");
    destination = uri;
    stream = resolver.openOutputStream(uri, "wt");
    if (stream == null) throw new IOException("Cannot open file");
  }

  private interface Write { void run() throws Exception; }

  private void write(Write operation) {
    writer.execute(() -> {
      try {
        operation.run();
        bridge.downloadReply(true, false);
      } catch (Exception e) {
        discard();
        bridge.downloadReply(false, false);
      }
    });
  }

  private void discard() {
    if (stream != null) {
      try { stream.close(); } catch (IOException ignored) {}
      stream = null;
    }
    if (staged != null) { staged.delete(); staged = null; }
    if (destination != null) {
      try { resolver.delete(destination, null, null); } catch (RuntimeException ignored) {}
      destination = null;
    }
  }

  void close() {
    writer.execute(this::discard);
    writer.shutdown();
  }
}
