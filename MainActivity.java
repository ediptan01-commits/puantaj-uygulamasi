package com.ediptan.kurumsalpuantaj;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.AlertDialog;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Build;
import android.print.PrintManager;
import android.webkit.*;
import android.widget.FrameLayout;
import android.view.Gravity;
import android.view.View;
import com.google.android.gms.ads.*;
import com.google.android.gms.ads.interstitial.*;
import com.google.android.ump.*;

import android.widget.Toast;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Calendar;
import java.util.Collections;
import java.util.Locale;
import com.android.billingclient.api.*;
import com.google.android.play.core.appupdate.AppUpdateInfo;
import com.google.android.play.core.appupdate.AppUpdateManager;
import com.google.android.play.core.appupdate.AppUpdateManagerFactory;
import com.google.android.play.core.appupdate.AppUpdateOptions;
import com.google.android.play.core.install.model.AppUpdateType;
import com.google.android.play.core.install.model.UpdateAvailability;

/** Offline WebView host with Google Play subscription billing. */
public class MainActivity extends Activity {
    private static final String PRODUCT_ID = "puantaj_pro";
    private static final String MONTHLY_PLAN = "aylik";
    private static final String YEARLY_PLAN = "yillik-v2";
    // Google-provided TEST ad units for the first internal-test release.
    // Live banner: ca-app-pub-5866785474078079/3864793547
    // Live interstitial: ca-app-pub-5866785474078079/4543450391
    private static final String BANNER_AD = "ca-app-pub-5866785474078079/3864793547";
    private static final String FULL_AD = "ca-app-pub-5866785474078079/4543450391";
    private BillingClient billingClient;
    private ConsentInformation consentInformation;
    private boolean adsInitialized = false;
    private boolean bannerLoaded = false;
    private AdView bannerAd;
    private FrameLayout bannerSlot;
    private InterstitialAd fullAd;
    private volatile boolean entitlementKnown = false;
    private volatile boolean pro = true;
    private int actionCount = 0;
    private long lastFullAd = 0L;
    // Uygulama içi güncelleme (Google Play): yeni sürüm varsa pencereyle bildirilir
    private static final int UPDATE_REQUEST = 7301;
    private AppUpdateManager updateManager;
    // Reklam durumu (ayarlarda gösterilir) ve yeniden deneme
    private boolean fullLoading = false;
    private int fullFailures = 0;
    private int bannerFailures = 0;
    private String bannerState = "başlatılmadı";
    private String fullState = "başlatılmadı";
    private final android.os.Handler adHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    private WebView webView;
    private WebView printView;
    private FrameLayout root;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingBytes;
    private String pendingName;
    private static final int OPEN_FILE = 21, SAVE_FILE = 22;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        root = new FrameLayout(this);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                    | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                root.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            } else root.setPadding(insets.getSystemWindowInsetLeft(),insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(),insets.getSystemWindowInsetBottom());
            return insets;
        });
        setupWebView();
        setupBilling();
        setupAds();
        checkForUpdate();
        if (Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::handleBack);
    }

    @Override protected void onResume() {
        super.onResume(); queryEntitlement();
        try { scheduleReminder(this); } catch (Exception ignored) { } // izin ayarından dönünce tam saatli alarma geç
        if (bannerAd != null) bannerAd.resume();
        resumeUpdateIfNeeded();
    }

    /** Play'de daha yeni sürüm varsa günde en fazla bir kez pencere gösterir. Play dışı kurulumda sessizce geçer. */
    private void checkForUpdate() {
        try {
            updateManager = AppUpdateManagerFactory.create(this);
            updateManager.getAppUpdateInfo().addOnSuccessListener(info -> {
                if (info.updateAvailability() != UpdateAvailability.UPDATE_AVAILABLE) return;
                SharedPreferences p = getSharedPreferences("puantaj_update", MODE_PRIVATE);
                long now = System.currentTimeMillis();
                if (now - p.getLong("lastPrompt", 0) < 24L * 60 * 60 * 1000) return;
                p.edit().putLong("lastPrompt", now).apply();
                if (isFinishing()) return;
                new AlertDialog.Builder(this)
                    .setTitle("Yeni sürüm hazır")
                    .setMessage("Puantaj'ın yeni sürümü Google Play'de yayınlandı. Yeni özellikler ve düzeltmeler için şimdi güncelleyin. Verileriniz korunur.")
                    .setPositiveButton("Güncelle", (d, w) -> startUpdate(info))
                    .setNegativeButton("Sonra", null)
                    .show();
            }).addOnFailureListener(e -> { });
        } catch (Exception ignored) { }
    }
    private void startUpdate(AppUpdateInfo info) {
        try {
            if (info.isUpdateTypeAllowed(AppUpdateType.IMMEDIATE)) {
                updateManager.startUpdateFlowForResult(info, this,
                    AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(), UPDATE_REQUEST);
                return;
            }
        } catch (Exception ignored) { }
        openStorePage();
    }
    private void openStorePage() {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + getPackageName()))); }
        catch (Exception e) {
            try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + getPackageName()))); }
            catch (Exception ignored) { }
        }
    }
    /** Tam ekran güncelleme yarıda kaldıysa (uygulama arka plana alındıysa) kaldığı yerden sürdürür. */
    private void resumeUpdateIfNeeded() {
        if (updateManager == null) return;
        try {
            updateManager.getAppUpdateInfo().addOnSuccessListener(info -> {
                if (info.updateAvailability() == UpdateAvailability.DEVELOPER_TRIGGERED_UPDATE_IN_PROGRESS) {
                    try {
                        updateManager.startUpdateFlowForResult(info, this,
                            AppUpdateOptions.newBuilder(AppUpdateType.IMMEDIATE).build(), UPDATE_REQUEST);
                    } catch (Exception ignored) { }
                }
            }).addOnFailureListener(e -> { });
        } catch (Exception ignored) { }
    }
    @Override protected void onPause() {
        if (bannerAd != null) bannerAd.pause();
        super.onPause();
    }

    private void setupWebView() {
        webView = new WebView(this);
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(true);
        webView.getSettings().setAllowContentAccess(true);
        webView.addJavascriptInterface(new NativeFiles(), "PuantajNative");
        webView.addJavascriptInterface(new PlayBillingBridge(), "PlayBilling");
        webView.addJavascriptInterface(new AdBridge(), "PuantajAds");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                // Some document providers label JSON as text/plain or octet-stream.
                intent.setType("*/*");
                try { startActivityForResult(intent, OPEN_FILE); }
                catch (Exception error) { fileCallback.onReceiveValue(null); fileCallback=null; notice("Dosya seçici açılamadı."); }
                return true;
            }
            @Override public boolean onJsAlert(WebView view,String url,String message,JsResult result) {
                new AlertDialog.Builder(MainActivity.this).setMessage(message).setPositiveButton("Tamam",(d,w)->result.confirm()).setOnCancelListener(d->result.cancel()).show();
                return true;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view,String url) { queryEntitlement(); }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                String url=request.getUrl().toString();
                if (url.startsWith("file:///android_asset/") && !url.contains("..")) return false;
                notice("Bu bağlantı uygulama içinde açılamıyor."); return true;
            }
            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                root.removeView(view); view.destroy(); setupWebView();
                notice("Ekran yeniden açıldı; kaydedilmiş verileriniz korunuyor."); return true;
            }
        });
        root.addView(webView, new FrameLayout.LayoutParams(-1,-1));
        webView.loadUrl("file:///android_asset/index.html");
    }

private void setupBilling() {
          billingClient = BillingClient.newBuilder(this)
              .setListener((result, purchases) -> {
                  if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null)
                      for (Purchase purchase : purchases) handlePurchase(purchase);
                  else if (result.getResponseCode() != BillingClient.BillingResponseCode.USER_CANCELED)
                      runJs("window.onProBillingError && window.onProBillingError(" + result.getResponseCode() + ")");
              })
              .enableAutoServiceReconnection()
              .enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
              .build();
          billingClient.startConnection(new BillingClientStateListener() {
              public void onBillingSetupFinished(BillingResult result) { if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) queryEntitlement(); }
              public void onBillingServiceDisconnected() { }
          });
      }
      private void runJs(String script) { runOnUiThread(() -> { if (webView != null) webView.evaluateJavascript(script, null); }); }
      private void queryEntitlement() {
          if (billingClient == null || !billingClient.isReady()) return;
          billingClient.queryPurchasesAsync(QueryPurchasesParams.newBuilder().setProductType(BillingClient.ProductType.SUBS).build(), (result, purchases) -> {
              if (result.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
              boolean active = false;
              for (Purchase purchase : purchases) {
                  if (purchase.getProducts().contains(PRODUCT_ID) && purchase.getPurchaseState() == Purchase.PurchaseState.PURCHASED) { active = true; handlePurchase(purchase); }
              }
              pro = active;
              entitlementKnown = true;
              runOnUiThread(this::updateAdState);
              runJs("window.onProEntitlementChanged && window.onProEntitlementChanged(" + active + ")");
          });
      }
      private void handlePurchase(Purchase purchase) {
          if (!purchase.getProducts().contains(PRODUCT_ID) || purchase.getPurchaseState() != Purchase.PurchaseState.PURCHASED) return;
          pro = true;
          entitlementKnown = true;
          runOnUiThread(this::updateAdState);
          if (purchase.isAcknowledged()) { runJs("window.onProEntitlementChanged && window.onProEntitlementChanged(true)"); return; }
          billingClient.acknowledgePurchase(AcknowledgePurchaseParams.newBuilder().setPurchaseToken(purchase.getPurchaseToken()).build(), result -> {
              if (result.getResponseCode() == BillingClient.BillingResponseCode.OK) runJs("window.onProEntitlementChanged && window.onProEntitlementChanged(true)");
          });
      }
      private final class PlayBillingBridge {
          @JavascriptInterface public void showPrivacyOptions() {
              runOnUiThread(() -> {
                  if (consentInformation != null
                      && consentInformation.getPrivacyOptionsRequirementStatus()
                        == ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED) {
                      UserMessagingPlatform.showPrivacyOptionsForm(MainActivity.this,
                          error -> { if (consentInformation.canRequestAds()) initializeAdsIfAllowed(); });
                  } else notice("Bu hesap için ek reklam gizlilik seçeneği gerekmiyor.");
              });
          }
          @JavascriptInterface public void isPro() { runOnUiThread(() -> queryEntitlement()); }
          @JavascriptInterface public void restorePurchases() { runOnUiThread(() -> queryEntitlement()); }
          // A subscription query must not run before the Play Billing connection is ready.
          private void withBillingReady(Runnable ready, Runnable failed, int retries) {
              if (billingClient == null) { failed.run(); return; }
              if (billingClient.isReady()) { ready.run(); return; }
              if (retries <= 0) { failed.run(); return; }
              new android.os.Handler(android.os.Looper.getMainLooper())
                  .postDelayed(() -> withBillingReady(ready, failed, retries - 1), 500);
          }

          @JavascriptInterface public void loadProPrices(int request) {
              runOnUiThread(() -> withBillingReady(() -> {
                  QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
                      .setProductId(PRODUCT_ID).setProductType(BillingClient.ProductType.SUBS).build();
                  billingClient.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder()
                      .setProductList(Collections.singletonList(product)).build(), (result, details) -> {
                          String monthly = null;
                          String yearly = null;
                          if (result.getResponseCode() == BillingClient.BillingResponseCode.OK
                                  && details.getProductDetailsList() != null) {
                              for (ProductDetails detail : details.getProductDetailsList()) {
                                  if (PRODUCT_ID.equals(detail.getProductId())) {
                                      monthly = recurringPrice(detail, MONTHLY_PLAN, "P1M");
                                      yearly = recurringPrice(detail, YEARLY_PLAN, "P1Y");
                                  }
                              }
                          }
                          sendProPrices(request, monthly, yearly);
                      });
              }, () -> sendProPrices(request, null, null), 20));
          }

          private ProductDetails.SubscriptionOfferDetails basePlanOffer(ProductDetails detail, String plan) {
              if (detail.getSubscriptionOfferDetails() == null) return null;
              for (ProductDetails.SubscriptionOfferDetails offer : detail.getSubscriptionOfferDetails()) {
                  if (plan.equals(offer.getBasePlanId()) && offer.getOfferId() == null) return offer;
              }
              return null;
          }

          private String recurringPrice(ProductDetails detail, String plan, String period) {
              ProductDetails.SubscriptionOfferDetails offer = basePlanOffer(detail, plan);
              if (offer == null) return null;
              for (ProductDetails.PricingPhase phase : offer.getPricingPhases().getPricingPhaseList()) {
                  if (period.equals(phase.getBillingPeriod())
                          && phase.getRecurrenceMode() == ProductDetails.RecurrenceMode.INFINITE_RECURRING) {
                      return phase.getFormattedPrice();
                  }
              }
              return null;
          }

          private void sendProPrices(int request, String monthly, String yearly) {
              runJs("window.onProPrices && window.onProPrices(" + request + ","
                  + (monthly == null ? "null" : org.json.JSONObject.quote(monthly)) + ","
                  + (yearly == null ? "null" : org.json.JSONObject.quote(yearly)) + ")");
          }

          @JavascriptInterface public void buyPro(String plan) {
              if (!MONTHLY_PLAN.equals(plan) && !"yillik".equals(plan)) return;
              String basePlanId = MONTHLY_PLAN.equals(plan) ? MONTHLY_PLAN : YEARLY_PLAN;
              String billingPeriod = MONTHLY_PLAN.equals(plan) ? "P1M" : "P1Y";
              runOnUiThread(() -> withBillingReady(() -> {
                  QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
                      .setProductId(PRODUCT_ID).setProductType(BillingClient.ProductType.SUBS).build();
                  billingClient.queryProductDetailsAsync(QueryProductDetailsParams.newBuilder()
                      .setProductList(Collections.singletonList(product)).build(), (result, details) -> {
                          if (result.getResponseCode() != BillingClient.BillingResponseCode.OK
                                  || details.getProductDetailsList() == null || details.getProductDetailsList().isEmpty()) {
                              runJs("window.onProBillingError && window.onProBillingError(" + result.getResponseCode() + ")");
                              return;
                          }
                          ProductDetails detail = details.getProductDetailsList().get(0);
                          ProductDetails.SubscriptionOfferDetails selected = basePlanOffer(detail, basePlanId);
                          if (selected == null || recurringPrice(detail, basePlanId, billingPeriod) == null) {
                              runJs("window.onProBillingError && window.onProBillingError('PLAN_UNAVAILABLE')");
                              return;
                          }
                          runOnUiThread(() -> {
                              BillingFlowParams flow = BillingFlowParams.newBuilder()
                                  .setProductDetailsParamsList(Collections.singletonList(
                                      BillingFlowParams.ProductDetailsParams.newBuilder()
                                          .setProductDetails(detail).setOfferToken(selected.getOfferToken()).build()))
                                  .build();
                              BillingResult launched = billingClient.launchBillingFlow(MainActivity.this, flow);
                              if (launched.getResponseCode() != BillingClient.BillingResponseCode.OK
                                      && launched.getResponseCode() != BillingClient.BillingResponseCode.USER_CANCELED)
                                  runJs("window.onProBillingError && window.onProBillingError("
                                      + launched.getResponseCode() + ")");
                          });
                      });
              }, () -> runJs("window.onProBillingError && window.onProBillingError('BILLING_NOT_READY')"), 20));
          }
      }
    private final class AdBridge {
        @JavascriptInterface public void completedPuantajAction() {
            runOnUiThread(() -> {
                if (!entitlementKnown || pro) return;
                actionCount++;
                if (actionCount < 5 || fullAd == null ||
                    android.os.SystemClock.elapsedRealtime() - lastFullAd < 180000L) return;
                actionCount = 0;
                lastFullAd = android.os.SystemClock.elapsedRealtime();
                InterstitialAd current = fullAd;
                fullAd = null;
                fullState = "gösterildi";
                current.setFullScreenContentCallback(new FullScreenContentCallback() {
                    @Override public void onAdDismissedFullScreenContent() { requestFullAd(); }
                    @Override public void onAdFailedToShowFullScreenContent(AdError error) { requestFullAd(); }
                });
                current.show(MainActivity.this);
            });
        }
        @JavascriptInterface public String adStatus() {
            try {
                org.json.JSONObject o = new org.json.JSONObject();
                o.put("entitlementKnown", entitlementKnown);
                o.put("pro", pro);
                o.put("canRequestAds", consentInformation != null && consentInformation.canRequestAds());
                o.put("initialized", adsInitialized);
                o.put("banner", bannerState);
                o.put("full", fullState);
                o.put("actions", actionCount);
                long wait = lastFullAd == 0 ? 0 : 180000L - (android.os.SystemClock.elapsedRealtime() - lastFullAd);
                o.put("cooldownSec", Math.max(0, wait / 1000));
                return o.toString();
            } catch (Exception error) { return "{}"; }
        }
    }
    private void setupAds() {
        bannerSlot = new FrameLayout(this);
        bannerSlot.setVisibility(View.GONE);
        root.addView(bannerSlot, new FrameLayout.LayoutParams(-1, -2, Gravity.BOTTOM));
        consentInformation = UserMessagingPlatform.getConsentInformation(this);
        ConsentRequestParameters params = new ConsentRequestParameters.Builder().build();
        consentInformation.requestConsentInfoUpdate(this, params,
            () -> UserMessagingPlatform.loadAndShowConsentFormIfRequired(this,
                error -> initializeAdsIfAllowed()),
            error -> initializeAdsIfAllowed());
        // Prior-session consent can be used once the update request has started.
        initializeAdsIfAllowed();
    }
    private void initializeAdsIfAllowed() {
        if (adsInitialized || consentInformation == null || !consentInformation.canRequestAds()) return;
        adsInitialized = true;
        MobileAds.initialize(this, status -> runOnUiThread(() -> {
            if (bannerAd != null) return;
            bannerAd = new AdView(this);
            bannerAd.setAdUnitId(BANNER_AD);
            bannerAd.setAdSize(AdSize.BANNER);
            bannerAd.setAdListener(new AdListener() {
                @Override public void onAdLoaded() {
                    bannerLoaded = true;
                    bannerFailures = 0;
                    bannerState = "yüklendi";
                    updateAdState();
                }
                @Override public void onAdFailedToLoad(LoadAdError error) {
                    bannerLoaded = false;
                    bannerSlot.setVisibility(View.GONE);
                    setBottomSpace(0);
                    bannerState = "hata " + error.getCode() + " (" + error.getMessage() + ")";
                    // Tek bir hata yüzünden oturum boyunca banner kaybolmasın: artan aralıkla yeniden dene
                    long delay = Math.min(30000L << Math.min(bannerFailures++, 4), 600000L);
                    adHandler.postDelayed(() -> { if (!bannerLoaded) updateAdState(); }, delay);
                }
            });
            bannerSlot.addView(bannerAd,
                new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER_HORIZONTAL));
            // Do not load any ad until Play Billing has confirmed this account is free.
            updateAdState();
            requestFullAd();
        }));
    }
    private void requestFullAd() {
        if (!adsInitialized || !entitlementKnown || pro || consentInformation == null ||
                !consentInformation.canRequestAds() || fullAd != null || fullLoading) return;
        fullLoading = true;
        fullState = "yükleniyor";
        InterstitialAd.load(this, FULL_AD, new AdRequest.Builder().build(),
            new InterstitialAdLoadCallback() {
                @Override public void onAdLoaded(InterstitialAd ad) {
                    fullLoading = false;
                    fullFailures = 0;
                    if (!entitlementKnown || pro) { fullState = "PRO: gösterilmez"; return; }
                    fullAd = ad;
                    fullState = "hazır";
                }
                @Override public void onAdFailedToLoad(LoadAdError error) {
                    fullLoading = false;
                    fullAd = null;
                    fullState = "hata " + error.getCode() + " (" + error.getMessage() + ")";
                    // Önceden tek hatadan sonra bir daha denenmiyordu; artık 30 sn'den 10 dk'ya kadar artan aralıkla denenir
                    long delay = Math.min(30000L << Math.min(fullFailures++, 4), 600000L);
                    adHandler.postDelayed(MainActivity.this::requestFullAd, delay);
                }
            });
    }
    private void setBottomSpace(int pixels) {
        if (webView == null) return;
        FrameLayout.LayoutParams p = (FrameLayout.LayoutParams) webView.getLayoutParams();
        p.bottomMargin = pixels;
        webView.setLayoutParams(p);
    }
    private void updateAdState() {
        boolean allow = entitlementKnown && !pro && consentInformation != null
            && consentInformation.canRequestAds();
        if (bannerSlot == null) return;
        if (!allow) {
            bannerSlot.setVisibility(View.GONE);
            setBottomSpace(0);
            fullAd = null;
            actionCount = 0;
            return;
        }
        if (!adsInitialized) { initializeAdsIfAllowed(); return; }
        // Geçiş reklamı banner'dan bağımsız yüklenir (banner yüklenemese de çıkabilsin)
        if (fullAd == null) requestFullAd();
        if (bannerAd == null) return;
        if (!bannerLoaded) {
            bannerAd.loadAd(new AdRequest.Builder().build());
            return;
        }
        bannerSlot.setVisibility(View.VISIBLE);
        setBottomSpace((int)(50 * getResources().getDisplayMetrics().density + 0.5f));
    }
    private final class NativeFiles {
        @JavascriptInterface public void saveText(String name,String mime,String text) {
            startSave(name, mime, text == null ? new byte[0] : text.getBytes(StandardCharsets.UTF_8));
        }
        @JavascriptInterface public void saveBase64(String name,String mime,String base64) {
            byte[] bytes;
            try { bytes = android.util.Base64.decode(base64 == null ? "" : base64, android.util.Base64.DEFAULT); }
            catch (Exception error) { runOnUiThread(() -> notice("Dosya hazırlanamadı.")); return; }
            startSave(name, mime, bytes);
        }
        @JavascriptInterface public void shareText(String title, String text) {
            runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("text/plain");
                    send.putExtra(Intent.EXTRA_SUBJECT, title == null ? "Puantaj" : title);
                    send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                    startActivity(Intent.createChooser(send, "Paylaş"));
                } catch (Exception error) { notice("Paylaşma ekranı açılamadı."); }
            });
        }
        @JavascriptInterface public void setDailyReminder(boolean enabled, int hour, int minute) {
            runOnUiThread(() -> {
                try {
                    reminderPrefs(MainActivity.this).edit().putBoolean("enabled", enabled)
                        .putInt("hour", Math.max(0, Math.min(23, hour))).putInt("minute", Math.max(0, Math.min(59, minute))).apply();
                    scheduleReminder(MainActivity.this);
                    if (enabled && Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFY_PERMISSION);
                    else if (enabled && !notificationsAllowed(MainActivity.this)) {
                        notice("Bildirimler kapalı. Açılan ekrandan Puantaj bildirimlerini açın.");
                        openNotificationSettings();
                        return;
                    }
                    else if (enabled && askExactAlarmIfNeeded()) return;
                    notice(enabled ? "Günlük hatırlatma açıldı." : "Günlük hatırlatma kapatıldı.");
                } catch (Exception error) { notice("Hatırlatma ayarlanamadı."); }
            });
        }
        @JavascriptInterface public String reminderStatus() {
            try {
                SharedPreferences p = reminderPrefs(MainActivity.this);
                AlarmManager alarms = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
                org.json.JSONObject o = new org.json.JSONObject();
                o.put("enabled", p.getBoolean("enabled", false));
                o.put("hour", p.getInt("hour", 18));
                o.put("minute", p.getInt("minute", 0));
                o.put("exactAllowed", Build.VERSION.SDK_INT < 31 || (alarms != null && alarms.canScheduleExactAlarms()));
                o.put("notificationsAllowed", notificationsAllowed(MainActivity.this)
                    && (Build.VERSION.SDK_INT < 33 || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED));
                o.put("nextAt", p.getLong("nextAt", 0));
                o.put("nextExact", p.getBoolean("nextExact", false));
                o.put("lastFired", p.getLong("lastFired", 0));
                o.put("lastResult", p.getString("lastResult", ""));
                o.put("lastEntry", p.getString("lastEntry", ""));
                o.put("today", todayKey());
                return o.toString();
            } catch (Exception error) { return "{}"; }
        }
        @JavascriptInterface public void testReminder() {
            runOnUiThread(() -> {
                try {
                    if (Build.VERSION.SDK_INT >= 33
                        && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                        requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFY_PERMISSION);
                        notice("Bildirim izni verin, sonra tekrar deneyin. İzin penceresi çıkmazsa telefon ayarlarından açın.");
                        return;
                    }
                    if (!notificationsAllowed(MainActivity.this)) {
                        notice("Bildirimler kapalı. Açılan ekrandan Puantaj bildirimlerini açın.");
                        openNotificationSettings();
                        return;
                    }
                    showReminder(MainActivity.this, "Deneme: hatırlatma bildirimi çalışıyor.");
                } catch (Exception error) { notice("Deneme bildirimi gösterilemedi."); }
            });
        }
        @JavascriptInterface public void markEntryDone(String dateKey) {
            try { reminderPrefs(MainActivity.this).edit().putString("lastEntry", dateKey == null ? "" : dateKey).apply(); }
            catch (Exception ignored) { }
        }
        private void startSave(String name, String mime, byte[] bytes) {
            runOnUiThread(() -> {
                if(pendingBytes != null){ notice("Lütfen açık kaydetme işlemini tamamlayın."); return; }
                pendingBytes=bytes;
                pendingName=name;
                Intent intent=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(mime).putExtra(Intent.EXTRA_TITLE,name.replaceAll("[/\\\\]","_"));
                try { startActivityForResult(intent,SAVE_FILE); }
                catch(Exception error){ pendingBytes=null; pendingName=null; notice("Kaydetme ekranı açılamadı."); }
            });
        }
        @JavascriptInterface public void printHtml(String html) {
            runOnUiThread(() -> {
                if(printView != null){ notice("Yazdırma hazırlanıyor."); return; }
                printView=new WebView(MainActivity.this);
                printView.setWebViewClient(new WebViewClient(){
                    @Override public void onPageFinished(WebView view,String url){
                        try {
                            PrintManager manager=(PrintManager)getSystemService(PRINT_SERVICE);
                            manager.print("Puantaj Raporu",view.createPrintDocumentAdapter("Puantaj Raporu"),null);
                        } catch(Exception error){ notice("Yazdırma ekranı açılamadı."); }
                        printView=null;
                    }
                });
                printView.loadDataWithBaseURL(null,html,"text/html","UTF-8",null);
            });
        }
    }

    @Override protected void onActivityResult(int request,int result,Intent intent) {
        super.onActivityResult(request,result,intent);
        if(request==OPEN_FILE && fileCallback!=null){
            fileCallback.onReceiveValue(result==RESULT_OK && intent!=null && intent.getData()!=null
                ? new Uri[]{intent.getData()} : null);
            fileCallback=null;
        }
        if(request==SAVE_FILE){
            byte[] bytes=pendingBytes; pendingBytes=null;
            String savedName=pendingName; pendingName=null;
            if(result!=RESULT_OK || intent==null || intent.getData()==null){ notice("Kaydetme iptal edildi."); return; }
            if(bytes==null){ notice("Kaydetme kesildi. Lütfen yeniden deneyin."); return; }
            try(OutputStream stream=getContentResolver().openOutputStream(intent.getData())){
                if(stream==null) throw new java.io.IOException();
                stream.write(bytes);
                notice("Dosya kaydedildi.");
                runJs("window.onNativeFileSaved && window.onNativeFileSaved(" + org.json.JSONObject.quote(savedName == null ? "" : savedName) + ")");
            } catch(Exception error){ notice("Dosya kaydedilemedi. Lütfen tekrar deneyin."); }
        }
    }

    @Override public void onRequestPermissionsResult(int request, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(request, permissions, results);
        if (request == NOTIFY_PERMISSION && reminderPrefs(this).getBoolean("enabled", false)) askExactAlarmIfNeeded();
    }

    /** Android 12+: tam saatli hatırlatma için "Alarmlar ve hatırlatıcılar" izni. Ayar ekranı açıldıysa true. */
    boolean askExactAlarmIfNeeded() {
        if (Build.VERSION.SDK_INT < 31) return false;
        AlarmManager alarms = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
        if (alarms == null || alarms.canScheduleExactAlarms()) return false;
        try {
            notice("Bildirimin tam saatinde gelmesi için açılan ekranda Puantaj'a izin verin.");
            startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                android.net.Uri.parse("package:" + getPackageName())));
            return true;
        } catch (Exception ignored) { return false; }
    }

    private void notice(String message){ Toast.makeText(this,message,Toast.LENGTH_LONG).show(); }
    private void handleBack(){
        webView.evaluateJavascript("(function(){var ms=Array.from(document.querySelectorAll('.modal.show'));if(ms.length){ms[ms.length-1].classList.remove('show');return true;}var t=document.getElementById('teamDetail');if(t&&t.style.display==='block'){closeTeam();return true;}var r=document.getElementById('reportsScreen');if(r&&r.style.display==='block'){closeReports();return true;}if(!location.pathname.endsWith('/index.html')){location.href='index.html';return true;}return false;})()", value -> {if("false".equals(value))finish();});
    }
    @Override public void onBackPressed(){handleBack();}
    @Override protected void onDestroy(){
        if(fileCallback!=null){fileCallback.onReceiveValue(null);fileCallback=null;}
        if(billingClient!=null) billingClient.endConnection();
        if(bannerAd!=null) { bannerAd.destroy(); bannerAd=null; }
        if(webView!=null){root.removeView(webView);webView.destroy();}
        super.onDestroy();
    }

    /* ---------- Günlük hatırlatma ---------- */
    private static final int NOTIFY_PERMISSION = 7301;
    private static final String REMINDER_CHANNEL = "puantaj_reminder";

    static SharedPreferences reminderPrefs(Context context) {
        return context.getSharedPreferences("puantaj_reminder", Context.MODE_PRIVATE);
    }

    static String todayKey() {
        Calendar c = Calendar.getInstance();
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static PendingIntent reminderIntent(Context context) {
        Intent intent = new Intent(context, ReminderReceiver.class).setAction("com.ediptan.kurumsalpuantaj.REMINDER");
        return PendingIntent.getBroadcast(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Ayar açıksa her gün seçilen saatte (yaklaşık) alarm kurar; kapalıysa kaldırır. Tam zamanlı alarm izni gerekmez. */
    static boolean notificationsAllowed(Context context) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null || !manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = manager.getNotificationChannel(REMINDER_CHANNEL);
            if (channel != null && channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    void openNotificationSettings() {
        try {
            Intent intent;
            if (Build.VERSION.SDK_INT >= 26) {
                intent = new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                    .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
            } else {
                intent = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    android.net.Uri.parse("package:" + getPackageName()));
            }
            startActivity(intent);
        } catch (Exception ignored) { }
    }

    static void scheduleReminder(Context context) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        PendingIntent pi = reminderIntent(context);
        alarms.cancel(pi);
        SharedPreferences prefs = reminderPrefs(context);
        if (!prefs.getBoolean("enabled", false)) { prefs.edit().putLong("nextAt", 0).apply(); return; }
        Calendar next = Calendar.getInstance();
        next.set(Calendar.HOUR_OF_DAY, prefs.getInt("hour", 18));
        next.set(Calendar.MINUTE, prefs.getInt("minute", 0));
        next.set(Calendar.SECOND, 0);
        next.set(Calendar.MILLISECOND, 0);
        if (next.getTimeInMillis() <= System.currentTimeMillis()) next.add(Calendar.DAY_OF_MONTH, 1);
        // Tek seferlik alarm; çaldığında ertesi gün için yeniden kurulur. İzin varsa tam saatinde çalar,
        // yoksa telefon pil tasarrufu için erteleyebilir (uygulama açılınca gelme sorunu).
        boolean exact = Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms();
        try {
            if (exact) alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pi);
            else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pi);
        } catch (SecurityException e) {
            exact = false;
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next.getTimeInMillis(), pi);
        }
        prefs.edit().putLong("nextAt", next.getTimeInMillis()).putBoolean("nextExact", exact).apply();
    }

    /** Bildirimi gösterir; gösterilemediyse nedenini döner (null: gösterildi). */
    static String showReminder(Context context, String text) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return "bildirim servisi yok";
        if (Build.VERSION.SDK_INT >= 33
            && context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return "bildirim izni yok";
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(REMINDER_CHANNEL, "Günlük puantaj hatırlatması", NotificationManager.IMPORTANCE_DEFAULT);
            manager.createNotificationChannel(channel);
        }
        Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent content = PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        android.app.Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new android.app.Notification.Builder(context, REMINDER_CHANNEL)
            : new android.app.Notification.Builder(context);
        builder.setSmallIcon(android.R.drawable.ic_popup_reminder)
            .setContentTitle("Puantaj")
            .setContentText(text)
            .setStyle(new android.app.Notification.BigTextStyle().bigText(text))
            .setContentIntent(content)
            .setAutoCancel(true);
        manager.notify(73, builder.build());
        return notificationsAllowed(context) ? null : "bildirimler kapalı";
    }

    /** Hatırlatma alarmı ve telefon yeniden başladığında alarmı yeniden kurma. */
    public static class ReminderReceiver extends BroadcastReceiver {
        @Override public void onReceive(Context context, Intent intent) {
            try {
                String action = intent == null ? null : intent.getAction();
                if (Intent.ACTION_BOOT_COMPLETED.equals(action) || "android.intent.action.MY_PACKAGE_REPLACED".equals(action)
                    || "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action)) {
                    scheduleReminder(context);
                    return;
                }
                SharedPreferences prefs = reminderPrefs(context);
                String result;
                if (!prefs.getBoolean("enabled", false)) result = "hatırlatma kapalı";
                else {
                    scheduleReminder(context); // yarın için
                    if (todayKey().equals(prefs.getString("lastEntry", ""))) result = "bugün kayıt girildiği için atlandı";
                    else {
                        String error = showReminder(context, "Bugünün puantajını henüz girmediniz.");
                        result = error == null ? "bildirim gösterildi" : "gösterilemedi: " + error;
                    }
                }
                prefs.edit().putLong("lastFired", System.currentTimeMillis()).putString("lastResult", result).apply();
            } catch (Exception error) {
                try { reminderPrefs(context).edit().putLong("lastFired", System.currentTimeMillis())
                    .putString("lastResult", "hata: " + error).apply(); } catch (Exception ignored) { }
            }
        }
    }
}
