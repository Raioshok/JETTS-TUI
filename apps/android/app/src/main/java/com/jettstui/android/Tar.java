package com.jettstui.android;

import java.io.EOFException;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.FileTime;
import java.nio.file.attribute.PosixFilePermission;
import java.util.EnumSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/** Unpacks a tar stream. Android has no tar that is the same on every phone. */
final class Tar {
    private static final int BLOCK = 512;

    private Tar() {}

    static void extract(InputStream in, Path root) throws IOException {
        byte[] header = new byte[BLOCK];
        String longName = null;
        String longLink = null;

        while (readFully(in, header, BLOCK) && header[0] != 0) {
            String prefix = text(header, 345, 155);
            String name = text(header, 0, 100);
            String link = text(header, 157, 100);
            // GNU archives use the prefix field for something else.
            boolean ustar = text(header, 257, 8).equals("ustar");
            if (ustar && !prefix.isEmpty()) name = prefix + "/" + name;
            int mode = (int) octal(header, 100, 8);
            long size = octal(header, 124, 12);
            // Kept because apt asks servers only for lists newer than the file it has.
            FileTime modified = FileTime.from(octal(header, 136, 12), TimeUnit.SECONDS);
            char type = (char) header[156];

            if (type == 'L' || type == 'K' || type == 'x') {
                byte[] data = new byte[Math.toIntExact(size)];
                if (!readFully(in, data, data.length)) throw new EOFException();
                skip(in, padding(size));
                if (type == 'L') longName = text(data, 0, data.length);
                else if (type == 'K') longLink = text(data, 0, data.length);
                else {
                    String path = pax(data, "path");
                    String target = pax(data, "linkpath");
                    if (path != null) longName = path;
                    if (target != null) longLink = target;
                }
                continue;
            }
            if (longName != null) name = longName;
            if (longLink != null) link = longLink;
            longName = longLink = null;

            Path target = inside(root, name);
            switch (type) {
                case '5':
                    Files.createDirectories(target);
                    // The app must stay able to fill and later remove it.
                    chmod(target, mode | 0700);
                    break;
                case '2':
                    Files.createDirectories(target.getParent());
                    Files.deleteIfExists(target);
                    Files.createSymbolicLink(target, target.getFileSystem().getPath(link));
                    break;
                case '1':
                    // Android forbids hard links between app files.
                    Files.copy(inside(root, link), target, StandardCopyOption.REPLACE_EXISTING);
                    Files.setLastModifiedTime(target, modified);
                    chmod(target, mode | 0600);
                    break;
                case '0':
                case 0:
                    Files.createDirectories(target.getParent());
                    Files.deleteIfExists(target);
                    try (OutputStream out = Files.newOutputStream(target)) {
                        copy(in, out, size);
                    }
                    Files.setLastModifiedTime(target, modified);
                    chmod(target, mode | 0600);
                    size = padding(size);
                    break;
                default:
                    break;
            }
            skip(in, type == '0' || type == 0 ? size : size + padding(size));
        }
    }

    private static Path inside(Path root, String name) throws IOException {
        Path target = root.resolve(name.replaceFirst("^/+", "")).normalize();
        if (!target.startsWith(root)) throw new IOException("Unsafe path in archive: " + name);
        return target;
    }

    private static long padding(long size) {
        return (BLOCK - size % BLOCK) % BLOCK;
    }

    private static String text(byte[] data, int from, int length) {
        int end = from;
        while (end < from + length && data[end] != 0) end++;
        return new String(data, from, end - from, StandardCharsets.UTF_8);
    }

    private static long octal(byte[] data, int from, int length) {
        String digits = text(data, from, length).trim();
        return digits.isEmpty() ? 0 : Long.parseLong(digits, 8);
    }

    /** One value from "length key=value\n" records. */
    private static String pax(byte[] data, String key) {
        for (int at = 0; at < data.length; ) {
            int space = at;
            while (data[space] != ' ') space++;
            int length = Integer.parseInt(new String(data, at, space - at, StandardCharsets.US_ASCII));
            String record = new String(data, space + 1, at + length - space - 2, StandardCharsets.UTF_8);
            if (record.startsWith(key + "=")) return record.substring(key.length() + 1);
            at += length;
        }
        return null;
    }

    private static boolean readFully(InputStream in, byte[] buffer, int length) throws IOException {
        for (int at = 0; at < length; ) {
            int read = in.read(buffer, at, length - at);
            if (read < 0) {
                if (at == 0) return false;
                throw new EOFException();
            }
            at += read;
        }
        return true;
    }

    private static void copy(InputStream in, OutputStream out, long size) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        while (size > 0) {
            int read = in.read(buffer, 0, (int) Math.min(buffer.length, size));
            if (read < 0) throw new EOFException();
            out.write(buffer, 0, read);
            size -= read;
        }
    }

    private static void skip(InputStream in, long size) throws IOException {
        byte[] buffer = new byte[BLOCK];
        while (size > 0) {
            int read = in.read(buffer, 0, (int) Math.min(buffer.length, size));
            if (read < 0) throw new EOFException();
            size -= read;
        }
    }

    private static void chmod(Path path, int mode) throws IOException {
        PosixFilePermission[] order = {
            PosixFilePermission.OTHERS_EXECUTE, PosixFilePermission.OTHERS_WRITE, PosixFilePermission.OTHERS_READ,
            PosixFilePermission.GROUP_EXECUTE, PosixFilePermission.GROUP_WRITE, PosixFilePermission.GROUP_READ,
            PosixFilePermission.OWNER_EXECUTE, PosixFilePermission.OWNER_WRITE, PosixFilePermission.OWNER_READ
        };
        Set<PosixFilePermission> set = EnumSet.noneOf(PosixFilePermission.class);
        for (int bit = 0; bit < order.length; bit++) if ((mode & (1 << bit)) != 0) set.add(order[bit]);
        try {
            Files.setPosixFilePermissions(path, set);
        } catch (UnsupportedOperationException ignored) {
            // Only when the unit test runs on Windows.
        }
    }
}
