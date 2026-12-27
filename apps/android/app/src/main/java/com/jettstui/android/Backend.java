package com.jettstui.android;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.security.DigestInputStream;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.zip.GZIPInputStream;

/** Sets up Linux on first start, then keeps the JettsTUI server running in it. */
final class Backend {
    /** Debian 13 slim for arm64, from Debian's own container images. */
    private static final String DEBIAN =
        "https://raw.githubusercontent.com/debuerreotype/docker-debian-artifacts/"
            + "c6456e3451089a15330de6fa33c75d47fa1ef247/trixie/slim/oci/blobs/rootfs.tar.gz";
    private static final String DEBIAN_SHA256 = "9ecb652be573c707bd41b8b97f2597c2edd52a5ca421b966f5c8fc8a118ba6ed";
    private static final long SPACE_NEEDED = 1_800_000_000L;
    private static final int LOG_LINES = 200;
    private static final long READY_TIMEOUT_MS = 180_000;
    private static final int QUICK_CRASHES = 3;

    /** The steps shown on the setup screen; install.sh reports the last three itself. */
    private static final List<String> STEPS = Arrays.asList("download", "unpack", "packages", "node", "app", "start");

    private static Backend instance;

    final Linux linux;
    final int port;
    /** Known to this process and its server only, so no other app can use the server. */
    final String token;

    private final Context context;
    private final SharedPreferences settings;
    private final ArrayDeque<String> log = new ArrayDeque<>();
    private Thread worker;
    private volatile Process server;
    private String phase = "idle";
    private String step = STEPS.get(0);
    private String error = "";
    private double progress;

    static synchronized Backend get(Context context) {
        if (instance == null) instance = new Backend(context.getApplicationContext());
        return instance;
    }

    private Backend(Context context) {
        this.context = context;
        settings = context.getSharedPreferences("backend", Context.MODE_PRIVATE);
        linux = new Linux(context);
        port = pickPort();
        byte[] secret = new byte[32];
        new SecureRandom().nextBytes(secret);
        StringBuilder hex = new StringBuilder();
        for (byte value : secret) hex.append(String.format("%02x", value));
        token = hex.toString();
    }

    /** The same port each time: the page's saved choices belong to its address. */
    private int pickPort() {
        int saved = settings.getInt("port", 0);
        for (int wanted : new int[] {saved, 0}) {
            try (ServerSocket socket = new ServerSocket(wanted, 1, InetAddress.getByName("127.0.0.1"))) {
                settings.edit().putInt("port", socket.getLocalPort()).apply();
                return socket.getLocalPort();
            } catch (IOException taken) {
                // Try a free one.
            }
        }
        throw new IllegalStateException("No free port");
    }

    boolean installed() {
        return new File(linux.root, "opt/jettstui/.installed").exists();
    }

    synchronized boolean ready() {
        return phase.equals("ready");
    }

    synchronized String state() {
        try {
            return new JSONObject()
                .put("installed", installed())
                .put("phase", phase)
                .put("step", step)
                .put("progress", progress)
                .put("error", error)
                .put("log", String.join("\n", log))
                .toString();
        } catch (JSONException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    synchronized void start() {
        if (worker != null && worker.isAlive()) return;
        error = "";
        phase = installed() ? "starting" : "installing";
        context.startForegroundService(new Intent(context, KeepAliveService.class));
        worker = new Thread(this::run, "backend");
        worker.start();
    }

    /** Ends the server; the terminals are closed by their owner. */
    void stop() {
        Thread current;
        synchronized (this) {
            current = worker;
            worker = null;
            phase = "idle";
        }
        if (current != null) current.interrupt();
        Process running = server;
        if (running != null) running.destroy();
    }

    private void run() {
        try {
            if (!new File(linux.root, "etc/debian_version").exists()) installDebian();
            linux.prepare();
            installApp();
            serve();
        } catch (InterruptedException stopped) {
            // The user closed the app.
        } catch (Exception failure) {
            synchronized (this) {
                if (Thread.currentThread() != worker) return;
                note(String.valueOf(failure));
                error = failure.getMessage() == null ? failure.toString() : failure.getMessage();
                phase = "failed";
            }
        }
    }

    private void installDebian() throws IOException, GeneralSecurityException {
        if (context.getFilesDir().getUsableSpace() < SPACE_NEEDED) {
            throw new IOException("Not enough free space. JettsTUI needs about 2 GB.");
        }
        report("download", 0);
        File archive = new File(context.getCacheDir(), "debian.tar.gz");
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        HttpURLConnection connection = (HttpURLConnection) new URL(DEBIAN).openConnection();
        connection.setConnectTimeout(20_000);
        connection.setReadTimeout(30_000);
        long total = connection.getContentLengthLong();
        try (InputStream in = new DigestInputStream(connection.getInputStream(), digest);
             OutputStream out = Files.newOutputStream(archive.toPath())) {
            byte[] buffer = new byte[64 * 1024];
            long done = 0;
            for (int read; (read = in.read(buffer)) >= 0; ) {
                out.write(buffer, 0, read);
                done += read;
                if (total > 0) report("download", (double) done / total);
            }
        }
        StringBuilder actual = new StringBuilder();
        for (byte value : digest.digest()) actual.append(String.format("%02x", value));
        if (!actual.toString().equals(DEBIAN_SHA256)) {
            throw new IOException("The Linux download was damaged. Try again.");
        }

        report("unpack", 0);
        File fresh = new File(context.getFilesDir(), "linux.new");
        if (fresh.exists()) deleteTree(fresh);
        fresh.mkdirs();
        long size = archive.length();
        try (FileInputStream file = new FileInputStream(archive);
             InputStream in = new GZIPInputStream(new java.io.FilterInputStream(file) {
                 private long done;

                 @Override
                 public int read(byte[] target, int from, int length) throws IOException {
                     int read = super.read(target, from, length);
                     done += Math.max(0, read);
                     report("unpack", (double) done / size);
                     return read;
                 }
             }, 64 * 1024)) {
            Tar.extract(in, fresh.toPath());
        }
        // Whole or not at all: an interrupted setup starts over cleanly.
        Files.move(fresh.toPath(), linux.root.toPath(), StandardCopyOption.ATOMIC_MOVE);
        archive.delete();
    }

    private void installApp() throws IOException, InterruptedException {
        String wanted = new String(asset("source.id"), StandardCharsets.UTF_8);
        File marker = new File(linux.root, "opt/jettstui/.installed");
        if (marker.exists() && new String(Files.readAllBytes(marker.toPath()), StandardCharsets.UTF_8).equals(wanted)) {
            return;
        }
        synchronized (this) {
            phase = "installing";
        }
        File tools = new File(linux.root, "opt/setup");
        tools.mkdirs();
        try (InputStream in = context.getAssets().open("source.bin")) {
            Files.copy(in, new File(tools, "source.tar.gz").toPath(), StandardCopyOption.REPLACE_EXISTING);
        }
        for (String name : context.getAssets().list("linux")) {
            try (InputStream in = context.getAssets().open("linux/" + name)) {
                Files.copy(in, new File(tools, name).toPath(), StandardCopyOption.REPLACE_EXISTING);
            }
        }
        Process install = linux.start("/root", Collections.emptyList(),
            Arrays.asList("/bin/sh", "/opt/setup/install.sh"));
        server = install;
        follow(install);
        int code = install.waitFor();
        if (code != 0) throw new IOException("Setup stopped (" + code + "). Check your connection and try again.");
        Linux.write(marker, wanted);
    }

    private void serve() throws IOException, InterruptedException {
        int crashes = 0;
        while (true) {
            report("start", 0);
            synchronized (this) {
                phase = "starting";
            }
            long started = System.currentTimeMillis();
            new File(linux.root, "root/projects").mkdirs();
            Process process = linux.start("/root/projects",
                Arrays.asList("JETTSTUI_DASHBOARD_SESSION_TOKEN=" + token, "JETTSTUI_DESKTOP=1"),
                Arrays.asList("/usr/local/bin/jettstui", "serve", "--host", "127.0.0.1", "--port",
                    String.valueOf(port)));
            server = process;
            Thread reader = new Thread(() -> follow(process), "backend-log");
            reader.start();
            while (process.isAlive() && !answers()) {
                if (System.currentTimeMillis() - started > READY_TIMEOUT_MS) {
                    process.destroy();
                    throw new IOException("JettsTUI did not start in time.");
                }
                Thread.sleep(300);
            }
            if (process.isAlive()) {
                synchronized (this) {
                    phase = "ready";
                }
            }
            process.waitFor();
            if (Thread.currentThread() != worker) throw new InterruptedException();
            crashes = System.currentTimeMillis() - started > 60_000 ? 1 : crashes + 1;
            if (crashes >= QUICK_CRASHES) throw new IOException("JettsTUI keeps stopping.");
            TimeUnit.SECONDS.sleep(crashes);
        }
    }

    private boolean answers() {
        try {
            HttpURLConnection connection =
                (HttpURLConnection) new URL("http://127.0.0.1:" + port + "/api/status").openConnection();
            connection.setRequestProperty("X-JettsTUI-Session-Token", token);
            connection.setConnectTimeout(1000);
            connection.setReadTimeout(5000);
            try {
                return connection.getResponseCode() == 200;
            } finally {
                connection.disconnect();
            }
        } catch (IOException notYet) {
            return false;
        }
    }

    /** Lines that start with "@@ " name the step the script is on. */
    private void follow(Process process) {
        try (BufferedReader reader = new BufferedReader(
            new InputStreamReader(process.getInputStream(), StandardCharsets.UTF_8))) {
            for (String line; (line = reader.readLine()) != null; ) {
                if (line.startsWith("@@ ")) report(line.substring(3).trim(), 0);
                else note(line);
            }
        } catch (IOException ended) {
            // Its output closes with it.
        }
    }

    private synchronized void report(String nextStep, double nextProgress) {
        if (STEPS.contains(nextStep)) step = nextStep;
        progress = nextProgress;
    }

    private synchronized void note(String line) {
        log.add(line);
        if (log.size() > LOG_LINES) log.remove();
    }

    byte[] asset(String name) throws IOException {
        try (InputStream in = context.getAssets().open(name)) {
            java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
            byte[] buffer = new byte[64 * 1024];
            for (int read; (read = in.read(buffer)) >= 0; ) out.write(buffer, 0, read);
            return out.toByteArray();
        }
    }

    /** Never follows links, which may lead out of the folder. */
    private static void deleteTree(File file) throws IOException {
        if (!Files.isSymbolicLink(file.toPath())) {
            File[] children = file.listFiles();
            if (children != null) for (File child : children) deleteTree(child);
        }
        Files.deleteIfExists(file.toPath());
    }
}
