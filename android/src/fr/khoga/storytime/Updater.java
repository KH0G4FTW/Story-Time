package fr.khoga.storytime;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;
import org.json.JSONObject;

/**
 * Mises à jour depuis les publications GitHub.
 * L'interface (web.zip) se remplace en silence. Le moteur (APK) demande l'accord d'Android.
 */
final class Updater {
    static final String RELEASES = "https://github.com/KH0G4FTW/Story-Time/releases/";
    static final int MAX = 60 << 20;

    private final Context ctx;
    private final SharedPreferences prefs;
    private final File root;

    Updater(Context c) {
        ctx = c.getApplicationContext();
        prefs = ctx.getSharedPreferences("maj", Context.MODE_PRIVATE);
        root = new File(ctx.getFilesDir(), "web");
        root.mkdirs();
    }

    int apkVersion() {
        try {
            return ctx.getPackageManager().getPackageInfo(ctx.getPackageName(), 0).versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    int bundledVersion() {
        try {
            InputStream in = ctx.getAssets().open("web/version.txt");
            try { return Integer.parseInt(new String(Net.readAll(in, 64), "UTF-8").trim()); } finally { in.close(); }
        } catch (Exception e) {
            return 0;
        }
    }

    /** Version de l'interface à afficher : la plus récente entre celle téléchargée et celle de l'APK. */
    int current() {
        int v = prefs.getInt("web", 0);
        int b = bundledVersion();
        return v > b && new File(root, v + "/index.html").isFile() ? v : b;
    }

    InputStream open(int version, String path) throws Exception {
        if (path.contains("..")) throw new SecurityException(path);
        if (version != bundledVersion()) {
            File dir = new File(root, String.valueOf(version));
            File f = new File(dir, path);
            if (!f.getCanonicalPath().startsWith(dir.getCanonicalPath() + File.separator)) throw new SecurityException(path);
            return new FileInputStream(f);
        }
        return ctx.getAssets().open("web/" + path);
    }

    /** Garde-fou : une interface qui échoue deux fois à démarrer est écartée. */
    void starting(int version) {
        if (version == bundledVersion()) return;
        int n = prefs.getInt("essais", 0) + 1;
        prefs.edit().putInt("essais", n).commit();
        if (n > 2) reject(version);
    }

    void ready() { prefs.edit().putInt("essais", 0).apply(); }

    void reject(int version) {
        if (version == bundledVersion()) return;
        prefs.edit().putInt("web", 0).putInt("refus", version).putInt("essais", 0).commit();
    }

    JSONObject manifest(int connectMs, int readMs) throws Exception {
        return new JSONObject(new String(Net.get(RELEASES + "latest/download/version.json", connectMs, readMs, 1 << 16), "UTF-8"));
    }

    private byte[] asset(JSONObject part) throws Exception {
        String url = part.getString("url");
        if (!url.startsWith(RELEASES)) throw new SecurityException("adresse inattendue");
        byte[] b = Net.get(url, 8000, 20000, MAX);
        if (!Net.sha256(b).equalsIgnoreCase(part.getString("sha256"))) throw new SecurityException("empreinte incorrecte");
        return b;
    }

    boolean webAvailable(JSONObject m) {
        JSONObject w = m.optJSONObject("web");
        if (w == null) return false;
        int v = w.optInt("version");
        return v > current() && v != prefs.getInt("refus", 0) && w.optInt("min_apk", 1) <= apkVersion();
    }

    void installWeb(JSONObject m) throws Exception {
        JSONObject w = m.getJSONObject("web");
        int v = w.getInt("version");
        File tmp = new File(root, "tmp"), dst = new File(root, String.valueOf(v));
        wipe(tmp);
        wipe(dst);
        tmp.mkdirs();
        String base = tmp.getCanonicalPath() + File.separator;
        ZipInputStream z = new ZipInputStream(new ByteArrayInputStream(asset(w)));
        try {
            ZipEntry e;
            byte[] buf = new byte[16384];
            while ((e = z.getNextEntry()) != null) {
                File f = new File(tmp, e.getName());
                if (!f.getCanonicalPath().startsWith(base)) throw new SecurityException(e.getName());
                if (e.isDirectory()) { f.mkdirs(); continue; }
                f.getParentFile().mkdirs();
                FileOutputStream o = new FileOutputStream(f);
                try {
                    int n;
                    while ((n = z.read(buf)) > 0) o.write(buf, 0, n);
                } finally { o.close(); }
            }
        } finally { z.close(); }
        if (!new File(tmp, "index.html").isFile() || !tmp.renameTo(dst)) throw new Exception("archive incomplète");
        int old = prefs.getInt("web", 0);
        prefs.edit().putInt("web", v).putInt("essais", 0).commit();
        File[] all = root.listFiles();
        if (all != null) for (File f : all)
            if (!f.getName().equals(String.valueOf(v)) && !f.getName().equals(String.valueOf(old))) wipe(f);
    }

    File apkFile() { return new File(ctx.getCacheDir(), "maj.apk"); }

    /** Télécharge le nouvel APK s'il y en a un. Renvoie sa version, ou 0. */
    int downloadApk(JSONObject m) throws Exception {
        JSONObject a = m.optJSONObject("apk");
        if (a == null || a.optInt("version") <= apkVersion()) return 0;
        Net.write(apkFile(), asset(a));
        return a.getInt("version");
    }

    static void wipe(File f) {
        File[] l = f.listFiles();
        if (l != null) for (File x : l) wipe(x);
        f.delete();
    }
}
