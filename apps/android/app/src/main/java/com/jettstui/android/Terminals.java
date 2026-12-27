package com.jettstui.android;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;

import com.termux.terminal.TerminalColors;
import com.termux.terminal.TerminalSession;
import com.termux.terminal.TerminalSessionClient;
import com.termux.view.TerminalView;
import com.termux.view.TerminalViewClient;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Properties;

/** Termux's terminal over the page's terminal area: tabs, the screen, and a row of extra keys. */
@SuppressLint("ViewConstructor")
final class Terminals extends LinearLayout implements TerminalSessionClient, TerminalViewClient {
    /** Kept for as long as the process: closing the screen does not end a shell. */
    private static final List<TerminalSession> SESSIONS = new ArrayList<>();
    private static final int SCROLLBACK = 5000;
    private static final long INSTANT_EXIT_MS = 2000;
    private static final String TAG = "Terminal";

    /** Label and key code, or 0 for text typed as it is. Ctrl and Alt are held for the next key. */
    private static final Object[][] KEYS = {
        {"esc", KeyEvent.KEYCODE_ESCAPE}, {"tab", KeyEvent.KEYCODE_TAB}, {"ctrl", 0}, {"alt", 0},
        {"←", KeyEvent.KEYCODE_DPAD_LEFT}, {"↑", KeyEvent.KEYCODE_DPAD_UP},
        {"↓", KeyEvent.KEYCODE_DPAD_DOWN}, {"→", KeyEvent.KEYCODE_DPAD_RIGHT},
        {"-", 0}, {"/", 0}, {"|", 0}, {"~", 0},
        {"home", KeyEvent.KEYCODE_MOVE_HOME}, {"end", KeyEvent.KEYCODE_MOVE_END},
        {"pgup", KeyEvent.KEYCODE_PAGE_UP}, {"pgdn", KeyEvent.KEYCODE_PAGE_DOWN}
    };

    private final Activity activity;
    private final TerminalView screen;
    private final LinearLayout tabs;
    private final TextView ctrlKey;
    private final TextView altKey;
    private boolean ctrl;
    private boolean alt;
    private int current;
    private long opened;
    private int textSize;
    private int background = Color.rgb(250, 249, 245);
    private boolean dark;

    Terminals(Activity activity) {
        super(activity);
        this.activity = activity;
        setOrientation(VERTICAL);

        tabs = new LinearLayout(activity);
        HorizontalScrollView tabStrip = new HorizontalScrollView(activity);
        tabStrip.setHorizontalScrollBarEnabled(false);
        tabStrip.addView(tabs);
        addView(tabStrip, new LayoutParams(LayoutParams.MATCH_PARENT, dp(44)));

        screen = new TerminalView(activity, null);
        screen.setTerminalViewClient(this);
        textSize = activity.getPreferences(Context.MODE_PRIVATE).getInt("terminalTextSize", dp(13));
        screen.setTextSize(textSize);
        screen.setTypeface(Typeface.MONOSPACE);
        screen.setFocusable(true);
        screen.setFocusableInTouchMode(true);
        // Margins: the terminal ignores its padding.
        LayoutParams place = new LayoutParams(LayoutParams.MATCH_PARENT, 0, 1);
        place.setMargins(dp(12), 0, dp(12), 0);
        addView(screen, place);

        LinearLayout keys = new LinearLayout(activity);
        TextView ctrlView = null;
        TextView altView = null;
        for (Object[] key : KEYS) {
            String label = (String) key[0];
            TextView view = key(label, (int) key[1]);
            if (label.equals("ctrl")) ctrlView = view;
            if (label.equals("alt")) altView = view;
            keys.addView(view, new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.MATCH_PARENT));
        }
        ctrlKey = ctrlView;
        altKey = altView;
        HorizontalScrollView keyRow = new HorizontalScrollView(activity);
        keyRow.setHorizontalScrollBarEnabled(false);
        keyRow.addView(keys);
        addView(keyRow, new LayoutParams(LayoutParams.MATCH_PARENT, dp(44)));

        for (TerminalSession session : SESSIONS) session.updateTerminalSessionClient(this);
        setTheme(background, dark);
    }

    static void closeAll() {
        for (TerminalSession session : SESSIONS) session.finishIfRunning();
        SESSIONS.clear();
    }

    void open() {
        if (SESSIONS.isEmpty()) add();
        else select(Math.min(current, SESSIONS.size() - 1));
    }

    private void add() {
        Backend backend = Backend.get(activity);
        try {
            backend.linux.prepare();
        } catch (java.io.IOException error) {
            Log.w(TAG, "Could not refresh the Linux settings", error);
        }
        List<String> arguments = backend.linux.arguments("/root/projects", List.of(), Arrays.asList("/bin/bash", "-l"));
        // By custom the first argument is the program's own name.
        arguments.add(0, "proot");
        SESSIONS.add(new TerminalSession(backend.linux.proot(), activity.getFilesDir().getPath(),
            arguments.toArray(new String[0]), backend.linux.environment(), SCROLLBACK, this));
        opened = System.currentTimeMillis();
        select(SESSIONS.size() - 1);
    }

    private void select(int index) {
        current = index;
        screen.attachSession(SESSIONS.get(index));
        screen.requestFocus();
        drawTabs();
    }

    private void close(int index) {
        SESSIONS.remove(index).finishIfRunning();
        if (SESSIONS.isEmpty()) add();
        else select(Math.max(0, index <= current ? current - 1 : current));
    }

    private void drawTabs() {
        tabs.removeAllViews();
        for (int i = 0; i < SESSIONS.size(); i++) {
            int index = i;
            boolean active = i == current;
            TextView tab = label((i + 1) + (active ? "   ×" : ""), active);
            tab.setContentDescription("Terminal " + (i + 1) + (active ? ", tap to close" : ""));
            tab.setOnClickListener(view -> {
                if (index == current) close(index);
                else select(index);
            });
            tabs.addView(tab, new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.MATCH_PARENT));
        }
        TextView more = label("+", false);
        more.setContentDescription("New terminal");
        more.setOnClickListener(view -> add());
        tabs.addView(more, new LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.MATCH_PARENT));
    }

    private TextView label(String text, boolean strong) {
        TextView view = new TextView(activity);
        view.setText(text);
        view.setGravity(Gravity.CENTER);
        view.setMinWidth(dp(44));
        view.setPadding(dp(12), 0, dp(12), 0);
        view.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        view.setTextColor(ink(strong ? 0xF0 : 0xA0));
        return view;
    }

    @SuppressLint("ClickableViewAccessibility")
    private TextView key(String name, int code) {
        TextView view = label(name, false);
        view.setTypeface(Typeface.MONOSPACE);
        view.setOnClickListener(clicked -> {
            clicked.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            if (name.equals("ctrl") || name.equals("alt")) {
                hold(name.equals("ctrl") != ctrl, name.equals("alt") != alt);
            } else if (code != 0) {
                int held = (ctrl ? 0x40000000 : 0) | (alt ? 0x80000000 : 0);
                hold(false, false);
                screen.handleKeyCode(code, held);
            } else if (screen.getCurrentSession() != null) {
                screen.getCurrentSession().writeCodePoint(takeAlt(), name.codePointAt(0));
            }
        });
        view.setOnTouchListener((touched, event) -> {
            boolean down = event.getAction() == MotionEvent.ACTION_DOWN;
            if (down || event.getAction() == MotionEvent.ACTION_UP || event.getAction() == MotionEvent.ACTION_CANCEL) {
                touched.animate().alpha(down ? 0.45f : 1f).setDuration(down ? 40 : 160).start();
            }
            return false;
        });
        return view;
    }

    private void hold(boolean nextCtrl, boolean nextAlt) {
        ctrl = nextCtrl;
        alt = nextAlt;
        for (TextView view : new TextView[] {ctrlKey, altKey}) {
            boolean on = view == ctrlKey ? ctrl : alt;
            GradientDrawable shape = new GradientDrawable();
            shape.setCornerRadius(dp(8));
            shape.setColor(on ? ink(0x24) : Color.TRANSPARENT);
            view.setBackground(shape);
            view.setSelected(on);
        }
    }

    private boolean takeAlt() {
        boolean held = alt;
        if (held) hold(ctrl, false);
        return held;
    }

    void setTheme(int nextBackground, boolean nextDark) {
        background = nextBackground;
        dark = nextDark;
        Properties colors = new Properties();
        colors.setProperty("background", hex(background));
        colors.setProperty("foreground", dark ? "#ECEAE3" : "#141413");
        colors.setProperty("cursor", "#B8512F");
        // The usual bright colors cannot be read on a light page.
        String[] palette = dark
            ? new String[] {"#3A3936", "#E5707A", "#6CBF9A", "#D9A94E", "#7FA8E0", "#B992DB", "#6FBCC4", "#D6D3CA",
                "#8A877F", "#F08C95", "#8AD3B1", "#E8C06F", "#9DC0EF", "#CDAEE8", "#8FD0D7", "#FAF9F5"}
            : new String[] {"#141413", "#B3283F", "#1F7A57", "#8A5A00", "#2B5FA8", "#7A3E9D", "#1B6E78", "#6B6A64",
                "#5B5A55", "#CF2D56", "#1F8A65", "#A06A00", "#3B74C4", "#9150B8", "#23838F", "#3A3936"};
        for (int i = 0; i < palette.length; i++) colors.setProperty("color" + i, palette[i]);
        TerminalColors.COLOR_SCHEME.updateWith(colors);
        for (TerminalSession session : SESSIONS) {
            if (session.getEmulator() != null) session.getEmulator().mColors.reset();
        }
        setBackgroundColor(background);
        screen.setBackgroundColor(background);
        recolor(this);
        drawTabs();
        hold(ctrl, alt);
        screen.onScreenUpdated();
    }

    private void recolor(android.view.ViewGroup group) {
        for (int i = 0; i < group.getChildCount(); i++) {
            View child = group.getChildAt(i);
            if (child instanceof TextView) ((TextView) child).setTextColor(ink(0xA0));
            else if (child instanceof android.view.ViewGroup) recolor((android.view.ViewGroup) child);
        }
    }

    private int ink(int alpha) {
        int base = dark ? 0xECEAE3 : 0x141413;
        return alpha << 24 | base;
    }

    private static String hex(int color) {
        return String.format("#%06X", color & 0xFFFFFF);
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    // What the shell asks of the screen.

    @Override
    public void onTextChanged(TerminalSession session) {
        if (screen.getCurrentSession() == session) screen.onScreenUpdated();
    }

    @Override
    public void onSessionFinished(TerminalSession session) {
        int index = SESSIONS.indexOf(session);
        // One that ends at once has an error to show; closing it would loop.
        if (index >= 0 && System.currentTimeMillis() - opened > INSTANT_EXIT_MS) {
            SESSIONS.remove(index);
            if (SESSIONS.isEmpty()) {
                if (isShown()) add();
            } else {
                select(Math.max(0, index <= current ? current - 1 : current));
            }
        }
    }

    @Override
    public void onCopyTextToClipboard(TerminalSession session, String text) {
        activity.getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Terminal", text));
    }

    @Override
    public void onPasteTextFromClipboard(TerminalSession session) {
        ClipData clip = activity.getSystemService(ClipboardManager.class).getPrimaryClip();
        if (clip != null && clip.getItemCount() > 0 && screen.mEmulator != null) {
            screen.mEmulator.paste(clip.getItemAt(0).coerceToText(activity).toString());
        }
    }

    @Override
    public void onBell(TerminalSession session) {
        performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
    }

    @Override public void onTitleChanged(TerminalSession session) {}
    @Override public void onColorsChanged(TerminalSession session) {}
    @Override public void onTerminalCursorStateChange(boolean visible) {}
    @Override public Integer getTerminalCursorStyle() { return null; }

    // What a finger or keyboard does to the screen.

    @Override
    public float onScale(float scale) {
        if (scale > 0.9f && scale < 1.1f) return scale;
        textSize = Math.max(dp(8), Math.min(dp(28), textSize + (scale > 1 ? dp(1) : -dp(1))));
        screen.setTextSize(textSize);
        activity.getPreferences(Context.MODE_PRIVATE).edit().putInt("terminalTextSize", textSize).apply();
        return 1;
    }

    @Override
    public void onSingleTapUp(MotionEvent event) {
        screen.requestFocus();
        activity.getSystemService(InputMethodManager.class).showSoftInput(screen, 0);
    }

    @Override
    public boolean readControlKey() {
        boolean held = ctrl;
        if (held) hold(false, alt);
        return held;
    }

    @Override public boolean readAltKey() { return takeAlt(); }
    @Override public boolean readShiftKey() { return false; }
    @Override public boolean readFnKey() { return false; }
    @Override public boolean shouldBackButtonBeMappedToEscape() { return false; }
    @Override public boolean shouldEnforceCharBasedInput() { return true; }
    @Override public boolean shouldUseCtrlSpaceWorkaround() { return false; }
    @Override public boolean isTerminalViewSelected() { return true; }
    @Override public void copyModeChanged(boolean copying) {}
    @Override public boolean onKeyDown(int code, KeyEvent event, TerminalSession session) { return false; }
    @Override public boolean onKeyUp(int code, KeyEvent event) { return false; }
    @Override public boolean onLongPress(MotionEvent event) { return false; }
    @Override public boolean onCodePoint(int point, boolean ctrlDown, TerminalSession session) { return false; }
    @Override public void onEmulatorSet() {}

    @Override public void logError(String tag, String message) { Log.e(tag, message); }
    @Override public void logWarn(String tag, String message) { Log.w(tag, message); }
    @Override public void logInfo(String tag, String message) {}
    @Override public void logDebug(String tag, String message) {}
    @Override public void logVerbose(String tag, String message) {}
    @Override public void logStackTraceWithMessage(String tag, String message, Exception error) { Log.e(tag, message, error); }
    @Override public void logStackTrace(String tag, Exception error) { Log.e(tag, "", error); }
}
