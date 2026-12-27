package fr.khoga.storytime;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.graphics.Color;
import android.graphics.drawable.BitmapDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.ref.WeakReference;
import java.util.HashMap;
import java.util.Map;
import org.json.JSONObject;

public class MainActivity extends Activity {
    static final String HOST = "app.storytime";
    static final int PICK = 1, SAVE = 2;
    static WeakReference<MainActivity> current;

    private final Handler ui = new Handler(Looper.getMainLooper());
    private FrameLayout frame;
    private WebView web;
    private View splash;
    private TextView splashText;
    private Bridge bridge;
    private Updater updater;
    private ValueCallback<Uri[]> picking;
    private byte[] saving;
    private boolean loaded, pageReady, checking;
    private int webVersion;
    private long lastCheck;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        updater = new Updater(this);
        bridge = new Bridge(this, updater);
        frame = new FrameLayout(this);
        frame.setBackgroundColor(getColor(R.color.fond));
        setContentView(frame);
        buildWeb();
        buildSplash();
        current = new WeakReference<MainActivity>(this);
        startWithUpdate();
    }

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics()));
    }

    private void buildSplash() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(getColor(R.color.fond));
        box.setClickable(true);
        ImageView logo = new ImageView(this);
        BitmapDrawable d = (BitmapDrawable) getDrawable(R.drawable.splash_logo);
        d.setFilterBitmap(false);
        logo.setImageDrawable(d);
        box.addView(logo, new LinearLayout.LayoutParams(dp(160), dp(160)));
        splashText = new TextView(this);
        splashText.setTextColor(Color.parseColor("#d9b9a0"));
        splashText.setTextSize(15);
        splashText.setGravity(Gravity.CENTER);
        splashText.setPadding(0, dp(24), 0, 0);
        splashText.setMinHeight(dp(60));
        box.addView(splashText);
        splash = box;
        frame.addView(splash, new FrameLayout.LayoutParams(-1, -1));
    }

    private void buildWeb() {
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.fond));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        web.addJavascriptInterface(bridge, "Android");
        web.setWebViewClient(new Client());
        web.setWebChromeClient(new Chrome());
        frame.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    }

    // ------------------------------------------------------------ mise à jour au lancement

    /** Cherche une version plus récente avant d'afficher l'app, sans jamais bloquer longtemps. */
    private void startWithUpdate() {
        final boolean[] busy = {false};
        checkUpdate(new Runnable() {
            @Override public void run() { busy[0] = true; splashText.setText("Mise à jour de Story Time"); }
        });
        ui.postDelayed(new Runnable() {
            @Override public void run() { if (!busy[0]) load(); }
        }, 3500);
        ui.postDelayed(new Runnable() {
            @Override public void run() { load(); }
        }, 20000);
    }

    void checkUpdate(final Runnable onWebFound) {
        if (checking) return;
        checking = true;
        lastCheck = System.currentTimeMillis();
        new Thread("maj") {
            @Override public void run() {
                String error = null;
                boolean webDone = false;
                int apk = 0;
                try {
                    JSONObject m = updater.manifest(4000, 6000);
                    if (updater.webAvailable(m)) {
                        if (onWebFound != null) ui.post(onWebFound);
                        updater.installWeb(m);
                        webDone = true;
                    }
                    ui.post(new Runnable() { @Override public void run() { load(); } });
                    apk = updater.downloadApk(m);
                } catch (Exception e) {
                    error = String.valueOf(e.getMessage());
                    ui.post(new Runnable() { @Override public void run() { load(); } });
                }
                final boolean w = webDone;
                final int a = apk;
                final String err = error;
                ui.post(new Runnable() {
                    @Override public void run() {
                        checking = false;
                        // Interface arrivée trop tard pour ce lancement : l'app propose de recharger.
                        bridge.pendingWeb = w && webVersion != updater.current();
                        bridge.pendingApk = a;
                        bridge.updateError = err;
                        bridge.event("update", "null");
                    }
                });
            }
        }.start();
    }

    void load() {
        if (loaded) return;
        loaded = true;
        pageReady = false;
        updater.starting(updater.current());
        webVersion = updater.current();
        web.loadUrl("https://" + HOST + "/index.html");
        final int v = webVersion;
        ui.postDelayed(new Runnable() {
            @Override public void run() {
                if (!pageReady && loaded && webVersion == v) {
                    if (v != updater.bundledVersion()) {
                        updater.reject(v);
                        reload();
                    } else {
                        hideSplash();
                    }
                }
            }
        }, 15000);
    }

    void reload() {
        loaded = false;
        bridge.pendingWeb = false;
        bridge.reset();
        load();
    }

    int webVersion() { return webVersion; }

    void pageReady() {
        pageReady = true;
        updater.ready();
        hideSplash();
    }

    private void hideSplash() {
        if (splash == null) return;
        final View s = splash;
        splash = null;
        s.animate().alpha(0f).setDuration(180).withEndAction(new Runnable() {
            @Override public void run() { frame.removeView(s); }
        });
    }

    @Override protected void onStart() {
        super.onStart();
        if (loaded && System.currentTimeMillis() - lastCheck > 30 * 60 * 1000L) checkUpdate(null);
        if (pageReady) bridge.event("resume", "null");
    }

    // ------------------------------------------------------------ installation du moteur

    void installApk() {
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                Object ok = android.content.pm.PackageManager.class.getMethod("canRequestPackageInstalls").invoke(getPackageManager());
                if (Boolean.FALSE.equals(ok)) {
                    startActivity(new Intent("android.settings.MANAGE_UNKNOWN_APP_SOURCES", Uri.parse("package:" + getPackageName())));
                    bridge.event("install", JSONObject.quote("Autorise Story Time à installer des applications, reviens ici, puis appuie encore sur Installer."));
                    return;
                }
            }
            PackageInstaller pi = getPackageManager().getPackageInstaller();
            PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
            p.setAppPackageName(getPackageName());
            if (Build.VERSION.SDK_INT >= 31) {
                try { // une app peut se mettre à jour elle-même sans fenêtre de confirmation
                    PackageInstaller.SessionParams.class.getMethod("setRequireUserAction", int.class).invoke(p, 2);
                } catch (Exception ignored) { }
            }
            int id = pi.createSession(p);
            PackageInstaller.Session s = pi.openSession(id);
            try {
                OutputStream o = s.openWrite("base", 0, updater.apkFile().length());
                InputStream in = new FileInputStream(updater.apkFile());
                try {
                    byte[] b = new byte[65536];
                    int n;
                    while ((n = in.read(b)) > 0) o.write(b, 0, n);
                    s.fsync(o);
                } finally { in.close(); o.close(); }
                Intent i = new Intent(this, InstallReceiver.class);
                int mutable = Build.VERSION.SDK_INT >= 31 ? 0x02000000 : 0;
                s.commit(PendingIntent.getBroadcast(this, id, i, PendingIntent.FLAG_UPDATE_CURRENT | mutable).getIntentSender());
            } finally { s.close(); }
        } catch (Exception e) {
            bridge.event("install", JSONObject.quote("Installation impossible : " + e.getMessage()));
        }
    }

    void installMessage(String m) { bridge.event("install", JSONObject.quote(m)); }

    // ------------------------------------------------------------ fichiers

    void save(String name, String mime, byte[] data) {
        saving = data;
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType(mime).putExtra(Intent.EXTRA_TITLE, name);
        try {
            startActivityForResult(i, SAVE);
        } catch (Exception e) {
            saving = null;
            bridge.event("saved", "false");
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent d) {
        super.onActivityResult(req, res, d);
        if (req == PICK && picking != null) {
            Uri u = res == RESULT_OK && d != null ? d.getData() : null;
            picking.onReceiveValue(u == null ? null : new Uri[]{u});
            picking = null;
        } else if (req == SAVE && saving != null) {
            byte[] b = saving;
            saving = null;
            if (res != RESULT_OK || d == null || d.getData() == null) return;
            boolean ok = false;
            try {
                OutputStream o = getContentResolver().openOutputStream(d.getData());
                try { o.write(b); ok = true; } finally { o.close(); }
            } catch (Exception ignored) { }
            bridge.event("saved", String.valueOf(ok));
        }
    }

    private class Chrome extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
            if (picking != null) picking.onReceiveValue(null);
            picking = cb;
            String[] t = p.getAcceptTypes();
            boolean one = t != null && t.length == 1 && t[0].contains("/");
            Intent i = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(one ? t[0] : "*/*");
            try {
                startActivityForResult(i, PICK);
            } catch (Exception e) {
                picking = null;
                return false;
            }
            return true;
        }
    }

    // ------------------------------------------------------------ pages

    private class Client extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
            Uri u = r.getUrl();
            if (!HOST.equals(u.getHost())) return null;
            String path = u.getPath() == null || u.getPath().length() < 2 ? "index.html" : u.getPath().substring(1);
            Map<String, String> h = new HashMap<String, String>();
            h.put("Cache-Control", "no-store");
            try {
                String mime = mime(path);
                String enc = mime.startsWith("text/") || mime.equals("application/json") ? "utf-8" : null;
                return new WebResourceResponse(mime, enc, 200, "OK", h, updater.open(webVersion, path));
            } catch (Exception e) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
            }
        }

        @SuppressWarnings("deprecation")
        @Override public boolean shouldOverrideUrlLoading(WebView v, String url) {
            Uri u = Uri.parse(url);
            if (HOST.equals(u.getHost())) return false;
            if ("https".equals(u.getScheme()) || "http".equals(u.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
            }
            return true;
        }

        // Le moteur d'affichage a été tué par le système : on repart proprement au lieu de planter.
        public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
            if (v == web) {
                frame.removeView(web);
                web.destroy();
                buildWeb();
                reload();
            }
            return true;
        }
    }

    static String mime(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "text/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".woff2")) return "font/woff2";
        return "text/plain";
    }

    // ------------------------------------------------------------ divers

    void js(final String code) {
        ui.post(new Runnable() {
            @Override public void run() { if (web != null) web.evaluateJavascript(code, null); }
        });
    }

    void onUi(Runnable r) { ui.post(r); }

    void keepAwake(boolean on) {
        if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        if (!pageReady) { super.onBackPressed(); return; }
        web.evaluateJavascript("window.__retour?window.__retour():false", new ValueCallback<String>() {
            @Override public void onReceiveValue(String v) { if (!"true".equals(v)) moveTaskToBack(true); }
        });
    }

    @Override protected void onDestroy() {
        bridge.close();
        if (web != null) {
            ((ViewGroup) web.getParent()).removeView(web);
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
