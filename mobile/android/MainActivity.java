package ai.moss.cloudmobile;

import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.os.IBinder;
import android.os.RemoteException;
import android.view.Gravity;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;

public final class MainActivity extends Activity {
  private static final int OPEN_SERVER = 1;
  private SavedServers servers;
  private LinearLayout list;
  private TextView notice;
  private Dialog editor;
  private String editing;
  private boolean confirmingRemoval;
  private EditText address, nickname;

  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    servers = new SavedServers(getPreferences(MODE_PRIVATE));
    setContentView(R.layout.server_settings);
    list = findViewById(R.id.server_list);
    notice = findViewById(R.id.server_error);
    findViewById(R.id.server_add).setOnClickListener(v -> showEditor(null));
    renderList();
    if (state != null && state.getBoolean("editorOpen")) {
      String saved = state.getString("editing");
      if (saved == null || servers.entries.containsKey(saved)) {
        showEditor(saved);
        address.setText(state.getString("address"));
        nickname.setText(state.getString("nickname"));
      }
    }
  }

  private void renderList() {
    list.removeAllViews();
    list.setVisibility(servers.entries.isEmpty() ? View.GONE : View.VISIBLE);
    findViewById(R.id.server_empty).setVisibility(servers.entries.isEmpty() ? View.VISIBLE : View.GONE);
    for (String url : servers.entries.keySet()) {
      View row = getLayoutInflater().inflate(R.layout.server_row, list, false);
      String title = servers.title(url);
      ((TextView) row.findViewById(R.id.server_name)).setText(title);
      ((TextView) row.findViewById(R.id.server_url)).setText(url);
      boolean recent = url.equals(servers.recent());
      row.findViewById(R.id.server_recent).setVisibility(recent ? View.VISIBLE : View.GONE);
      View open = row.findViewById(R.id.server_open);
      open.setContentDescription(title + (recent ? "，上次使用" : "") + "，" + url);
      open.setOnClickListener(v -> {
        servers.used(url);
        notice.setVisibility(View.GONE);
        openServer(url);
      });
      View edit = row.findViewById(R.id.server_edit);
      edit.setContentDescription("编辑" + title);
      edit.setOnClickListener(v -> showEditor(url));
      list.addView(row);
    }
  }

  private void openServer(String url) {
    if (isFinishing() || isDestroyed() || !servers.entries.containsKey(url)) return;
    startActivityForResult(new Intent(this, WorkspaceActivity.class).putExtra("url", url)
      .putExtra("original", getPreferences(MODE_PRIVATE).getString("originalProfile", null)), OPEN_SERVER);
  }

  @Override protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    if (request != OPEN_SERVER) return;
    if (result == WorkspaceActivity.RESTART_PROFILE && data != null) {
      // The worker must release its WebView directory before opening the next one.
      String url = data.getStringExtra("url");
      IBinder worker = data.getExtras().getBinder("process");
      try { worker.linkToDeath(() -> runOnUiThread(() -> openServer(url)), 0); }
      catch (RemoteException alreadyExited) { openServer(url); }
      return;
    }
    renderList();
    String failed = data == null ? null : data.getStringExtra("failed");
    if (failed != null && servers.entries.containsKey(failed)) {
      notice.setText("无法连接“" + servers.title(failed) + "”。请检查地址和网络后重试。");
      notice.setVisibility(View.VISIBLE);
    }
  }

  private void showEditor(String previous) {
    editing = previous;
    confirmingRemoval = false;
    Dialog dialog = new Dialog(this);
    editor = dialog;
    dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
    dialog.setContentView(R.layout.server_editor);
    ((TextView) dialog.findViewById(R.id.editor_title)).setText(previous == null ? "添加服务器" : "编辑服务器");
    address = dialog.findViewById(R.id.server_address);
    nickname = dialog.findViewById(R.id.server_nickname);
    if (previous != null) {
      address.setText(previous);
      nickname.setText(servers.entries.get(previous));
    }
    Button remove = dialog.findViewById(R.id.server_remove);
    remove.setVisibility(previous == null ? View.GONE : View.VISIBLE);
    remove.setOnClickListener(v -> {
      if (!confirmingRemoval) {
        confirmingRemoval = true;
        remove.setText("确认从列表移除");
        return;
      }
      servers.remove(previous);
      finishEdit(dialog);
    });
    dialog.findViewById(R.id.editor_close).setOnClickListener(v -> dialog.dismiss());
    dialog.findViewById(R.id.server_save).setOnClickListener(v -> saveEditor(dialog));
    nickname.setOnEditorActionListener((v, action, event) -> {
      if (action != EditorInfo.IME_ACTION_DONE) return false;
      saveEditor(dialog);
      return true;
    });
    dialog.setOnDismissListener(d -> editor = null);
    Window window = dialog.getWindow();
    window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
    window.setGravity(Gravity.BOTTOM);
    window.setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT);
    window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    dialog.show();
  }

  private void saveEditor(Dialog dialog) {
    String url;
    try { url = SavedServers.origin(address.getText().toString()); }
    catch (IllegalArgumentException invalid) { editorError(dialog, "请输入有效的 HTTPS 服务器地址。"); return; }
    try { servers.save(editing, url, nickname.getText().toString()); }
    catch (IllegalArgumentException duplicate) { editorError(dialog, duplicate.getMessage()); return; }
    finishEdit(dialog);
  }

  private void editorError(Dialog dialog, String message) {
    TextView error = dialog.findViewById(R.id.editor_error);
    error.setText(message);
    error.setVisibility(View.VISIBLE);
    address.requestFocus();
  }

  private void finishEdit(Dialog dialog) {
    dialog.dismiss();
    notice.setVisibility(View.GONE);
    renderList();
  }

  @Override protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    if (editor != null && editor.isShowing()) {
      state.putBoolean("editorOpen", true);
      state.putString("editing", editing);
      state.putString("address", address.getText().toString());
      state.putString("nickname", nickname.getText().toString());
    }
  }

  @Override protected void onDestroy() {
    if (editor != null) editor.dismiss();
    super.onDestroy();
  }
}
