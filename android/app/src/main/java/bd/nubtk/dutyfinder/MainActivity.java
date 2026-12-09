package bd.nubtk.dutyfinder;

import android.app.Activity;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.Environment;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintDocumentInfo;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;

/** Thin wrapper around the Invigilation Duty Finder website. */
public class MainActivity extends Activity {
    static final String HOST = "shovon-mandal.github.io";
    static final String START = "https://shovon-mandal.github.io/invigilation-duty-finder/";
    static final int FILE_REQ = 7;

    WebView web;
    ValueCallback<Uri[]> fileCb;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                Uri u = req.getUrl();
                if ("https".equals(u.getScheme()) && HOST.equals(u.getHost())) return false;
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* no app for it */ }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try { startActivityForResult(Intent.createChooser(i, "Choose file"), FILE_REQ); }
                catch (Exception e) { fileCb = null; return false; }
                return true;
            }
        });

        if (saved != null) web.restoreState(saved);
        else {
            Uri data = getIntent() != null ? getIntent().getData() : null;
            web.loadUrl(data != null && HOST.equals(data.getHost()) ? data.toString() : START);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == FILE_REQ && fileCb != null) {
            Uri[] r = (res == RESULT_OK && data != null && data.getData() != null) ? new Uri[]{data.getData()} : null;
            fileCb.onReceiveValue(r);
            fileCb = null;
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack(); else super.onBackPressed();
    }

    /** Called from the page: AndroidBridge.savePdf(base64, name, open) / printPdf(base64, name). */
    class Bridge {
        @JavascriptInterface
        public void savePdf(String b64, String name, boolean open) {
            final byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            runOnUiThread(() -> {
                try {
                    Uri uri = save(bytes, safe(name), "application/pdf");
                    Toast.makeText(MainActivity.this, "Saved to Downloads: " + safe(name), Toast.LENGTH_LONG).show();
                    if (open && uri != null) openFile(uri, "application/pdf");
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Could not save PDF: " + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void saveFile(String b64, String name, String mime, boolean open) {
            final byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            final String n = name == null ? "file" : name.replaceAll("[^A-Za-z0-9._-]", "_");
            final String m = mime == null ? "application/octet-stream" : mime;
            runOnUiThread(() -> {
                try {
                    Uri uri = save(bytes, n, m);
                    Toast.makeText(MainActivity.this, "Saved to Downloads: " + n, Toast.LENGTH_LONG).show();
                    if (open && uri != null) openFile(uri, m);
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Could not save: " + e.getMessage(), Toast.LENGTH_LONG).show();
                }
            });
        }

        /** Open a page in the phone's browser (Google sign-in is blocked inside WebViews). */
        @JavascriptInterface
        public void openExternal(String url) {
            final Uri u = Uri.parse(url);
            if (!"https".equals(u.getScheme())) return;
            runOnUiThread(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { /* no browser */ } });
        }

        @JavascriptInterface
        public void printPdf(String b64, String name) {
            final byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
            final String job = safe(name);
            runOnUiThread(() -> {
                PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                pm.print(job, new PdfAdapter(bytes, job), new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            });
        }
    }

    static String safe(String n) {
        String s = n == null ? "duty.pdf" : n.replaceAll("[^A-Za-z0-9._-]", "_");
        return s.toLowerCase().endsWith(".pdf") ? s : s + ".pdf";
    }

    Uri save(byte[] bytes, String name, String mime) throws Exception {
        if (Build.VERSION.SDK_INT >= 29) {
            ContentValues v = new ContentValues();
            v.put(MediaStore.Downloads.DISPLAY_NAME, name);
            v.put(MediaStore.Downloads.MIME_TYPE, mime);
            v.put(MediaStore.Downloads.IS_PENDING, 1);
            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
            if (uri == null) throw new Exception("no storage");
            try (OutputStream os = getContentResolver().openOutputStream(uri)) { os.write(bytes); }
            v.clear();
            v.put(MediaStore.Downloads.IS_PENDING, 0);
            getContentResolver().update(uri, v, null, null);
            return uri;
        }
        File dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir != null && !dir.exists()) dir.mkdirs();
        File f = new File(dir, name);
        try (FileOutputStream os = new FileOutputStream(f)) { os.write(bytes); }
        return null;
    }

    void openFile(Uri uri, String mime) {
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, mime);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        try { startActivity(i); } catch (Exception e) { /* no app for this file */ }
    }

    static class PdfAdapter extends PrintDocumentAdapter {
        final byte[] bytes; final String name;
        PdfAdapter(byte[] b, String n) { bytes = b; name = n; }

        @Override
        public void onLayout(PrintAttributes o, PrintAttributes n, CancellationSignal c, LayoutResultCallback cb, Bundle extras) {
            if (c.isCanceled()) { cb.onLayoutCancelled(); return; }
            cb.onLayoutFinished(new PrintDocumentInfo.Builder(name).setContentType(PrintDocumentInfo.CONTENT_TYPE_DOCUMENT).build(), true);
        }

        @Override
        public void onWrite(PageRange[] pages, ParcelFileDescriptor dest, CancellationSignal c, WriteResultCallback cb) {
            try (FileOutputStream os = new FileOutputStream(dest.getFileDescriptor())) {
                os.write(bytes);
                cb.onWriteFinished(new PageRange[]{PageRange.ALL_PAGES});
            } catch (Exception e) {
                cb.onWriteFailed(e.getMessage());
            }
        }
    }
}
