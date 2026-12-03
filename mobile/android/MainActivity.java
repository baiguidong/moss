package ai.moss.cloudmobile;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.http.SslError;
import android.net.Uri;
import android.os.Bundle;
import android.provider.Settings;
import android.text.InputType;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.Toast;
import java.net.URI;

public final class MainActivity extends Activity {
  private static final int PICK_FILES = 1;
  private WebView webView;
  private ValueCallback<Uri[]> fileSelection;
  private URI server;
  private AlertDialog serverDialog;
  private boolean clearServerHistory;

  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    webView = new WebView(this);
    setContentView(webView);
    webView.getSettings().setJavaScriptEnabled(true);
    webView.getSettings().setDomStorageEnabled(true);
    webView.getSettings().setAllowFileAccess(false);
    webView.getSettings().setMediaPlaybackRequiresUserGesture(true);
    webView.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (isServer(url)) return false;
        if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())) openInBrowser(url);
        return true;
      }

      @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
        handler.cancel();
        if (isServer(Uri.parse(error.getUrl()))) showServerSettings("证书校验失败。请向管理员核对证书，并在 Android 安全设置里安装可信 CA 后重试。");
      }

      @Override public void onPageFinished(WebView view, String url) {
        if (clearServerHistory && isServer(Uri.parse(url))) {
          view.clearHistory();
          clearServerHistory = false;
        }
      }
    });
    webView.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        if (fileSelection != null) fileSelection.onReceiveValue(null);
        fileSelection = callback;
        try {
          startActivityForResult(params.createIntent(), PICK_FILES);
        } catch (ActivityNotFoundException error) {
          completeFileSelection(null);
        }
        return true;
      }
    });
    String saved = getPreferences(MODE_PRIVATE).getString("server", null);
    if (saved == null) {
      showServerSettings("输入云电脑服务器的 HTTPS 地址。回到首页时，按返回键可切换服务器。");
    } else {
      server = URI.create(saved);
      if (state == null || webView.restoreState(state) == null) webView.loadUrl(server + "/m");
    }
  }

  private boolean isServer(Uri url) {
    return server != null && "https".equals(url.getScheme()) && server.getHost().equalsIgnoreCase(url.getHost())
      && effectivePort(server.getPort()) == effectivePort(url.getPort());
  }

  private int effectivePort(int port) {
    return port < 0 ? 443 : port;
  }

  private void showServerSettings(String message) {
    if (serverDialog != null && serverDialog.isShowing()) return;
    EditText address = new EditText(this);
    address.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
    address.setSingleLine();
    address.setSelectAllOnFocus(true);
    address.setHint("https://");
    if (server != null) address.setText(server.toString());
    serverDialog = new AlertDialog.Builder(this).setTitle("云电脑服务器").setMessage(message).setView(address)
      .setPositiveButton("连接", null)
      .setNeutralButton("证书设置", null)
      .setNegativeButton(server == null ? "退出" : "取消", (dialog, action) -> { if (server == null) finish(); })
      .setOnCancelListener(dialog -> { if (server == null) finish(); })
      .create();
    serverDialog.show();
    serverDialog.getButton(AlertDialog.BUTTON_NEUTRAL).setOnClickListener(view -> {
      startActivity(new Intent(Settings.ACTION_SECURITY_SETTINGS));
    });
    serverDialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
      try {
        String value = address.getText().toString().trim();
        URI entered = URI.create(value.contains("://") ? value : "https://" + value);
        String path = entered.getRawPath();
        if (!"https".equalsIgnoreCase(entered.getScheme()) || entered.getHost() == null || entered.getUserInfo() != null
          || entered.getRawQuery() != null || entered.getRawFragment() != null
          || !(path.isEmpty() || path.equals("/") || path.equals("/m") || path.equals("/m/"))
          || entered.getPort() == 0 || entered.getPort() > 65535) throw new IllegalArgumentException();
        URI next = URI.create("https://" + entered.getRawAuthority());
        clearServerHistory = server != null && !server.equals(next);
        server = next;
      } catch (IllegalArgumentException error) {
        address.setError("请输入有效的 HTTPS 服务器地址");
        return;
      }
      getPreferences(MODE_PRIVATE).edit().putString("server", server.toString()).apply();
      serverDialog.dismiss();
      webView.stopLoading();
      webView.loadUrl(server + "/m");
    });
  }

  private void openInBrowser(Uri url) {
    try {
      startActivity(new Intent(Intent.ACTION_VIEW, url));
    } catch (ActivityNotFoundException error) {
      Toast.makeText(this, "找不到可打开链接的浏览器", Toast.LENGTH_SHORT).show();
    }
  }

  @Override protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    if (request == PICK_FILES) completeFileSelection(WebChromeClient.FileChooserParams.parseResult(result, data));
  }

  private void completeFileSelection(Uri[] files) {
    if (fileSelection == null) return;
    fileSelection.onReceiveValue(files);
    fileSelection = null;
  }

  @Override protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    webView.saveState(state);
  }

  @Override public void onBackPressed() {
    String url = webView.getUrl();
    if ((url != null && "/m".equals(Uri.parse(url).getPath())) || !webView.canGoBack()) {
      showServerSettings("输入要连接的 Moss 云电脑地址。");
    } else webView.goBack();
  }

  @Override protected void onDestroy() {
    completeFileSelection(null);
    webView.destroy();
    super.onDestroy();
  }
}
