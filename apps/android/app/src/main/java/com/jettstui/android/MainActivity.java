package com.jettstui.android;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.FileObserver;
import android.os.PowerManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Collections;
import java.util.Map;

/** The app's pages in a WebView, with the terminal laid over them. */
public final class MainActivity extends Activity {
    private static final String TAG = "JettsTUI";
    private static final String MESSAGES = "messages";
    private static final int PICK_FILES = 1;
    private static final int ASK_STORAGE = 2;
    private static final int ASK_MICROPHONE = 3;
    private static final int ASK_NOTIFICATIONS = 4;
    private static final Map<String, String> TYPES = Map.of(
        "html", "text/html", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css",
        "json", "application/json", "svg", "image/svg+xml", "wasm", "application/wasm", "woff2", "font/woff2");

    private static MainActivity running;

    private Backend backend;
    private FrameLayout frame;
    private WebView web;
    private Terminals terminals;
    private PowerManager.WakeLock awake;
    private FileObserver openRequests;
    private ValueCallback<Uri[]> pickedFiles;
    private PermissionRequest microphone;
    private String session = "";

    static void finishCurrent() {
        if (running != null) running.finishAndRemoveTask();
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        running = this;
        backend = Backend.get(this);
        awake = getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "jettstui:work");
        awake.setReferenceCounted(false);

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.paper));
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        // The page has its own sizes; the phone's font scale would break its rows.
        settings.setTextZoom(100);
        // A stray pinch would leave the whole app shifted, with its top bar cut off.
        settings.setSupportZoom(false);
        web.addJavascriptInterface(new Page(), "JettsAndroid");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Chrome());

        terminals = new Terminals(this);
        terminals.setVisibility(View.GONE);
        frame = new FrameLayout(this);
        frame.addView(web);
        frame.addView(terminals);
        setContentView(frame);

        readSession(getIntent());
        if (backend.installed()) backend.start();
        web.loadUrl(home() + (backend.ready() ? "" : "setup.html" + (night() ? "?dark" : "")));
        watchOpenRequests();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        readSession(intent);
        openSession();
    }

    @Override
    protected void onDestroy() {
        if (running == this) running = null;
        if (openRequests != null) openRequests.stopWatching();
        if (awake.isHeld()) awake.release();
        web.destroy();
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        // The page closes its menu, dialog or view first, and says so.
        web.evaluateJavascript(
            "!window.dispatchEvent(new CustomEvent('jettstui:back',{cancelable:true}))",
            handled -> {
                if (!"true".equals(handled)) moveTaskToBack(true);
            });
    }

    private String home() {
        return "http://127.0.0.1:" + backend.port + "/app/";
    }

    private boolean night() {
        return (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
            == Configuration.UI_MODE_NIGHT_YES;
    }

    private void readSession(Intent intent) {
        String wanted = intent.getStringExtra("session");
        if (wanted != null) session = wanted;
    }

    private void openSession() {
        if (session.isEmpty()) return;
        web.evaluateJavascript("window.dispatchEvent(new CustomEvent('jettstui:focus-session',{detail:"
            + JSONObject.quote(session) + "}))", null);
        session = "";
    }

    /** `open FILE` in the terminal leaves the file's path here. */
    private void watchOpenRequests() {
        File folder = new File(backend.linux.root, "opt/setup/open");
        if (openRequests != null || !backend.installed()) return;
        folder.mkdirs();
        openRequests = new FileObserver(folder.getPath(), FileObserver.MOVED_TO) {
            @Override
            public void onEvent(int event, String name) {
                if (name == null) return;
                File request = new File(folder, name);
                try {
                    String path = new String(Files.readAllBytes(request.toPath()), StandardCharsets.UTF_8).trim();
                    request.delete();
                    runOnUiThread(() -> openFile(path));
                } catch (IOException gone) {
                    Log.w(TAG, "Could not read what to open", gone);
                }
            }
        };
        openRequests.startWatching();
    }

    private void openFile(String path) {
        if (path.startsWith("http://") || path.startsWith("https://")) {
            launch(new Intent(Intent.ACTION_VIEW, Uri.parse(path)));
            return;
        }
        File file = path.startsWith("/sdcard/")
            ? new File(Environment.getExternalStorageDirectory(), path.substring(8))
            : new File(backend.linux.root, path);
        try {
            Uri uri = FileProvider.getUriForFile(this, "com.jettstui.android.files", file);
            launch(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, type(file.getName()))
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (IllegalArgumentException outside) {
            toast("That file cannot be opened");
        }
    }

    private void launch(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException none) {
            toast("No app can open this");
        }
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_LONG).show();
    }

    private static String type(String name) {
        String extension = name.substring(name.lastIndexOf('.') + 1).toLowerCase(java.util.Locale.ROOT);
        String known = TYPES.get(extension);
        if (known == null) known = MimeTypeMap.getSingleton().getMimeTypeFromExtension(extension);
        return known == null ? "application/octet-stream" : known;
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PICK_FILES && pickedFiles != null) {
            pickedFiles.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            if (result == RESULT_OK && data != null && data.getClipData() != null) {
                // parseResult covers one file only on older WebViews; it handles clips itself since Android 11.
                Log.d(TAG, "Picked " + data.getClipData().getItemCount() + " files");
            }
            pickedFiles = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (request == ASK_MICROPHONE && microphone != null) {
            if (granted) microphone.grant(new String[] {PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            else microphone.deny();
            microphone = null;
        } else if (request == ASK_STORAGE && granted) {
            toast("Phone storage is at /sdcard in new terminals");
        }
    }

    /** Serves the app's own files; everything else goes to the server in Linux. */
    private final class Pages extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            String url = request.getUrl().buildUpon().clearQuery().fragment(null).build().toString();
            if (!url.startsWith(home())) return null;
            String name = url.substring(home().length());
            if (name.isEmpty()) name = "index.html";
            try {
                byte[] body = backend.asset(name.equals("setup.html") ? name : "app/" + Uri.decode(name));
                if (name.equals("index.html")) body = withAccess(body);
                WebResourceResponse response =
                    new WebResourceResponse(type(name), "utf-8", new ByteArrayInputStream(body));
                response.setResponseHeaders(Collections.singletonMap("Cache-Control", "no-cache"));
                return response;
            } catch (IOException missing) {
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                    Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
            }
        }

        /** Only this page gets the server's key: the server itself never hands it out. */
        private byte[] withAccess(byte[] page) {
            return new String(page, StandardCharsets.UTF_8).replaceFirst("<head>",
                "<head><script>window.__JETTSTUI_SESSION_TOKEN__=\"" + backend.token
                    + "\";window.__JETTSTUI_BASE_PATH__=\"\";window.__JETTSTUI_AUTH_REQUIRED__=false;</script>")
                .getBytes(StandardCharsets.UTF_8);
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (url.toString().startsWith(home())) return false;
            // Frames inside a page may load what they like; the page itself stays ours.
            if (!request.isForMainFrame()) return false;
            openWeb(url);
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            // The page needs a moment to listen before it can open a chat.
            if (!url.contains("setup.html")) view.postDelayed(MainActivity.this::openSession, 2000);
        }
    }

    private void openWeb(Uri url) {
        String scheme = String.valueOf(url.getScheme());
        if (scheme.equals("http") || scheme.equals("https") || scheme.equals("mailto")) {
            launch(new Intent(Intent.ACTION_VIEW, url));
        }
    }

    private final class Chrome extends WebChromeClient {
        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams wanted) {
            if (pickedFiles != null) pickedFiles.onReceiveValue(null);
            pickedFiles = callback;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, wanted.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
            startActivityForResult(pick, PICK_FILES);
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            boolean ours = request.getOrigin().toString().startsWith("http://127.0.0.1:" + backend.port);
            boolean audioOnly = request.getResources().length == 1
                && request.getResources()[0].equals(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
            if (!ours || !audioOnly) {
                request.deny();
            } else if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                request.grant(request.getResources());
            } else {
                microphone = request;
                requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, ASK_MICROPHONE);
            }
        }
    }

    /**
     * What the page can ask of the phone. Pages shown inside the app can see this too, so nothing
     * here reads files, runs commands or gives out the server's key.
     */
    private final class Page {
        @JavascriptInterface
        public String setupState() {
            return backend.state();
        }

        @JavascriptInterface
        public void startSetup() {
            runOnUiThread(backend::start);
        }

        @JavascriptInterface
        public void openApp() {
            runOnUiThread(() -> {
                if (!backend.ready()) return;
                watchOpenRequests();
                web.loadUrl(home());
                if (Build.VERSION.SDK_INT >= 33) {
                    requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, ASK_NOTIFICATIONS);
                }
            });
        }

        @JavascriptInterface
        public void askStorage() {
            runOnUiThread(() ->
                requestPermissions(new String[] {Manifest.permission.WRITE_EXTERNAL_STORAGE}, ASK_STORAGE));
        }

        @JavascriptInterface
        public void showTerminal(double top, double bottom) {
            runOnUiThread(() -> {
                int height = web.getHeight();
                FrameLayout.LayoutParams place = new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, (int) Math.round((bottom - top) * height));
                place.topMargin = (int) Math.round(top * height);
                terminals.setLayoutParams(place);
                if (terminals.getVisibility() == View.VISIBLE) return;
                terminals.open();
                terminals.setAlpha(0);
                terminals.setVisibility(View.VISIBLE);
                terminals.animate().alpha(1).setDuration(140).start();
            });
        }

        @JavascriptInterface
        public void hideTerminal() {
            runOnUiThread(() -> {
                if (terminals.getVisibility() != View.VISIBLE) return;
                terminals.animate().cancel();
                terminals.setVisibility(View.GONE);
                getSystemService(InputMethodManager.class).hideSoftInputFromWindow(terminals.getWindowToken(), 0);
                web.requestFocus();
            });
        }

        @JavascriptInterface
        public void setBars(String background, boolean dark) {
            runOnUiThread(() -> {
                int color;
                try {
                    color = Color.parseColor(background);
                } catch (IllegalArgumentException unknown) {
                    return;
                }
                getWindow().setStatusBarColor(color);
                getWindow().setNavigationBarColor(color);
                getWindow().getDecorView().setSystemUiVisibility(
                    dark ? 0 : View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
                frame.setBackgroundColor(color);
                web.setBackgroundColor(color);
                terminals.setTheme(color, dark);
            });
        }

        @SuppressLint("WakelockTimeout")
        @JavascriptInterface
        public void keepAwake(boolean on) {
            runOnUiThread(() -> {
                if (on) awake.acquire();
                else if (awake.isHeld()) awake.release();
            });
        }

        @JavascriptInterface
        public void openExternal(String url) {
            runOnUiThread(() -> openWeb(Uri.parse(url)));
        }

        @JavascriptInterface
        public void notify(String title, String body, String sessionId) {
            NotificationManager manager = getSystemService(NotificationManager.class);
            manager.createNotificationChannel(
                new NotificationChannel(MESSAGES, "Messages", NotificationManager.IMPORTANCE_DEFAULT));
            int id = sessionId.isEmpty() ? 2 : sessionId.hashCode();
            Intent open = new Intent(MainActivity.this, MainActivity.class).putExtra("session", sessionId);
            manager.notify(id, new Notification.Builder(MainActivity.this, MESSAGES)
                .setSmallIcon(R.drawable.ic_status)
                .setColor(getColor(R.color.clay))
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new Notification.BigTextStyle().bigText(body))
                .setAutoCancel(true)
                .setContentIntent(PendingIntent.getActivity(MainActivity.this, id, open,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT))
                .build());
        }

        /** Puts a file the page made into Downloads. */
        @JavascriptInterface
        public void saveFile(String name, String base64) {
            String safe = name.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_");
            byte[] data = Base64.decode(base64, Base64.DEFAULT);
            try {
                if (Build.VERSION.SDK_INT >= 29) {
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.MediaColumns.DISPLAY_NAME, safe);
                    values.put(MediaStore.MediaColumns.MIME_TYPE, type(safe));
                    Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri == null) throw new IOException("Downloads is not available");
                    try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                        out.write(data);
                    }
                } else {
                    File folder = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    try (OutputStream out = new FileOutputStream(new File(folder, safe))) {
                        out.write(data);
                    }
                }
                runOnUiThread(() -> toast("Saved to Downloads: " + safe));
            } catch (IOException | SecurityException error) {
                runOnUiThread(() -> toast("Could not save " + safe));
            }
        }
    }
}
