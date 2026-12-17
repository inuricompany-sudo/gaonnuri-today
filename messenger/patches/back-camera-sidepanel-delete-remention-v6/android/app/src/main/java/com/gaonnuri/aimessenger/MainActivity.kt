package com.gaonnuri.aimessenger

import android.app.Activity
import android.app.AlertDialog
import android.widget.EditText
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlin.concurrent.thread

/**
 * 가온누리 AI 메신저 네이티브 껍데기.
 *
 * 웹앱/PWA는 폰에 설치된 앱 여부와 버전을 알 수 없으므로,
 * 메신저 웹 화면을 WebView로 감싸고 JS 브리지(window.GaonnuriNative)로
 *  1) 설치된 앱 버전 조회(PackageManager)
 *  2) 여러 APK 일괄 다운로드 + PackageInstaller 설치
 *  3) 본인 이름 1회 지정·잠금(SharedPreferences) — WebView 캐시가
 *     초기화돼도 작성자 이름이 다른 사람으로 바뀌지 않게 강제한다
 * 를 제공한다. 화면 자체는 기존 웹 메신저를 그대로 쓴다(기능 누락 방지).
 */
class MainActivity : Activity() {

    private lateinit var web: WebView
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    private var cameraUri: Uri? = null   // 카메라 촬영 결과를 받을 FileProvider URI
    private var identityAsked = false  // 이번 실행에서 이름 지정을 이미 물었는지

    private fun identityPrefs() = getSharedPreferences(PREFS_IDENTITY, Context.MODE_PRIVATE)
    fun lockedName(): String = identityPrefs().getString(KEY_LOCKED_NAME, "") ?: ""

    /** 이름을 1회만 잠근다. 이미 잠긴 이름과 다르면 거부(오변경 차단). */
    fun lockName(name: String): Boolean {
        val clean = name.trim().take(20)
        if (clean.isEmpty()) return false
        val cur = lockedName()
        if (cur.isNotEmpty()) return cur == clean
        return identityPrefs().edit()
            .putString(KEY_LOCKED_NAME, clean)
            .putLong(KEY_LOCKED_AT, System.currentTimeMillis())
            .commit()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)

        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.allowFileAccess = false
        web.settings.allowContentAccess = false

        web.addJavascriptInterface(NativeBridge(this) { json -> sendToWeb(json) }, "GaonnuriNative")
        BridgeEvents.listener = { json -> sendToWeb(json) }

        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                super.onPageFinished(view, url)
                if (url != null && Uri.parse(url).host == MESSENGER_HOST) applyIdentityLock(view)
            }

            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                val url = req.url
                // 메신저/스토어 웹(같은 호스트)만 안에서 열고, 나머지는 기본 브라우저로
                if (url.host == MESSENGER_HOST) return false
                return try {
                    startActivity(Intent(Intent.ACTION_VIEW, url))
                    true
                } catch (e: Exception) {
                    true
                }
            }
        }
        web.webChromeClient = object : WebChromeClient() {
            // 메신저 사진 첨부(갤러리/카메라) 기능을 네이티브에서도 그대로 쓰게 한다
            override fun onShowFileChooser(
                view: WebView,
                callback: ValueCallback<Array<Uri>>,
                params: FileChooserParams
            ): Boolean {
                fileCallback?.onReceiveValue(null)
                fileCallback = callback
                cameraUri = null
                /* 카메라 바로찍기(capture): params.createIntent()는 촬영 인텐트를
                   만들지 않아 갤러리만 열리거나 아무것도 안 떴다. 촬영 인텐트에
                   FileProvider 출력 URI를 직접 넣어 카메라 앱이 사진을 쓰게 한다. */
                if (params.isCaptureEnabled) {
                    val capture = cameraCaptureIntent()
                    if (capture != null) {
                        return try {
                            @Suppress("DEPRECATION")
                            startActivityForResult(capture, REQ_CAMERA)
                            true
                        } catch (e: Exception) {
                            cameraUri = null
                            false.also { fileCallback = null }
                        }
                    }
                    /* 촬영 인텐트를 못 만들면 아래 갤러리 선택으로 폴백 */
                }
                val intent = try {
                    params.createIntent()
                } catch (e: Exception) {
                    Intent(Intent.ACTION_GET_CONTENT).apply {
                        type = "image/*"
                        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                }
                return try {
                    @Suppress("DEPRECATION")
                    startActivityForResult(intent, REQ_FILE)
                    true
                } catch (e: Exception) {
                    fileCallback = null
                    false
                }
            }
        }

        cameraUri = savedInstanceState?.getString(KEY_CAMERA_URI)?.let { Uri.parse(it) }
        if (savedInstanceState == null) {
            val locked = lockedName()
            web.loadUrl(if (locked.isEmpty()) MESSENGER_URL
                        else MESSENGER_URL + "?me=" + Uri.encode(locked))
        }
        else web.restoreState(savedInstanceState)
    }

    /**
     * 잠긴 이름이 있으면 웹 localStorage(ai_messenger_name)와 화면의 ME를
     * 그 이름으로 강제하고, 이후 이름 변경 시도(localStorage 쓰기·changeName)를 막는다.
     * 잠긴 이름이 없으면 이번 실행에서 한 번만 본인 이름을 묻는다.
     */
    private fun applyIdentityLock(view: WebView) {
        val locked = lockedName()
        if (locked.isNotEmpty()) {
            val q = JSONObject.quote(locked)
            view.evaluateJavascript(
                """(function(){try{
                  var NAME=$q, KEY='ai_messenger_name';
                  if(!window.__gaonnuriNameLock){
                    window.__gaonnuriNameLock=NAME;
                    var origSet=Storage.prototype.setItem;
                    Storage.prototype.setItem=function(k,v){
                      if(k===KEY) v=window.__gaonnuriNameLock;
                      return origSet.call(this,k,v);
                    };
                    window.changeName=function(){
                      var m='이 기기의 이름은 '+window.__gaonnuriNameLock+'(으)로 잠겨 있어 바꿀 수 없습니다.';
                      if(typeof toast==='function') toast(m,true);
                    };
                  }
                  localStorage.setItem(KEY,NAME);
                  try{ if(typeof ME!=='undefined' && ME!==NAME){ ME=NAME;
                    if(typeof renderChat==='function') renderChat();
                    if(typeof renderDrawer==='function') renderDrawer();
                  }}catch(e){}
                }catch(e){}})()""", null)
            return
        }
        if (identityAsked) return
        identityAsked = true
        view.evaluateJavascript(
            "(function(){try{return localStorage.getItem('ai_messenger_name')||''}catch(e){return ''}})()"
        ) { raw ->
            val current = try {
                org.json.JSONTokener(raw ?: "\"\"").nextValue()?.toString() ?: ""
            } catch (e: Exception) { "" }
            runOnUiThread { showIdentityDialog(current) }
        }
    }

    private fun showIdentityDialog(current: String) {
        if (isFinishing || lockedName().isNotEmpty()) return
        val input = EditText(this).apply {
            hint = "예: 이예찬"
            setText(current)
            setSelection(text.length)
            setSingleLine(true)
        }
        AlertDialog.Builder(this)
            .setTitle("본인 이름 지정")
            .setMessage("이 기기에서 쓸 이름을 한 번만 지정합니다. 저장하면 잠겨서 " +
                "캐시가 지워져도 다른 이름으로 바뀌지 않습니다. 본인 이름을 정확히 입력해 주세요.")
            .setView(input)
            .setPositiveButton("저장하고 잠그기") { _, _ ->
                val name = input.text.toString().trim()
                if (name.isEmpty()) {
                    identityAsked = false
                    showIdentityDialog(current)
                } else if (lockName(name)) {
                    // ME까지 확실히 적용되도록 ?me= 로 다시 연다
                    web.loadUrl(MESSENGER_URL + "?me=" + Uri.encode(lockedName()))
                }
            }
            .setNegativeButton("나중에", null)
            .show()
    }

    /** 카메라 앱이 촬영 사진을 쓸 캐시 파일 + FileProvider URI로 촬영 인텐트 구성 */
    private fun cameraCaptureIntent(): Intent? {
        return try {
            val dir = File(cacheDir, "camera").apply { mkdirs() }
            val file = File(dir, "IMG_" + System.currentTimeMillis() + ".jpg")
            val uri = FileProvider.getUriForFile(this, packageName + ".fileprovider", file)
            cameraUri = uri
            Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                putExtra(MediaStore.EXTRA_OUTPUT, uri)
                addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                         Intent.FLAG_GRANT_READ_URI_PERMISSION)
                /* 카메라 앱 패키지에도 쓰기 권한을 명시적으로 넘긴다(기기별 누락 방지) */
                packageManager.queryIntentActivities(this, PackageManager.MATCH_DEFAULT_ONLY)
                    .forEach { grantUriPermission(it.activityInfo.packageName, uri,
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                        Intent.FLAG_GRANT_READ_URI_PERMISSION) }
            }
        } catch (e: Exception) {
            cameraUri = null
            null
        }
    }

    private fun sendToWeb(json: String) {
        runOnUiThread {
            web.evaluateJavascript(
                "window.__gaonnuriNativeEvent && window.__gaonnuriNativeEvent(${JSONObject.quote(json)})",
                null
            )
        }
    }

    @Deprecated("파일 선택 결과 수신")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQ_CAMERA) {
            /* 촬영 결과는 EXTRA_OUTPUT URI에 이미 쓰여 있다. 취소면 null로 닫는다. */
            val uri = cameraUri
            cameraUri = null
            fileCallback?.onReceiveValue(
                if (resultCode == RESULT_OK && uri != null) arrayOf(uri) else null)
            fileCallback = null
            return
        }
        if (requestCode != REQ_FILE) return
        val uris: Array<Uri>? = if (resultCode == RESULT_OK && data != null) {
            val clip = data.clipData
            when {
                clip != null -> Array(clip.itemCount) { clip.getItemAt(it).uri }
                data.data != null -> arrayOf(data.data!!)
                else -> null
            }
        } else null
        fileCallback?.onReceiveValue(uris)
        fileCallback = null
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
        /* 카메라 촬영 중 프로세스가 재시작돼도 결과 URI를 잃지 않게 */
        outState.putString(KEY_CAMERA_URI, cameraUri?.toString())
    }

    @Suppress("DEPRECATION")
    private fun exitApp() { super.onBackPressed() }

    @Deprecated("뒤로가기: 채팅·앱스토어에서는 방선택창으로, 방선택에서만 종료")
    override fun onBackPressed() {
        /* 웹 __gaonnuriHandleBack이 오버레이 닫기/방선택 이동을 처리하면 true.
           방선택창이면 false가 와서 앱을 종료한다. 웹이 아직 안 떴으면 히스토리 폴백. */
        web.evaluateJavascript(
            "(function(){try{return !!(window.__gaonnuriHandleBack&&window.__gaonnuriHandleBack())}catch(e){return false}})()"
        ) { raw ->
            if (raw != "true") exitApp()
        }
    }

    companion object {
        const val MESSENGER_HOST = "inuricompany-sudo.github.io"
        const val MESSENGER_URL = "https://inuricompany-sudo.github.io/gaonnuri-today/messenger/"
        const val REQ_FILE = 1001
        const val REQ_CAMERA = 1002
        const val PREFS_IDENTITY = "gaonnuri_identity"
        const val KEY_LOCKED_NAME = "locked_name"
        const val KEY_LOCKED_AT = "locked_at"
        const val KEY_CAMERA_URI = "camera_uri"
    }
}

/** 설치 상태 수신기가 웹으로 이벤트를 보낼 통로 */
object BridgeEvents {
    @Volatile var listener: ((String) -> Unit)? = null
    fun emit(type: String, message: String, pkg: String = "") {
        val o = JSONObject().put("type", type).put("message", message).put("package", pkg)
        listener?.invoke(o.toString())
    }
}

/** JS 브리지 — 웹 appstore.js의 nativeBridge() 규격과 1:1 대응 */
class NativeBridge(private val activity: Activity, private val emit: (String) -> Unit) {

    @JavascriptInterface
    fun getInstalledApps(jsonPackages: String): String {
        val out = JSONObject()
        val pm = activity.packageManager
        val arr = try { JSONArray(jsonPackages) } catch (e: Exception) { JSONArray() }
        for (i in 0 until arr.length()) {
            val pkg = arr.optString(i)
            val info = JSONObject()
            try {
                val pi = pm.getPackageInfo(pkg, 0)
                val code = if (Build.VERSION.SDK_INT >= 28) pi.longVersionCode
                           else @Suppress("DEPRECATION") pi.versionCode.toLong()
                info.put("installed", true)
                    .put("versionName", pi.versionName ?: "")
                    .put("versionCode", code)
            } catch (e: PackageManager.NameNotFoundException) {
                info.put("installed", false).put("versionName", "").put("versionCode", 0)
            }
            out.put(pkg, info)
        }
        return out.toString()
    }

    @JavascriptInterface
    fun getLockedName(): String {
        val name = (activity as? MainActivity)?.lockedName() ?: ""
        return JSONObject().put("locked", name.isNotEmpty()).put("name", name).toString()
    }

    @JavascriptInterface
    fun lockName(name: String): String {
        val act = activity as? MainActivity
        val ok = act?.lockName(name) ?: false
        return JSONObject().put("ok", ok)
            .put("name", act?.lockedName() ?: "").toString()
    }

    @JavascriptInterface
    fun canInstall(): String =
        if (Build.VERSION.SDK_INT < 26 || activity.packageManager.canRequestPackageInstalls())
            "true" else "false"

    @JavascriptInterface
    fun openInstallSettings() {
        if (Build.VERSION.SDK_INT >= 26) {
            val intent = Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + activity.packageName)
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            activity.startActivity(intent)
        }
    }

    /**
     * 일괄 설치 시작.
     * queue: [{appId,name,package,version,versionCode,url,sha256,size,
     *          storeApi,token,device,fileId}]
     * 비공개 Drive 파일은 인증 없는 직접 다운로드로 받을 수 없어(로그인 HTML이
     * 내려옴) STORE_API action:"download" 청크 중계로 받는다. url은 직접 APK
     * 주소가 있을 때만 fallback으로 쓴다.
     * APK를 모두 내려받아 검증한 뒤 PackageInstaller에 넣는다.
     * Android 10(API 29)+ 에서는 multi-package 세션으로 한 번에 커밋하고,
     * 그 아래에서는 앱마다 세션을 나눠 순차 설치한다.
     * 주의: 일반 앱 권한으로는 무인 설치가 불가능해 시스템 확인 화면이 뜬다.
     *       (기기 소유자/전용 기기 권한이 있을 때만 무인 설치 가능)
     */
    @JavascriptInterface
    fun installApps(jsonQueue: String): String {
        val queue = try { JSONArray(jsonQueue) } catch (e: Exception) { JSONArray() }
        if (queue.length() == 0)
            return JSONObject().put("ok", false).put("message", "설치할 앱이 없습니다.").toString()

        // 브리지는 웹페이지가 호출하므로 패키지명·다운로드 경로를 화이트리스트로 제한
        val items = mutableListOf<JSONObject>()
        for (i in 0 until queue.length()) {
            val it = queue.optJSONObject(i) ?: continue
            val pkg = it.optString("package")
            if (!PKG_RE.matches(pkg) || !(canUseStoreRelay(it) || allowedHost(it.optString("url")))) {
                return JSONObject().put("ok", false)
                    .put("message", "허용되지 않은 설치 요청입니다: $pkg").toString()
            }
            items.add(it)
        }

        thread(name = "batch-install") {
            try {
                val files = items.map { item ->
                    val name = item.optString("name", item.optString("package"))
                    emit(JSONObject().put("type", "progress")
                        .put("message", "$name 내려받는 중…").toString())
                    downloadApk(item)
                }
                installAll(items, files)
            } catch (e: Exception) {
                BridgeEvents.emit("error", "설치 실패: ${e.message}")
            }
        }
        return JSONObject().put("ok", true).put("queued", items.size).toString()
    }

    private fun allowedHost(url: String): Boolean {
        val host = try { URL(url).host.lowercase() } catch (e: Exception) { return false }
        return host == "drive.google.com" || host == "docs.google.com" ||
            host.endsWith(".googleusercontent.com") ||
            host == "github.com" || host == "objects.githubusercontent.com" ||
            host == MainActivity.MESSENGER_HOST
    }

    /** STORE_API 중계를 쓸 수 있는 항목인지 (호스트 고정 + 토큰·파일ID 필수) */
    private fun canUseStoreRelay(item: JSONObject): Boolean {
        val api = item.optString("storeApi")
        val host = try { URL(api).host.lowercase() } catch (e: Exception) { return false }
        return api.startsWith("https://") && host == "script.google.com" &&
            item.optString("token").isNotEmpty() &&
            item.optString("fileId").isNotEmpty() &&
            item.optString("appId").isNotEmpty()
    }

    private fun downloadApk(item: JSONObject): File {
        val pkg = item.optString("package")
        val dest = File(activity.cacheDir, "apk/$pkg.apk")
        dest.parentFile?.mkdirs()
        // 비공개 파일은 중계가 정답이다. 직접 주소(url)는 중계 정보가 없을 때만 쓴다.
        val serverSha = if (canUseStoreRelay(item)) downloadViaStore(item, dest)
                        else { downloadDirect(item.optString("url"), dest); "" }
        verifyApk(item, dest, serverSha)
        return dest
    }

    private fun downloadDirect(url: String, dest: File) {
        val conn = URL(url).openConnection() as HttpURLConnection
        conn.instanceFollowRedirects = true
        conn.connectTimeout = 30_000
        conn.readTimeout = 120_000
        conn.setRequestProperty("User-Agent", "GaonnuriMessenger/1.0")
        conn.inputStream.use { input ->
            FileOutputStream(dest).use { input.copyTo(it, 64 * 1024) }
        }
    }

    /**
     * STORE_API action:"download" 청크 중계로 APK를 조립한다.
     * 규격(최선임 확인): POST text/plain;charset=utf-8
     *   {"action":"download","appId":..,"file_id":..,"token":..,"device":..,"chunk":"0"}
     * 응답 {"ok":true,"b64":"..","sha256":"..","size":..,"more":true/false}
     * more=true면 chunk를 1,2,... 순차 요청한다. 토큰은 로그에 남기지 않는다.
     * @return 서버가 알려 준 sha256 (없으면 "")
     */
    private fun downloadViaStore(item: JSONObject, dest: File): String {
        val name = item.optString("name", item.optString("package"))
        var serverSha = ""
        var totalSize = 0L
        var got = 0L
        var chunk = 0
        FileOutputStream(dest).use { out ->
            while (true) {
                require(chunk <= 200) { "$name: 조각이 너무 많습니다" }
                val body = JSONObject()
                    .put("action", "download")
                    .put("appId", item.optString("appId"))
                    .put("file_id", item.optString("fileId"))
                    .put("token", item.optString("token"))
                    .put("device", item.optString("device"))
                    .put("chunk", chunk.toString())
                val r = postStoreJson(item.optString("storeApi"), body)
                require(r.optBoolean("ok", false)) {
                    "$name: " + r.optString("message", r.optString("error", "내려받기 실패"))
                }
                val bytes = Base64.decode(r.optString("b64"), Base64.DEFAULT)
                require(bytes.isNotEmpty()) { "$name: 받은 파일 조각이 비어 있습니다" }
                out.write(bytes)
                got += bytes.size
                if (r.optString("sha256").isNotEmpty()) serverSha = r.optString("sha256")
                if (r.optLong("size") > 0) totalSize = r.optLong("size")
                if (!r.optBoolean("more", false)) break
                chunk++
            }
        }
        if (totalSize > 0) require(got == totalSize) {
            "$name: 크기가 다릅니다(받은 ${got}B / 서버 ${totalSize}B)"
        }
        return serverSha.lowercase()
    }

    /**
     * Apps Script 웹앱은 POST에 302로 답하고 실제 응답은 리다이렉트 대상에서
     * GET으로 받아야 한다. HttpURLConnection 자동 리다이렉트는 POST 본문을
     * 잃을 수 있어 직접 처리한다: 301/302/303은 GET 전환, 307/308은 재POST.
     */
    private fun postStoreJson(url: String, body: JSONObject): JSONObject {
        var current = url
        var payload: ByteArray? = body.toString().toByteArray(Charsets.UTF_8)
        repeat(6) {
            val conn = URL(current).openConnection() as HttpURLConnection
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 30_000
            conn.readTimeout = 120_000
            conn.setRequestProperty("User-Agent", "GaonnuriMessenger/1.0")
            if (payload != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "text/plain;charset=utf-8")
                conn.outputStream.use { it.write(payload) }
            }
            val code = conn.responseCode
            if (code in intArrayOf(301, 302, 303, 307, 308)) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                require(!loc.isNullOrEmpty()) { "앱스토어 응답 리다이렉트 주소가 없습니다" }
                if (code != 307 && code != 308) payload = null // POST -> GET 전환
                current = URL(URL(current), loc).toString()
                return@repeat
            }
            val text = (if (code in 200..299) conn.inputStream else conn.errorStream)
                ?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
            require(code in 200..299) { "앱스토어 응답 오류 (HTTP $code)" }
            return try { JSONObject(text) } catch (e: Exception) {
                throw IllegalStateException("앱스토어 응답을 해석할 수 없습니다")
            }
        }
        throw IllegalStateException("앱스토어 리다이렉트가 너무 많습니다")
    }

    private fun verifyApk(item: JSONObject, dest: File, serverSha: String) {
        val pkg = item.optString("package")
        // 로그인 HTML 등 APK가 아닌 응답을 설치로 넘기지 않게 매직 바이트 확인
        val head = ByteArray(2)
        dest.inputStream().use { it.read(head) }
        require(head[0] == 'P'.code.toByte() && head[1] == 'K'.code.toByte()) {
            "${item.optString("name", pkg)}: APK 파일이 아닙니다(다운로드 주소 확인 필요)"
        }
        val sha = item.optString("sha256").lowercase().ifEmpty { serverSha }
        if (sha.isNotEmpty()) {
            val digest = MessageDigest.getInstance("SHA-256")
            dest.inputStream().use { input ->
                val buf = ByteArray(64 * 1024)
                while (true) {
                    val n = input.read(buf); if (n < 0) break
                    digest.update(buf, 0, n)
                }
            }
            val actual = digest.digest().joinToString("") { "%02x".format(it) }
            require(actual == sha) { "${item.optString("name", pkg)}: 파일 검증(SHA-256) 실패" }
        }
    }

    private fun installAll(items: List<JSONObject>, files: List<File>) {
        val installer = activity.packageManager.packageInstaller
        val multiPackage = Build.VERSION.SDK_INT >= 29 && items.size > 1
        // multi-package는 부모 세션 커밋 콜백이 1회만 오므로 1건으로 센다.
        // (앱 수만큼 기다리면 done이 오지 않아 버튼이 잠긴다 — 황PM 검수 2026-12-15)
        InstallTracker.begin(if (multiPackage) 1 else items.size)
        if (multiPackage) {
            // multi-package: 자식 세션들을 부모 세션에 묶어 한 번에 커밋
            val parentParams = PackageInstaller.SessionParams(
                PackageInstaller.SessionParams.MODE_FULL_INSTALL
            ).apply { setMultiPackage() }
            val parentId = installer.createSession(parentParams)
            val parent = installer.openSession(parentId)
            items.forEachIndexed { idx, item ->
                val childId = createChildSession(installer, item, files[idx])
                parent.addChildSessionId(childId)
            }
            parent.commit(statusIntent(activity, parentId).intentSender)
            parent.close()
        } else {
            items.forEachIndexed { idx, item ->
                val sessionId = createChildSession(installer, item, files[idx])
                installer.openSession(sessionId).use { session ->
                    session.commit(statusIntent(activity, sessionId).intentSender)
                }
            }
        }
        BridgeEvents.emit("progress", "설치 확인 화면에서 승인해 주세요 (${items.size}개 앱).")
    }

    private fun createChildSession(
        installer: PackageInstaller, item: JSONObject, apk: File
    ): Int {
        val params = PackageInstaller.SessionParams(
            PackageInstaller.SessionParams.MODE_FULL_INSTALL
        ).apply {
            setAppPackageName(item.optString("package"))
            setSize(apk.length())
        }
        val sessionId = installer.createSession(params)
        installer.openSession(sessionId).use { session ->
            apk.inputStream().use { input ->
                session.openWrite("base.apk", 0, apk.length()).use { out ->
                    input.copyTo(out, 64 * 1024)
                    session.fsync(out)
                }
            }
        }
        return sessionId
    }

    private fun statusIntent(context: Context, sessionId: Int): PendingIntent {
        val intent = Intent(context, InstallStatusReceiver::class.java)
            .setAction(ACTION_INSTALL_STATUS)
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or
            if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
        return PendingIntent.getBroadcast(context, sessionId, intent, flags)
    }

    companion object {
        const val ACTION_INSTALL_STATUS = "com.gaonnuri.aimessenger.INSTALL_STATUS"
        val PKG_RE = Regex("^[a-zA-Z][a-zA-Z0-9_]*(\\.[a-zA-Z][a-zA-Z0-9_]*)+$")
    }
}

/** 세션 완료 카운트 — 전부 끝나면 웹에 done/error 이벤트 */
object InstallTracker {
    @Volatile private var remaining = 0
    @Volatile private var failures = 0
    @Synchronized fun begin(n: Int) { remaining = n; failures = 0 }
    /** @return 이번 콜백으로 전부 끝났으면 (성공수 to 실패수), 아니면 null */
    @Synchronized fun finishOne(ok: Boolean): Pair<Int, Int>? {
        if (remaining <= 0) return null
        if (!ok) failures++
        remaining--
        return if (remaining == 0) Pair(-1, failures) else null
    }
}

class InstallStatusReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val status = intent.getIntExtra(
            PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE
        )
        val pkg = intent.getStringExtra(PackageInstaller.EXTRA_PACKAGE_NAME) ?: ""
        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                @Suppress("DEPRECATION")
                val confirm = intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
                confirm?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                if (confirm != null) context.startActivity(confirm)
            }
            PackageInstaller.STATUS_SUCCESS -> {
                BridgeEvents.emit("progress", "설치 완료${if (pkg.isNotEmpty()) ": $pkg" else ""}", pkg)
                InstallTracker.finishOne(true)?.let { (_, fails) ->
                    if (fails == 0) BridgeEvents.emit("done", "일괄 업데이트가 끝났습니다.")
                    else BridgeEvents.emit("error", "일부 앱 설치에 실패했습니다 (${fails}개).")
                }
            }
            else -> {
                val msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE) ?: "알 수 없는 오류"
                BridgeEvents.emit("progress", "설치 실패${if (pkg.isNotEmpty()) " ($pkg)" else ""}: $msg", pkg)
                InstallTracker.finishOne(false)?.let { (_, fails) ->
                    BridgeEvents.emit("error", "일부 앱 설치에 실패했습니다 (${fails}개).")
                }
            }
        }
    }
}
