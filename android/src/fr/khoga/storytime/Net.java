package fr.khoga.storytime;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSession;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/** Accès réseau. Le PC utilise un certificat maison : on le reconnaît à son empreinte, retenue au jumelage. */
final class Net {
    static final String PREMIERE_FOIS = "?";

    static String hex(byte[] b) {
        StringBuilder s = new StringBuilder();
        for (byte x : b) s.append(String.format("%02x", x & 0xff));
        return s.toString();
    }

    static String sha256(byte[] b) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(b));
    }

    /**
     * Ouvre une connexion. pin null : vérification habituelle. pin "?" : premier contact, l'empreinte
     * est écrite dans seen[0]. Sinon : seul le certificat portant cette empreinte est accepté.
     */
    static HttpURLConnection open(String url, final String pin, final String[] seen) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setUseCaches(false);
        if (pin != null && pin.length() > 0 && c instanceof HttpsURLConnection) {
            X509TrustManager tm = new X509TrustManager() {
                @Override public void checkClientTrusted(X509Certificate[] a, String t) throws CertificateException {
                    throw new CertificateException();
                }
                @Override public void checkServerTrusted(X509Certificate[] a, String t) throws CertificateException {
                    String h;
                    try { h = sha256(a[0].getEncoded()); } catch (Exception e) { throw new CertificateException(e); }
                    if (seen != null) seen[0] = h;
                    if (!PREMIERE_FOIS.equals(pin) && !pin.equalsIgnoreCase(h))
                        throw new CertificateException("empreinte différente");
                }
                @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            };
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, new TrustManager[]{tm}, new SecureRandom());
            HttpsURLConnection s = (HttpsURLConnection) c;
            s.setSSLSocketFactory(ctx.getSocketFactory());
            // Le nom n'a pas de sens ici (adresse IP changeante) : c'est l'empreinte qui fait foi.
            s.setHostnameVerifier(new HostnameVerifier() {
                @Override public boolean verify(String h, SSLSession x) { return true; }
            });
        }
        return c;
    }

    static byte[] readAll(InputStream in, int max) throws IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] b = new byte[16384];
        int n;
        while ((n = in.read(b)) > 0) {
            o.write(b, 0, n);
            if (o.size() > max) throw new IOException("réponse trop longue");
        }
        return o.toByteArray();
    }

    static byte[] get(String url, int connectMs, int readMs, int max) throws Exception {
        HttpURLConnection c = open(url, null, null);
        c.setConnectTimeout(connectMs);
        c.setReadTimeout(readMs);
        c.setRequestProperty("Cache-Control", "no-cache");
        try {
            if (c.getResponseCode() != 200) throw new IOException("HTTP " + c.getResponseCode());
            InputStream in = c.getInputStream();
            try { return readAll(in, max); } finally { in.close(); }
        } finally {
            c.disconnect();
        }
    }

    static void write(File f, byte[] b) throws IOException {
        FileOutputStream o = new FileOutputStream(f);
        try { o.write(b); o.getFD().sync(); } finally { o.close(); }
    }

    private Net() {}
}
