package ai.moss.cloudmobile;

import android.content.SharedPreferences;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

final class SavedServers {
  final LinkedHashMap<String, String> entries = new LinkedHashMap<>();
  private final SharedPreferences prefs;

  SavedServers(SharedPreferences preferences) {
    prefs = preferences;
    if (prefs.contains("servers")) {
      try {
        JSONArray saved = new JSONArray(prefs.getString("servers", "[]"));
        for (int i = 0; i < saved.length(); i++) {
          JSONObject item = saved.optJSONObject(i);
          if (item == null) continue;
          try { entries.put(origin(item.getString("url")), item.optString("name")); }
          catch (IllegalArgumentException | JSONException ignored) { }
        }
      } catch (JSONException ignored) { }
    } else if (prefs.contains("server")) {
      SharedPreferences.Editor migration = prefs.edit().remove("server");
      try {
        String old = origin(prefs.getString("server", ""));
        entries.put(old, "");
        migration.putString("originalProfile", old).putString("recent", old);
      } catch (IllegalArgumentException ignored) { }
      persist(migration);
    }
  }

  static String origin(String input) {
    String value = input.trim();
    URI uri = URI.create(value.contains("://") ? value : "https://" + value);
    String path = uri.getRawPath();
    if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null || uri.getRawUserInfo() != null
      || uri.getRawQuery() != null || uri.getRawFragment() != null || uri.getRawAuthority().endsWith(":")
      || !(path.isEmpty() || path.equals("/") || path.equals("/m") || path.equals("/m/"))
      || uri.getPort() == 0 || uri.getPort() > 65535) throw new IllegalArgumentException();
    String host = uri.getHost().toLowerCase(Locale.ROOT);
    if (host.indexOf(':') >= 0 && !host.startsWith("[")) host = "[" + host + "]";
    return "https://" + host + (uri.getPort() < 0 || uri.getPort() == 443 ? "" : ":" + uri.getPort());
  }

  String title(String url) {
    String name = entries.get(url);
    return name == null || name.isEmpty() ? URI.create(url).getRawAuthority() : name;
  }

  void save(String previous, String url, String name) {
    if (entries.containsKey(url) && !url.equals(previous)) throw new IllegalArgumentException("这个服务器地址已经保存。");
    SharedPreferences.Editor edit = prefs.edit();
    if (previous != null && !previous.equals(url)) {
      LinkedHashMap<String, String> ordered = new LinkedHashMap<>();
      for (String key : entries.keySet()) ordered.put(key.equals(previous) ? url : key, entries.get(key));
      entries.clear();
      entries.putAll(ordered);
      if (previous.equals(recent())) edit.remove("recent");
    }
    entries.put(url, name.trim());
    persist(edit);
  }

  void remove(String url) {
    entries.remove(url);
    SharedPreferences.Editor edit = prefs.edit();
    if (url.equals(recent())) edit.remove("recent");
    persist(edit);
  }

  String recent() { return prefs.getString("recent", ""); }
  void used(String url) { prefs.edit().putString("recent", url).apply(); }

  private void persist(SharedPreferences.Editor edit) {
    JSONArray saved = new JSONArray();
    for (String url : entries.keySet()) {
      try { saved.put(new JSONObject().put("url", url).put("name", entries.get(url))); }
      catch (JSONException impossible) { throw new IllegalStateException(impossible); }
    }
    edit.putString("servers", saved.toString()).apply();
  }
}
