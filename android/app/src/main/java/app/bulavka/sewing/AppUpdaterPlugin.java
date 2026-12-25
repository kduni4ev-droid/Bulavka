package app.bulavka.sewing;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private static final String DEFAULT_APK_NAME = "Bulavka-update.apk";

    @PluginMethod
    public void getVersion(PluginCall call) {
        try {
            Context ctx = getContext();
            PackageInfo pInfo = ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0);
            JSObject ret = new JSObject();
            ret.put("versionName", pInfo.versionName != null ? pInfo.versionName : "0.1.0");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                ret.put("versionCode", pInfo.getLongVersionCode());
            } else {
                ret.put("versionCode", pInfo.versionCode);
            }
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Не удалось получить версию приложения", e);
        }
    }

    @PluginMethod
    public void downloadAndInstall(PluginCall call) {
        String urlStr = call.getString("url");
        if (urlStr == null || urlStr.trim().isEmpty()) {
            call.reject("Не указан URL для скачивания APK");
            return;
        }
        String fileName = call.getString("fileName", DEFAULT_APK_NAME);

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL currentUrl = new URL(urlStr);
                int redirects = 0;
                while (redirects < 6) {
                    conn = (HttpURLConnection) currentUrl.openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "Bulavka-Android-Updater");
                    int code = conn.getResponseCode();
                    if (code == HttpURLConnection.HTTP_MOVED_TEMP
                            || code == HttpURLConnection.HTTP_MOVED_PERM
                            || code == HttpURLConnection.HTTP_SEE_OTHER
                            || code == 307
                            || code == 308) {
                        String location = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (location == null) {
                            throw new Exception("Пустой редирект при скачивании APK");
                        }
                        currentUrl = new URL(currentUrl, location);
                        redirects++;
                    } else {
                        break;
                    }
                }

                if (conn == null || conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                    int status = conn != null ? conn.getResponseCode() : -1;
                    call.reject("Ошибка загрузки APK (HTTP " + status + ")");
                    return;
                }

                long totalBytes = conn.getContentLengthLong();
                File outFile = new File(getContext().getCacheDir(), fileName);
                if (outFile.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    outFile.delete();
                }

                try (InputStream in = new BufferedInputStream(conn.getInputStream());
                     FileOutputStream out = new FileOutputStream(outFile)) {
                    byte[] buffer = new byte[16384];
                    long downloaded = 0;
                    int read;
                    int lastPercent = -1;

                    while ((read = in.read(buffer)) != -1) {
                        out.write(buffer, 0, read);
                        downloaded += read;
                        int percent = totalBytes > 0 ? (int) ((downloaded * 100L) / totalBytes) : -1;
                        if (percent != lastPercent) {
                            lastPercent = percent;
                            JSObject progressEvent = new JSObject();
                            progressEvent.put("progress", percent);
                            progressEvent.put("downloadedBytes", downloaded);
                            progressEvent.put("totalBytes", totalBytes);
                            notifyListeners("downloadProgress", progressEvent);
                        }
                    }
                    out.flush();
                }

                JSObject doneEvent = new JSObject();
                doneEvent.put("progress", 100);
                notifyListeners("downloadProgress", doneEvent);

                launchInstallerOrPermission(outFile, call);
            } catch (Exception e) {
                call.reject("Ошибка скачивания обновления: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }

    @PluginMethod
    public void installCachedApk(PluginCall call) {
        String fileName = call.getString("fileName", DEFAULT_APK_NAME);
        File apkFile = new File(getContext().getCacheDir(), fileName);
        if (!apkFile.exists()) {
            call.reject("Скачанный APK-файл не найден");
            return;
        }
        launchInstallerOrPermission(apkFile, call);
    }

    private void launchInstallerOrPermission(File apkFile, PluginCall call) {
        Context ctx = getContext();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !ctx.getPackageManager().canRequestPackageInstalls()) {
            Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES);
            permIntent.setData(Uri.parse("package:" + ctx.getPackageName()));
            permIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(permIntent);

            JSObject ret = new JSObject();
            ret.put("status", "permission_required");
            call.resolve(ret);
            return;
        }

        Uri apkUri = FileProvider.getUriForFile(
                ctx,
                ctx.getPackageName() + ".fileprovider",
                apkFile
        );
        Intent installIntent = new Intent(Intent.ACTION_VIEW);
        installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
        installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(installIntent);

        JSObject ret = new JSObject();
        ret.put("status", "installing");
        call.resolve(ret);
    }
}
