package app.thoughtmap;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Shows the bundled web app and gives it the two things a WebView lacks: opening and saving files. */
public class MainActivity extends Activity {
    private static final int OPEN = 1, SAVE = 2;
    private static final String HOME = "file:///android_asset/index.html";

    private WebView web;
    private ValueCallback<Uri[]> opening;
    private String saving;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(getResources().getColor(R.color.ground, getTheme()));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true); // where the thoughts are kept
        web.addJavascriptInterface(new Bridge(), "AndroidApp");
        web.setWebViewClient(new WebViewClient() {
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith(HOME); // never leave the app's own page
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (opening != null) opening.onReceiveValue(null);
                opening = callback;
                // Any type: file managers often do not label .json files as JSON.
                Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try {
                    startActivityForResult(pick, OPEN);
                } catch (ActivityNotFoundException e) {
                    opening = null;
                    return false;
                }
                return true;
            }
        });
        // Recent Android draws apps behind the status bar, buttons and keyboard: keep the page clear of them.
        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(getResources().getColor(R.color.band, getTheme()));
        frame.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override
            @SuppressWarnings("deprecation")
            public WindowInsets onApplyWindowInsets(View v, WindowInsets in) {
                v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(),
                        in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
                return in.consumeSystemWindowInsets();
            }
        });
        frame.addView(web);
        setContentView(frame);
        web.loadUrl(HOME);
    }

    private class Bridge {
        @JavascriptInterface
        public void saveFile(final String name, final String text) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    saving = text;
                    Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                    try {
                        startActivityForResult(create, SAVE);
                    } catch (ActivityNotFoundException e) {
                        saved(false);
                    }
                }
            });
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == OPEN && opening != null) {
            opening.onReceiveValue(uri == null ? null : new Uri[]{uri});
            opening = null;
        } else if (request == SAVE) {
            boolean ok = false;
            if (uri != null && saving != null) {
                try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                    if (out != null) {
                        out.write(saving.getBytes(StandardCharsets.UTF_8));
                        ok = true;
                    }
                } catch (IOException | SecurityException e) {
                    ok = false;
                }
            }
            saved(ok);
        }
    }

    private void saved(boolean ok) {
        saving = null;
        web.evaluateJavascript("onAndroidSave(" + ok + ")", null);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
