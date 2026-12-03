package ai.moss.cloudmobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.http.SslError;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.webkit.SslErrorHandler;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.net.URI;

public final class MainActivity extends Activity {
  private static final int PICK_FILES = 1;
  private static final String SETTINGS_PATH = "/m/android-settings";
  private WebView webView;
  private ValueCallback<Uri[]> fileSelection;
  private URI server;
  private View serverSettings;
  private EditText serverAddress;
  private TextView serverError;
  private boolean hasConnected;
  private boolean clearServerHistory;

  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    webView = new WebView(this);
    FrameLayout content = new FrameLayout(this);
    setContentView(content);
    content.addView(webView);
    serverSettings = getLayoutInflater().inflate(R.layout.server_settings, content, false);
    content.addView(serverSettings);
    serverAddress = serverSettings.findViewById(R.id.server_address);
    serverError = serverSettings.findViewById(R.id.server_error);
    serverSettings.findViewById(R.id.server_connect).setOnClickListener(view -> connectToServer());
    serverSettings.findViewById(R.id.server_back).setOnClickListener(view -> showServerPage());
    serverAddress.setOnEditorActionListener((view, action, event) -> {
      if (action != EditorInfo.IME_ACTION_GO) return false;
      connectToServer();
      return true;
    });
    webView.getSettings().setJavaScriptEnabled(true);
    webView.getSettings().setDomStorageEnabled(true);
    webView.getSettings().setUserAgentString(webView.getSettings().getUserAgentString() + " MossAndroid/1");
    CookieManager.getInstance().setAcceptCookie(true);
    webView.getSettings().setAllowFileAccess(false);
    webView.getSettings().setMediaPlaybackRequiresUserGesture(true);
    webView.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (request.isForMainFrame() && request.hasGesture() && isServer(url) && SETTINGS_PATH.equals(url.getPath())) {
          setServerError("");
          showServerSettings();
          return true;
        }
        if (isServer(url)) return false;
        if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())) openInBrowser(url);
        return true;
      }

      @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
        if (isServer(Uri.parse(error.getUrl()))) handler.proceed();
        else handler.cancel();
      }

      @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request.isForMainFrame() && isServer(request.getUrl())) {
          hasConnected = false;
          setServerError("无法连接到这个地址。请检查地址和网络后重试。");
          showServerSettings();
        }
      }

      @Override public void onPageCommitVisible(WebView view, String url) {
        if (isServer(Uri.parse(url)) && serverSettings.getVisibility() == View.GONE) hasConnected = true;
      }

      @Override public void onPageFinished(WebView view, String url) {
        Uri page = Uri.parse(url);
        if (isServer(page) && "/m".equals(page.getPath())) CookieManager.getInstance().flush();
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
      showServerSettings();
    } else {
      server = URI.create(saved);
      showServerPage();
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

  private void showServerSettings() {
    if (server != null) serverAddress.setText(server.toString());
    serverSettings.findViewById(R.id.server_back).setVisibility(hasConnected ? View.VISIBLE : View.GONE);
    serverSettings.setVisibility(View.VISIBLE);
    webView.setVisibility(View.GONE);
  }

  private void showServerPage() {
    getSystemService(InputMethodManager.class).hideSoftInputFromWindow(serverAddress.getWindowToken(), 0);
    serverSettings.setVisibility(View.GONE);
    webView.setVisibility(View.VISIBLE);
  }

  private void setServerError(String message) {
    serverError.setText(message);
    serverError.setVisibility(message.isEmpty() ? View.GONE : View.VISIBLE);
  }

  private void connectToServer() {
    try {
      String value = serverAddress.getText().toString().trim();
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
      setServerError("请输入有效的 HTTPS 服务器地址。");
      return;
    }
    if (clearServerHistory) webView.clearSslPreferences();
    getPreferences(MODE_PRIVATE).edit().putString("server", server.toString()).apply();
    setServerError("");
    showServerPage();
    webView.stopLoading();
    webView.loadUrl(server + "/m");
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

  @Override protected void onStop() {
    CookieManager.getInstance().flush();
    super.onStop();
  }

  @Override public void onBackPressed() {
    if (serverSettings.getVisibility() == View.VISIBLE) {
      if (hasConnected) showServerPage();
      else super.onBackPressed();
      return;
    }
    String url = webView.getUrl();
    if ((url != null && "/m".equals(Uri.parse(url).getPath())) || !webView.canGoBack()) {
      setServerError("");
      showServerSettings();
    } else webView.goBack();
  }

  @Override protected void onDestroy() {
    completeFileSelection(null);
    webView.destroy();
    super.onDestroy();
  }
}
