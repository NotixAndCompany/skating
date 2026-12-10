package app.skating.coach;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Автообновление приложения: при запуске спрашивает у GitHub последнюю версию (Releases), и если она новее
 * установленной, предлагает скачать APK и поставить поверх. Подтверждение установки показывает сама система.
 * Обновление встаёт только если APK подписан тем же ключом (apps/android/keys).
 */
class Updater {
    static final String API = "https://api.github.com/repos/NotixAndCompany/skating/releases/latest";
    static boolean busy;

    static void check(final Activity act) {
        new Thread(new Runnable() {
            public void run() {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(API).openConnection();
                    c.setConnectTimeout(8000);
                    c.setReadTimeout(8000);
                    c.setRequestProperty("Accept", "application/vnd.github+json");
                    if (c.getResponseCode() != 200) return;
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    try (InputStream in = c.getInputStream()) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                    }
                    JSONObject rel = new JSONObject(new String(out.toByteArray(), "UTF-8"));
                    final String tag = rel.optString("tag_name", "");
                    String apk = null;
                    JSONArray assets = rel.optJSONArray("assets");
                    for (int i = 0; assets != null && i < assets.length(); i++) {
                        JSONObject a = assets.getJSONObject(i);
                        if (a.optString("name", "").endsWith(".apk")) apk = a.optString("browser_download_url", null);
                    }
                    String cur = act.getPackageManager().getPackageInfo(act.getPackageName(), 0).versionName;
                    if (apk == null || !newer(tag, cur)) return;
                    final String url = apk;
                    final String shown = tag.startsWith("v") ? tag.substring(1) : tag;
                    act.runOnUiThread(new Runnable() {
                        public void run() { ask(act, shown, url); }
                    });
                } catch (Exception ignored) {
                    // нет сети или GitHub недоступен: не мешаем работе, проверим в следующий раз
                }
            }
        }).start();
    }

    /** Версии вида 1.3 или v1.3.1: сравнение по числам. */
    static boolean newer(String remote, String local) {
        int[] a = nums(remote), b = nums(local);
        for (int i = 0; i < 3; i++) {
            if (a[i] != b[i]) return a[i] > b[i];
        }
        return false;
    }

    static int[] nums(String v) {
        int[] r = new int[3];
        String[] p = v.replaceAll("[^0-9.]", "").split("\\.");
        for (int i = 0; i < 3 && i < p.length; i++) {
            try { r[i] = Integer.parseInt(p[i]); } catch (Exception ignored) { }
        }
        return r;
    }

    static void ask(final Activity act, String version, final String url) {
        if (act.isFinishing()) return;
        new AlertDialog.Builder(act)
            .setTitle("Доступна версия " + version)
            .setMessage("Скачать и установить? Данные сохранятся. Система попросит подтвердить установку.")
            .setPositiveButton("Обновить", new DialogInterface.OnClickListener() {
                public void onClick(DialogInterface d, int w) { install(act, url); }
            })
            .setNegativeButton("Позже", null)
            .show();
    }

    static void install(final Activity act, final String url) {
        if (busy) return;
        busy = true;
        Toast.makeText(act, "Скачиваю обновление…", Toast.LENGTH_LONG).show();
        new Thread(new Runnable() {
            public void run() {
                try {
                    HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(30000);
                    c.setInstanceFollowRedirects(true);
                    long len = c.getContentLengthLong();
                    PackageInstaller pi = act.getPackageManager().getPackageInstaller();
                    PackageInstaller.SessionParams sp = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                    if (len > 0) sp.setSize(len);
                    int id = pi.createSession(sp);
                    PackageInstaller.Session s = pi.openSession(id);
                    try (InputStream in = c.getInputStream(); OutputStream out = s.openWrite("update.apk", 0, len > 0 ? len : -1)) {
                        byte[] buf = new byte[65536];
                        int n;
                        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                        s.fsync(out);
                    }
                    Intent done = new Intent(act, UpdateReceiver.class);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
                    PendingIntent pend = PendingIntent.getBroadcast(act, id, done, flags);
                    s.commit(pend.getIntentSender());
                    s.close();
                } catch (final Exception e) {
                    act.runOnUiThread(new Runnable() {
                        public void run() { Toast.makeText(act, "Не удалось скачать обновление", Toast.LENGTH_LONG).show(); }
                    });
                } finally {
                    busy = false;
                }
            }
        }).start();
    }
}
