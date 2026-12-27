package com.jettstui.android;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;

public class TarTest {
    @Rule public final TemporaryFolder folder = new TemporaryFolder();
    private static final long MODIFIED = 1_700_000_000L;
    private final ByteArrayOutputStream tar = new ByteArrayOutputStream();

    private void entry(String name, char type, String link, byte[] body) {
        byte[] header = new byte[512];
        put(header, 0, name);
        put(header, 100, "0000755");
        put(header, 124, String.format("%011o", body.length));
        put(header, 136, String.format("%011o", MODIFIED));
        header[156] = (byte) type;
        put(header, 157, link);
        put(header, 257, "ustar");
        tar.writeBytes(header);
        tar.writeBytes(body);
        tar.writeBytes(new byte[(512 - body.length % 512) % 512]);
    }

    private static void put(byte[] header, int at, String text) {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        System.arraycopy(bytes, 0, header, at, bytes.length);
    }

    private Path extract() throws IOException {
        tar.writeBytes(new byte[1024]);
        Tar.extract(new ByteArrayInputStream(tar.toByteArray()), folder.getRoot().toPath());
        return folder.getRoot().toPath();
    }

    @Test
    public void unpacksFilesOfAwkwardSizesLongNamesAndHardLinks() throws IOException {
        byte[] odd = new byte[70_001];
        odd[70_000] = 7;
        String longName = "usr/" + "deep/".repeat(30) + "file";
        entry("usr/", '5', "", new byte[0]);
        entry("usr/odd", '0', "", odd);
        entry("usr/exact", '0', "", new byte[512]);
        entry("././@LongLink", 'L', "", (longName + "\0").getBytes(StandardCharsets.UTF_8));
        entry("shortened", '0', "", "long".getBytes(StandardCharsets.UTF_8));
        entry("pax", 'x', "", "18 path=usr/named\n".getBytes(StandardCharsets.UTF_8));
        entry("ignored", '0', "", "pax".getBytes(StandardCharsets.UTF_8));
        entry("usr/again", '1', "usr/odd", new byte[0]);

        Path root = extract();
        assertArrayEquals(odd, Files.readAllBytes(root.resolve("usr/odd")));
        assertArrayEquals(odd, Files.readAllBytes(root.resolve("usr/again")));
        for (String name : new String[] {"usr/odd", "usr/again"}) {
            assertEquals(MODIFIED, Files.getLastModifiedTime(root.resolve(name)).to(TimeUnit.SECONDS));
        }
        assertEquals(512, Files.size(root.resolve("usr/exact")));
        assertEquals("long", new String(Files.readAllBytes(root.resolve(longName)), StandardCharsets.UTF_8));
        assertEquals("pax", new String(Files.readAllBytes(root.resolve("usr/named")), StandardCharsets.UTF_8));
    }

    @Test
    public void refusesToLeaveTheFolder() {
        entry("../outside", '0', "", new byte[1]);
        assertThrows(IOException.class, this::extract);
    }
}
