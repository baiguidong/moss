package ai.moss.cloudmobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Binder;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.webkit.CookieManager;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

public final class WorkspaceActivity extends Activity {
  static final int RESTART_PROFILE = RESULT_FIRST_USER;
  private static final int PICK_FILES = 1;
  private static final int SAVE_FILE = 2;
  private WorkspaceBridge bridge;
  private WorkspaceBridge choosingDownload;
  private static String processProfile;
  private WebView web;
  private URI server;
  private ValueCallback<Uri[]> fileSelection;
  private boolean restart;

  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    server = URI.create(getIntent().getStringExtra("url"));
    String original = getIntent().getStringExtra("original");
    if (Build.VERSION.SDK_INT >= 28) {
      // WebView's data directory is fixed for the lifetime of this private process.
      // Keep the default directory for the migrated server and its existing login.
      String profile = server.toString().equals(original) ? "" :
        UUID.nameUUIDFromBytes(server.toString().getBytes(StandardCharsets.UTF_8)).toString();
      if (processProfile != null && !processProfile.equals(profile)) {
        Bundle result = new Bundle();
        result.putBinder("process", new Binder());
        restart = true;
        setResult(RESTART_PROFILE, new Intent().putExtras(result).putExtra("url", server.toString()));
        finish();
        overridePendingTransition(0, 0);
        return;
      }
      if (processProfile == null && !profile.isEmpty()) WebView.setDataDirectorySuffix(profile);
      processProfile = profile;
    }
    web = new WebView(this);
    setContentView(web);
    web.getSettings().setJavaScriptEnabled(true);
    web.getSettings().setDomStorageEnabled(true);
    web.getSettings().setUserAgentString(web.getSettings().getUserAgentString() + " MossAndroid/1");
    CookieManager.getInstance().setAcceptCookie(true);
    web.getSettings().setAllowFileAccess(false);
    web.getSettings().setMediaPlaybackRequiresUserGesture(true);
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        if (request.isForMainFrame() && request.hasGesture() && isServer(url) && "/m/android-settings".equals(url.getPath())) {
          finish();
          return true;
        }
        if (isServer(url)) return false;
        if (request.isForMainFrame() && request.hasGesture() && "https".equals(url.getScheme())) {
          try { startActivity(new Intent(Intent.ACTION_VIEW, url)); }
          catch (ActivityNotFoundException e) { Toast.makeText(WorkspaceActivity.this, "找不到可打开链接的浏览器", Toast.LENGTH_SHORT).show(); }
        }
        return true;
      }
      @Override public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
        if (isServer(Uri.parse(error.getUrl()))) handler.proceed();
        else handler.cancel();
      }
      @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
        if (request.isForMainFrame() && isServer(request.getUrl()) && !isFinishing()) {
          setResult(RESULT_OK, new Intent().putExtra("failed", server.toString()));
          finish();
        }
      }
      @Override public void onPageStarted(WebView view, String url, Bitmap favicon) {
        closeBridge();
      }
      @Override public void onPageCommitVisible(WebView view, String url) {
        connectWorkspace(view, url);
      }
      @Override public void onPageFinished(WebView view, String url) {
        connectWorkspace(view, url);
        if (isServer(Uri.parse(url))) CookieManager.getInstance().flush();
      }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
        completeFileSelection(null);
        fileSelection = callback;
        String[] types = params.getAcceptTypes();
        if (params.getMode() == FileChooserParams.MODE_OPEN && !params.isCaptureEnabled() &&
            types.length == 1 && "image/*".equals(types[0])) {
          Intent photos = Build.VERSION.SDK_INT >= 33
            ? new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*")
            : new Intent(Intent.ACTION_PICK).setDataAndType(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, "image/*");
          try { startActivityForResult(photos, PICK_FILES); return true; }
          catch (ActivityNotFoundException ignored) { /* Use the general document chooser below. */ }
        }
        try { startActivityForResult(params.createIntent(), PICK_FILES); }
        catch (ActivityNotFoundException e) { completeFileSelection(null); }
        return true;
      }
    });
    if (state != null && web.restoreState(state) != null) return;
    if (Build.VERSION.SDK_INT < 28) {
      // Oreo's cookie jar scopes logins by host, ignoring port. Clear it before
      // entering a different port on a previously used host.
      SharedPreferences ports = getSharedPreferences("webPorts", MODE_PRIVATE);
      String host = server.getHost();
      String previous = ports.getString(host, original != null && host.equals(URI.create(original).getHost()) ? original : null);
      if (previous != null && !previous.equals(server.toString())) {
        web.clearSslPreferences();
        CookieManager.getInstance().removeAllCookies(removed -> {
          CookieManager.getInstance().flush();
          if (!isFinishing() && !isDestroyed()) {
            ports.edit().putString(host, server.toString()).apply();
            web.loadUrl(server + "/m");
          }
        });
        return;
      }
      ports.edit().putString(host, server.toString()).apply();
    }
    web.loadUrl(server + "/m");
  }

  private void connectWorkspace(WebView view, String url) {
    Uri page = Uri.parse(url);
    if (bridge == null && url.equals(view.getUrl()) && isServer(page) &&
        ("/m".equals(page.getPath()) || "/m/".equals(page.getPath()))) {
      bridge = new WorkspaceBridge(this, view, Uri.parse(server.toString()));
    }
  }

  private void closeBridge() {
    if (bridge != null) bridge.close();
    bridge = null;
  }

  void chooseDownload(WorkspaceBridge source, String name, String mime) {
    if (choosingDownload != null) { source.download.selected(null); return; }
    choosingDownload = source;
    Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
      .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
    try { startActivityForResult(create, SAVE_FILE); }
    catch (ActivityNotFoundException e) {
      choosingDownload = null;
      source.downloadReply(false, false);
    }
  }

  private boolean isServer(Uri url) {
    int port = url.getPort() < 0 ? 443 : url.getPort();
    return "https".equals(url.getScheme()) && server.getHost().equalsIgnoreCase(url.getHost())
      && (server.getPort() < 0 ? 443 : server.getPort()) == port;
  }

  @Override protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    if (request == SAVE_FILE) {
      if (bridge != null && bridge == choosingDownload) {
        bridge.download.selected(result == RESULT_OK && data != null ? data.getData() : null);
      }
      choosingDownload = null;
    }
    if (request == PICK_FILES) completeFileSelection(WebChromeClient.FileChooserParams.parseResult(result, data));
  }

  private void completeFileSelection(Uri[] files) {
    if (fileSelection != null) fileSelection.onReceiveValue(files);
    fileSelection = null;
  }

  @Override public void onBackPressed() {
    String url = web == null ? null : web.getUrl();
    if (web == null || !web.canGoBack() || (url != null && "/m".equals(Uri.parse(url).getPath()))) finish();
    else web.goBack();
  }
  @Override protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    if (web != null) web.saveState(state);
  }
  @Override protected void onStop() {
    if (web != null) CookieManager.getInstance().flush();
    super.onStop();
  }
  @Override protected void onDestroy() {
    completeFileSelection(null);
    closeBridge();
    if (web != null) {
      ((android.view.ViewGroup) web.getParent()).removeView(web);
      web.destroy();
    }
    super.onDestroy();
    if (restart) android.os.Process.killProcess(android.os.Process.myPid());
  }
}
