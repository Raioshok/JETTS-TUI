package com.jettstui.android;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.ConnectivityManager;
import android.net.LinkProperties;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.TimeZone;

/** The Debian system in the app's own storage, entered through proot (no root needed). */
final class Linux {
    static final String PATH =
        "/root/.local/bin:/opt/node/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";

    final File root;
    private final Context context;
    private final File proc;
    private final File shared;
    private final File scratch;
    private final File links;
    private final String lib;

    Linux(Context context) {
        this.context = context;
        lib = context.getApplicationInfo().nativeLibraryDir;
        root = new File(context.getFilesDir(), "linux");
        links = new File(root, ".l2s");
        proc = new File(context.getFilesDir(), "proc");
        shared = new File(context.getCacheDir(), "shm");
        scratch = new File(context.getCacheDir(), "proot");
    }

    String proot() {
        return lib + "/libproot.so";
    }

    /** What proot itself needs. Programs inside get a clean environment from {@link #arguments}. */
    String[] environment() {
        return new String[] {
            "LD_LIBRARY_PATH=" + lib,
            "PROOT_LOADER=" + lib + "/libproot-loader.so",
            "PROOT_TMP_DIR=" + scratch,
            // Stand-ins for hard links live here, so renaming a folder does not break them.
            "PROOT_L2S_DIR=" + links,
            "PATH=/system/bin"
        };
    }

    /** Everything after the proot program to run {@code command} inside Linux. */
    List<String> arguments(String cwd, List<String> variables, List<String> command) {
        links.mkdir();
        List<String> all = new ArrayList<>(Arrays.asList(
            "--kill-on-exit", "--link2symlink", "--sysvipc", "-L", "-0",
            "--kernel-release=6.6.0-jettstui",
            "-r", root.getPath(), "-w", cwd,
            "-b", "/dev", "-b", "/dev/urandom:/dev/random",
            "-b", "/proc", "-b", "/proc/self/fd:/dev/fd",
            "-b", "/proc/self/fd/0:/dev/stdin", "-b", "/proc/self/fd/1:/dev/stdout",
            "-b", "/proc/self/fd/2:/dev/stderr",
            "-b", "/sys", "-b", shared + ":/dev/shm"));

        File[] standIns = proc.listFiles();
        if (standIns != null) {
            for (File file : standIns) {
                // Android hides these from apps; Linux tools crash without them.
                if (!readable("/proc/" + file.getName())) {
                    all.add("-b");
                    all.add(file + ":/proc/" + file.getName());
                }
            }
        }
        if (context.checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE)
            == PackageManager.PERMISSION_GRANTED) {
            all.add("-b");
            all.add("/storage/emulated/0:/sdcard");
        }
        all.addAll(Arrays.asList(
            "/usr/bin/env", "-i", "HOME=/root", "USER=root", "LOGNAME=root", "SHELL=/bin/bash",
            "LANG=C.UTF-8", "TERM=xterm-256color", "COLORTERM=truecolor", "TMPDIR=/tmp",
            "TZ=" + TimeZone.getDefault().getID(), "PATH=" + PATH, "UV_LINK_MODE=copy",
            // A phone is no Amazon server; asking for one only waits.
            "AWS_EC2_METADATA_DISABLED=true"));
        all.addAll(variables);
        all.addAll(command);
        return all;
    }

    Process start(String cwd, List<String> variables, List<String> command) throws IOException {
        List<String> all = arguments(cwd, variables, command);
        all.add(0, proot());
        ProcessBuilder builder = new ProcessBuilder(all).redirectErrorStream(true).directory(context.getFilesDir());
        builder.environment().clear();
        for (String pair : environment()) {
            int equals = pair.indexOf('=');
            builder.environment().put(pair.substring(0, equals), pair.substring(equals + 1));
        }
        return builder.start();
    }

    /** Refresh what depends on the phone rather than on Debian. */
    void prepare() throws IOException {
        for (File folder : new File[] {proc, shared, scratch}) folder.mkdirs();
        write(new File(proc, "loadavg"), "0.10 0.10 0.10 1/100 1000\n");
        write(new File(proc, "stat"),
            "cpu  1000 0 1000 100000 0 0 0 0 0 0\ncpu0 1000 0 1000 100000 0 0 0 0 0 0\nintr 0\nctxt 0\nbtime "
                + (System.currentTimeMillis() - android.os.SystemClock.elapsedRealtime()) / 1000
                + "\nprocesses 1000\nprocs_running 1\nprocs_blocked 0\n");
        write(new File(proc, "uptime"), "1000.00 1000.00\n");
        write(new File(proc, "version"), "Linux version 6.6.0-jettstui (android) #1 SMP PREEMPT\n");
        write(new File(proc, "vmstat"), "nr_free_pages 100000\npgpgin 0\npgpgout 0\npswpin 0\npswpout 0\n");

        StringBuilder servers = new StringBuilder();
        ConnectivityManager network = context.getSystemService(ConnectivityManager.class);
        LinkProperties link = network.getLinkProperties(network.getActiveNetwork());
        if (link != null) {
            for (InetAddress server : link.getDnsServers()) {
                servers.append("nameserver ").append(server.getHostAddress()).append('\n');
            }
        }
        // Still there when the phone changes networks.
        servers.append("nameserver 1.1.1.1\nnameserver 8.8.8.8\n");
        File etc = new File(root, "etc");
        Files.deleteIfExists(new File(etc, "resolv.conf").toPath());
        write(new File(etc, "resolv.conf"), servers.toString());
        write(new File(etc, "hosts"), "127.0.0.1 localhost\n::1 localhost\n");
        write(new File(etc, "hostname"), "localhost\n");
    }

    static void write(File file, String text) throws IOException {
        file.getParentFile().mkdirs();
        Files.write(file.toPath(), text.getBytes(StandardCharsets.UTF_8));
    }

    private static boolean readable(String path) {
        try (FileInputStream in = new FileInputStream(path)) {
            return in.read() >= 0;
        } catch (IOException blocked) {
            return false;
        }
    }
}
