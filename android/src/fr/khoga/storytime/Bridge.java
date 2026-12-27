package fr.khoga.storytime;

import android.content.Context;
import android.os.Build;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.util.Collection;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONArray;
import org.json.JSONObject;

/** Ce que l'interface peut demander au téléphone (window.Android). */
final class Bridge {
    private final MainActivity act;
    private final Updater updater;
    private final ConcurrentHashMap<String, HttpURLConnection> live = new ConcurrentHashMap<String, HttpURLConnection>();
    private final Set<String> aborted = java.util.Collections.synchronizedSet(new HashSet<String>());
    private TextToSpeech tts;
    private boolean ttsReady;
    volatile boolean pendingWeb;
    volatile int pendingApk;
    volatile String updateError;

    Bridge(MainActivity a, Updater u) { act = a; updater = u; }

    /** Envoie un évènement à l'interface ; data est du JSON déjà écrit. */
    void event(String name, String data) {
        act.js("window.__natif&&window.__natif(" + JSONObject.quote(name) + "," + data + ")");
    }

    private void http(String id, String type, Object value, String pin) {
        try {
            JSONObject o = new JSONObject().put("id", id).put("type", type).put("value", value);
            if (pin != null) o.put("pin", pin);
            event("http", o.toString());
        } catch (Exception ignored) { }
    }

    @JavascriptInterface public String info() {
        try {
            return new JSONObject().put("apk", updater.apkVersion()).put("web", act.webVersion())
                    .put("model", Build.MANUFACTURER + " " + Build.MODEL).put("sdk", Build.VERSION.SDK_INT)
                    .put("pendingWeb", pendingWeb).put("pendingApk", pendingApk)
                    .put("updateError", updateError == null ? JSONObject.NULL : updateError).toString();
        } catch (Exception e) { return "{}"; }
    }

    @JavascriptInterface public void ready() {
        act.onUi(new Runnable() { @Override public void run() { act.pageReady(); } });
    }

    @JavascriptInterface public void request(final String id, final String method, final String url, final String headers,
                                             final String body, final String pin, final int timeout) {
        new Thread("http-" + id) {
            @Override public void run() {
                String[] seen = {null};
                HttpURLConnection c = null;
                try {
                    if (!url.startsWith("http://") && !url.startsWith("https://")) throw new Exception("adresse invalide");
                    c = Net.open(url, pin, seen);
                    live.put(id, c);
                    c.setRequestMethod(method);
                    c.setConnectTimeout(Math.min(timeout, 6000));
                    c.setReadTimeout(timeout);
                    c.setRequestProperty("Accept-Encoding", "identity");
                    JSONObject h = new JSONObject(headers);
                    for (Iterator<String> k = h.keys(); k.hasNext(); ) {
                        String n = k.next();
                        c.setRequestProperty(n, h.getString(n));
                    }
                    if (body != null && !"GET".equals(method)) {
                        byte[] b = body.getBytes("UTF-8");
                        c.setDoOutput(true);
                        c.setFixedLengthStreamingMode(b.length); // interdit tout renvoi automatique
                        OutputStream o = c.getOutputStream();
                        try { o.write(b); } finally { o.close(); }
                    }
                    int code = c.getResponseCode();
                    http(id, "open", code, seen[0]);
                    InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                    if (in != null) {
                        InputStreamReader r = new InputStreamReader(in, "UTF-8");
                        char[] buf = new char[32768];
                        int n;
                        while ((n = r.read(buf)) > 0) http(id, "data", new String(buf, 0, n), null);
                        r.close();
                    }
                    http(id, "end", JSONObject.NULL, null);
                } catch (Exception e) {
                    http(id, aborted.contains(id) ? "abort" : "error", e.getClass().getSimpleName() + ": " + e.getMessage(), seen[0]);
                } finally {
                    live.remove(id);
                    aborted.remove(id);
                    if (c != null) c.disconnect();
                }
            }
        }.start();
    }

    @JavascriptInterface public void abort(final String id) {
        final HttpURLConnection c = live.get(id);
        if (c == null) return;
        aborted.add(id);
        new Thread() { @Override public void run() { try { c.disconnect(); } catch (Exception ignored) { } } }.start();
    }

    /** Réveil du PC (Wake-on-LAN) : le « paquet magique » est envoyé à tout le réseau local. */
    @JavascriptInterface public void wake(final String macs, final String host) {
        new Thread() {
            @Override public void run() {
                try {
                    JSONArray l = new JSONArray(macs);
                    DatagramSocket s = new DatagramSocket();
                    s.setBroadcast(true);
                    try {
                        for (int i = 0; i < l.length(); i++) {
                            String[] p = l.getString(i).split("[:-]");
                            if (p.length != 6) continue;
                            byte[] b = new byte[102];
                            for (int k = 0; k < 6; k++) b[k] = (byte) 0xff;
                            for (int k = 6; k < 102; k++) b[k] = (byte) Integer.parseInt(p[(k - 6) % 6], 16);
                            String[] to = host.matches("\\d+\\.\\d+\\.\\d+\\.\\d+")
                                    ? new String[]{"255.255.255.255", host.substring(0, host.lastIndexOf('.')) + ".255"}
                                    : new String[]{"255.255.255.255"};
                            for (int t = 0; t < 3; t++) for (String a : to) {
                                try { s.send(new DatagramPacket(b, 102, InetAddress.getByName(a), 9)); } catch (Exception ignored) { }
                            }
                        }
                    } finally { s.close(); }
                } catch (Exception ignored) { }
            }
        }.start();
    }

    @JavascriptInterface public void save(final String name, final String mime, String base64) {
        final byte[] b = Base64.decode(base64, Base64.DEFAULT);
        act.onUi(new Runnable() { @Override public void run() { act.save(name, mime, b); } });
    }

    @SuppressWarnings("deprecation")
    @JavascriptInterface public void haptic(int ms) {
        Vibrator v = (Vibrator) act.getSystemService(Context.VIBRATOR_SERVICE);
        if (v != null) v.vibrate(Math.min(ms, 60));
    }

    @JavascriptInterface public void keepAwake(final boolean on) {
        act.onUi(new Runnable() { @Override public void run() { act.keepAwake(on); } });
    }

    @JavascriptInterface public void checkUpdate() {
        act.onUi(new Runnable() { @Override public void run() { act.checkUpdate(null); } });
    }

    @JavascriptInterface public void reload() {
        act.onUi(new Runnable() { @Override public void run() { act.reload(); } });
    }

    @JavascriptInterface public void installUpdate() {
        act.onUi(new Runnable() { @Override public void run() { act.installApk(); } });
    }

    // ------------------------------------------------------------ lecture à voix haute

    private void withTts(final Runnable r) {
        act.onUi(new Runnable() {
            @Override public void run() {
                if (tts != null) {
                    if (ttsReady) r.run();
                    return;
                }
                tts = new TextToSpeech(act.getApplicationContext(), new TextToSpeech.OnInitListener() {
                    @Override public void onInit(final int st) {
                        act.onUi(new Runnable() {
                            @Override public void run() {
                                if (st != TextToSpeech.SUCCESS || tts == null) {
                                    tts = null;
                                    event("speech", "\"error\"");
                                    return;
                                }
                                tts.setLanguage(Locale.FRANCE);
                                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                                    @Override public void onStart(String id) { }
                                    @Override public void onDone(String id) { if ("fin".equals(id)) event("speech", "\"done\""); }
                                    @Override public void onError(String id) { event("speech", "\"error\""); }
                                });
                                ttsReady = true;
                                r.run();
                            }
                        });
                    }
                });
            }
        });
    }

    @JavascriptInterface public void voices() {
        withTts(new Runnable() {
            @Override public void run() {
                JSONArray a = new JSONArray();
                try {
                    Collection<Voice> l = tts.getVoices();
                    if (l != null) for (Voice v : l)
                        if ("fr".equals(v.getLocale().getLanguage()) && !v.getFeatures().contains("notInstalled")) a.put(v.getName());
                } catch (Exception ignored) { }
                event("voices", a.toString());
            }
        });
    }

    @JavascriptInterface public void speak(final String text, final String voice, final float rate, final float pitch) {
        withTts(new Runnable() {
            @Override public void run() {
                tts.stop();
                try {
                    for (Voice v : tts.getVoices()) if (v.getName().equals(voice)) tts.setVoice(v);
                } catch (Exception ignored) { }
                tts.setSpeechRate(rate);
                tts.setPitch(pitch);
                String[] parts = text.split("\n+");
                for (int i = 0; i < parts.length; i++)
                    tts.speak(parts[i], i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, i == parts.length - 1 ? "fin" : "p" + i);
            }
        });
    }

    @JavascriptInterface public void hush() {
        act.onUi(new Runnable() { @Override public void run() { if (tts != null) tts.stop(); } });
    }

    void reset() {
        for (String id : live.keySet()) abort(id);
        if (tts != null) tts.stop();
    }

    void close() {
        reset();
        if (tts != null) tts.shutdown();
        tts = null;
    }
}
