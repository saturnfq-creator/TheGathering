package com.thegathering.player

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.content.ActivityNotFoundException
import android.media.audiofx.AudioEffect
import android.content.ContentUris
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/** WebView owns the visuals; the single Media3 service owns all playback state. */
class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private var controller: MediaController? = null
    private var pageReady = false
    private var foreground = false
    private var destroyed = false
    private val pendingActions = ArrayDeque<(MediaController) -> Unit>()
    private var libraryScanRunning = false
    private var reactiveRequested = false
    private var reactiveMeterVisible = true
    private var meterNoDataSince = 0L
    private var spectrumRate = 60
    private var spectrumNextAt = 0.0
    private var spectrumJsPending = false
    private var spectrumPendingSince = 0L
    private val meterPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if(granted && reactiveRequested) {
            PlaybackService.enableLevelMeter(foreground && reactiveMeterVisible)
            evaluate("window.nativeReactiveStatus(true, '')")
            if(foreground && reactiveMeterVisible){ main.removeCallbacks(levelProgress); main.post(levelProgress) }
        } else {
            reactiveRequested = false
            PlaybackService.enableLevelMeter(false)
            evaluate("window.nativeReactiveStatus(false, 'Доступ к аудиосигналу не предоставлен')")
        }
    }
    private val levelProgress = object : Runnable {
        override fun run() {
            if(!destroyed && foreground && reactiveRequested && reactiveMeterVisible) {
                // No capture work while buffering or paused. Media3 may keep
                // playWhenReady=true even when the decoder is not producing audio.
                if(controller?.isPlaying != true) {
                    meterNoDataSince = 0L
                    spectrumNextAt = 0.0
                    main.postDelayed(this, 350L)
                    return
                }
                val spectrum = PlaybackService.readSpectrum()
                if(spectrum != null && spectrum.level.isFinite()) {
                    meterNoDataSince = 0L
                    // Transmit four bounded numbers, never FFT arrays.
                    // Do not queue an unlimited number of WebView evaluations if the renderer is busy.
                    val now = SystemClock.uptimeMillis()
                    if (pageReady && (!spectrumJsPending || now - spectrumPendingSince > 1000L)) {
                        spectrumJsPending = true
                        spectrumPendingSince = now
                        webView.evaluateJavascript("window.nativeAudioSpectrum(${spectrum.level},${spectrum.bass},${spectrum.mids},${spectrum.highs})") {
                            if (spectrumPendingSince == now) spectrumJsPending = false
                        }
                    }
                } else {
                    val now = SystemClock.uptimeMillis()
                    if (meterNoDataSince == 0L) meterNoDataSince = now
                    if (now - meterNoDataSince >= 1500L) {
                        // Visualizer unavailable on this device or audio session.
                        reactiveRequested = false
                        meterNoDataSince = 0L
                        PlaybackService.enableLevelMeter(false)
                        evaluate("window.nativeReactiveStatus(false, 'Аудиовизуализация недоступна на этом устройстве')")
                        return
                    }
                }
                // Fractional period avoids rounding 60 Hz to 58.8 Hz or 62.5 Hz.
                // Skip missed deadlines instead of running bursts to catch up.
                val now = SystemClock.uptimeMillis().toDouble()
                val period = 1000.0 / spectrumRate
                if (spectrumNextAt <= now - period || spectrumNextAt > now + period) spectrumNextAt = now
                spectrumNextAt += period
                main.postAtTime(this, kotlin.math.ceil(spectrumNextAt).toLong())
            }
        }
    }

    private val coverPaletteCache = LinkedHashMap<String, Pair<String, String>>()

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) scanAndSend() else evaluate("window.nativeLibraryLoaded([])")
    }

    private val progress = object : Runnable {
        override fun run() {
            if (!destroyed && foreground) {
                publishPlayerState()
                main.postDelayed(this, 650L)
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(35, 28, 24)
        window.navigationBarColor = Color.rgb(20, 18, 17)
        createWebView()
        // Android gesture navigation and the classic Back key share one path.
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!pageReady || destroyed || !::webView.isInitialized) {
                    moveTaskToBack(true)
                    return
                }
                webView.evaluateJavascript(
                    "(function(){try{return !!(window.appNavigateBack && window.appNavigateBack());}catch(e){return false;}})()"
                ) { consumed ->
                    if (!destroyed && consumed != "true") moveTaskToBack(true)
                }
            }
        })
        connectPlayer()
    }

    private fun createWebView() {
        pageReady = false
        spectrumJsPending = false
        spectrumPendingSince = 0L
        webView = WebView(this).apply {
            setBackgroundColor(Color.rgb(25, 22, 20))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowContentAccess = true
            settings.mediaPlaybackRequiresUserGesture = true
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    if (destroyed || view !== webView) return
                    pageReady = true
                    requestAudioPermission()
                    publishPlayerState()
                }

                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    // A killed WebView renderer should not terminate the music process.
                    if (view === webView && !destroyed) {
                        (view.parent as? ViewGroup)?.removeView(view)
                        view.destroy()
                        createWebView()
                    }
                    return true
                }
            }
            addJavascriptInterface(AndroidBridge(), "AndroidBridge")
            loadUrl("file:///android_asset/index.html")
        }
        setContentView(webView)
    }

    private fun connectPlayer() {
        val token = SessionToken(this, ComponentName(this, PlaybackService::class.java))
        val future = MediaController.Builder(this, token).buildAsync()
        controllerFuture = future
        future.addListener({
            if (destroyed) return@addListener
            try {
                val connected = future.get()
                controller = connected
                connected.addListener(object : Player.Listener {
                    override fun onEvents(player: Player, events: Player.Events) {
                        publishPlayerState()
                    }

                    override fun onPlayerError(error: PlaybackException) {
                        publishError("Не удалось воспроизвести файл: " + (error.message ?: "ошибка декодирования"))
                    }
                })
                while (pendingActions.isNotEmpty()) {
                    pendingActions.removeFirst().invoke(connected)
                }
                publishPlayerState()
            } catch (error: Exception) {
                pendingActions.clear()
                publishError("Не удалось подключить аудиодвижок: " + (error.message ?: "неизвестная ошибка"))
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun withPlayer(action: (MediaController) -> Unit) {
        main.post {
            if (destroyed) return@post
            val active = controller
            if (active == null) {
                // Avoid a backlog of stale play/seek commands while connecting.
                if (pendingActions.size >= 8) pendingActions.removeFirst()
                pendingActions.addLast(action)
            } else {
                try { action(active) } catch (error: Exception) {
                    publishError("Команда плеера не выполнена: " + (error.message ?: "ошибка"))
                }
            }
        }
    }

    private fun evaluate(script: String) {
        main.post {
            if (!destroyed && pageReady && ::webView.isInitialized) {
                webView.evaluateJavascript(script, null)
            }
        }
    }

    private fun publishError(message: String) {
        val quoted = JSONObject.quote(message)
        evaluate("window.nativePlaybackError($quoted)")
    }

    private fun publishPlayerState() {
        val player = controller ?: return
        if (!pageReady || destroyed) return
        val currentItem = player.currentMediaItem
        val duration = player.duration.coerceAtLeast(0L)
        val position = player.currentPosition.coerceAtLeast(0L)
        val json = JSONObject().apply {
            put("id", currentItem?.mediaId ?: "")
            put("position", position / 1000.0)
            put("duration", duration / 1000.0)
            put("playing", player.isPlaying)
            put("playWhenReady", player.playWhenReady)
            put("buffering", player.playbackState == Player.STATE_BUFFERING)
            put("ready", player.playbackState == Player.STATE_READY)
        }
        evaluate("window.nativePlaybackState($json)")
    }

    private fun requestAudioPermission() {
        val permission = if (Build.VERSION.SDK_INT >= 33) {
            Manifest.permission.READ_MEDIA_AUDIO
        } else Manifest.permission.READ_EXTERNAL_STORAGE
        if (ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED) {
            scanAndSend()
        } else permissionLauncher.launch(permission)
    }

    private fun scanAndSend() {
        synchronized(this) {
            if (libraryScanRunning || destroyed) return
            libraryScanRunning = true
        }
        io.execute {
            val result = JSONArray()
            try {
                val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
                val projection = arrayOf(
                    MediaStore.Audio.Media._ID,
                    MediaStore.Audio.Media.TITLE,
                    MediaStore.Audio.Media.ARTIST,
                    MediaStore.Audio.Media.ALBUM,
                    MediaStore.Audio.Media.ALBUM_ID,
                    MediaStore.Audio.Media.DURATION,
                    MediaStore.Audio.Media.TRACK
                )
                val where = "${MediaStore.Audio.Media.IS_MUSIC} != 0"
                val sort = "${MediaStore.Audio.Media.ARTIST} COLLATE NOCASE ASC, ${MediaStore.Audio.Media.ALBUM} COLLATE NOCASE ASC, ${MediaStore.Audio.Media.TRACK} ASC"
                contentResolver.query(collection, projection, where, null, sort)?.use { cursor ->
                    val idCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
                    val titleCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
                    val artistCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
                    val albumCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM)
                    val albumIdCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM_ID)
                    val durationCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
                    val trackCol = cursor.getColumnIndexOrThrow(MediaStore.Audio.Media.TRACK)
                    while (cursor.moveToNext()) {
                        val id = cursor.getLong(idCol)
                        val albumId = cursor.getLong(albumIdCol)
                        val uri = ContentUris.withAppendedId(collection, id)
                        val art = ContentUris.withAppendedId(
                            android.net.Uri.parse("content://media/external/audio/albumart"), albumId
                        )
                        result.put(JSONObject().apply {
                            put("id", id.toString())
                            put("title", cursor.getString(titleCol) ?: "Без названия")
                            put("artist", cursor.getString(artistCol) ?: "Неизвестный исполнитель")
                            put("album", cursor.getString(albumCol) ?: "Без альбома")
                            put("albumId", albumId.toString())
                            put("trackNumber", cursor.getInt(trackCol))
                            put("duration", cursor.getLong(durationCol) / 1000.0)
                            put("uri", uri.toString())
                            put("coverUri", art.toString())
                        })
                    }
                }
            } catch (error: Exception) {
                android.util.Log.e("TheGathering", "Library scan failed", error)
            } finally {
                synchronized(this) { libraryScanRunning = false }
                evaluate("window.nativeLibraryLoaded($result)")
            }
        }
    }

    private val lowMemoryDevice: Boolean by lazy {
        (getSystemService(android.content.Context.ACTIVITY_SERVICE) as? android.app.ActivityManager)
            ?.isLowRamDevice ?: false
    }
    private fun isLowMemoryDevice(): Boolean = lowMemoryDevice

    inner class AndroidBridge {
        @JavascriptInterface fun isLowRamDevice(): Boolean = isLowMemoryDevice()

        @JavascriptInterface fun setSpectrumRate(hz: Int) {
            main.post {
                val rate = if (hz in listOf(24, 30, 60, 120)) hz else 60
                if (spectrumRate != rate) {
                    spectrumRate = rate
                    spectrumNextAt = 0.0
                    main.removeCallbacks(levelProgress)
                    if (reactiveRequested && foreground && reactiveMeterVisible) main.post(levelProgress)
                }
            }
        }

        @JavascriptInterface fun setReactiveMeterVisible(visible: Boolean) {
            main.post {
                reactiveMeterVisible = visible
                spectrumNextAt = 0.0
                meterNoDataSince = 0L
                main.removeCallbacks(levelProgress)
                PlaybackService.enableLevelMeter(reactiveRequested && foreground && visible)
                if (reactiveRequested && foreground && visible) main.post(levelProgress)
            }
        }

        @JavascriptInterface fun scanLibrary() { scanAndSend() }
        @JavascriptInterface fun setReactiveGlow(enabled: Boolean) {
            main.post {
                reactiveRequested = enabled
                if(!enabled) {
                    PlaybackService.enableLevelMeter(false)
                    main.removeCallbacks(levelProgress)
                    evaluate("window.nativeReactiveStatus(false, '')")
                    return@post
                }
                if (ContextCompat.checkSelfPermission(this@MainActivity,
                        Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    PlaybackService.enableLevelMeter(foreground && reactiveMeterVisible)
                    evaluate("window.nativeReactiveStatus(true, '')")
                    if(foreground && reactiveMeterVisible) { main.removeCallbacks(levelProgress); main.post(levelProgress) }
                } else {
                    // Ask only as a result of a deliberate settings interaction.
                    meterPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }
        }
        /** Restore an already-authorized visualizer without showing a permission
         * dialog at app launch. Permission requests happen only on user taps. */
        @JavascriptInterface fun resumeReactiveGlow() {
            main.post {
                if(ContextCompat.checkSelfPermission(this@MainActivity,
                        Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED) {
                    reactiveRequested=true
                    PlaybackService.enableLevelMeter(foreground && reactiveMeterVisible)
                    evaluate("window.nativeReactiveStatus(true, '')")
                    if(foreground && reactiveMeterVisible){main.removeCallbacks(levelProgress); main.post(levelProgress)}
                } else evaluate("window.nativeReactiveStatus(false, '')")
            }
        }
        @JavascriptInterface fun openSystemEqualizer() {
            main.post {
                try {
                    val intent = Intent(AudioEffect.ACTION_DISPLAY_AUDIO_EFFECT_CONTROL_PANEL).apply {
                        putExtra(AudioEffect.EXTRA_PACKAGE_NAME, packageName)
                        putExtra(AudioEffect.EXTRA_CONTENT_TYPE, AudioEffect.CONTENT_TYPE_MUSIC)
                        val sessionId=PlaybackService.currentSessionId()
                        if(sessionId>0) putExtra(AudioEffect.EXTRA_AUDIO_SESSION, sessionId)
                    }
                    startActivity(intent)
                } catch (_: ActivityNotFoundException) {
                    evaluate("window.nativePlaybackError('На этом устройстве нет доступной панели системного эквалайзера')")
                } catch (_: SecurityException) {
                    evaluate("window.nativePlaybackError('Доступ к системному эквалайзеру ограничен')")
                }
            }
        }


        /** Parse a large playlist on the JavaScript-bridge worker, not on the
         * Android UI thread. Only the final Media3 transaction runs on main. */
        @JavascriptInterface fun playQueue(playlistJson: String, selectedId: String) {
            val parsed = try {
                val entries = JSONArray(playlistJson)
                if(entries.length() !in 1..10_000)return
                val items = ArrayList<MediaItem>(entries.length())
                var selectedIndex = 0
                for(i in 0 until entries.length()) {
                    val t = entries.getJSONObject(i)
                    val uri = t.optString("uri")
                    if(!uri.startsWith("content://"))continue
                    val id = t.optString("id")
                    if(id == selectedId)selectedIndex = items.size
                    items.add(MediaItem.Builder()
                        .setMediaId(id)
                        .setUri(uri)
                        .setMediaMetadata(MediaMetadata.Builder()
                            .setTitle(t.optString("title", "Без названия"))
                            .setArtist(t.optString("artist", ""))
                            .setAlbumTitle(t.optString("album", ""))
                            .build()).build())
                }
                Pair(items,selectedIndex)
            } catch (error: Exception) {
                publishError("Не удалось прочитать очередь воспроизведения")
                return
            }
            withPlayer { player ->
                val (items,selectedIndex) = parsed
                if(items.isEmpty()) {
                    publishError("Не удалось найти музыку для воспроизведения")
                } else {
                    player.setMediaItems(items, selectedIndex, 0L)
                    player.repeatMode = Player.REPEAT_MODE_ALL
                    player.prepare()
                    player.play()
                    publishPlayerState()
                }
            }
        }

        @JavascriptInterface fun selectTrack(id: String) {
            withPlayer { player ->
                val index = (0 until player.mediaItemCount).firstOrNull {
                    player.getMediaItemAt(it).mediaId == id
                }
                if (index != null) {
                    player.seekTo(index, 0L)
                    player.play()
                } else {
                    publishError("Композиция отсутствует в очереди")
                }
            }
        }

        @JavascriptInterface fun setPlaying(playing: Boolean) {
            withPlayer { player ->
                if (playing && player.mediaItemCount == 0) {
                    publishError("Сначала выбери песню из библиотеки")
                } else if (playing) player.play() else player.pause()
            }
        }

        @JavascriptInterface fun seekTo(seconds: Double) {
            withPlayer { player ->
                if (player.mediaItemCount > 0 && seconds.isFinite()) {
                    player.seekTo((seconds.coerceAtLeast(0.0) * 1000).toLong())
                    publishPlayerState()
                }
            }
        }

        /** Put an existing track immediately after the playing item with ONE
         * Media3 playlist edit. Unlike setMediaItems + prepare this does not
         * rebuild the decoder or interrupt the currently playing song. */
        @JavascriptInterface fun moveNextWithoutPause(id: String) {
            withPlayer { player ->
                if (!player.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS)) return@withPlayer
                val now = player.currentMediaItemIndex
                if(now < 0 || now >= player.mediaItemCount) return@withPlayer
                val from = (0 until player.mediaItemCount).firstOrNull {
                    player.getMediaItemAt(it).mediaId == id
                } ?: return@withPlayer
                if(from == now) return@withPlayer
                // Removing a song before the current one shifts the current
                // index one place left. Position is the post-removal index.
                val target = if(from < now) now else now + 1
                if(from != target) player.moveMediaItem(from,target)
            }
        }

        /** Move exactly one upcoming item instead of rebuilding a potentially
         * thousands-entry playlist (and blocking the WebView release animation). */
        @JavascriptInterface fun moveQueueItem(id: String, beforeId: String) {
            withPlayer { player ->
                if (!player.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS)) return@withPlayer
                val from = (0 until player.mediaItemCount).firstOrNull {
                    player.getMediaItemAt(it).mediaId == id
                } ?: return@withPlayer
                val before = (0 until player.mediaItemCount).firstOrNull {
                    player.getMediaItemAt(it).mediaId == beforeId
                } ?: return@withPlayer
                if (from == before) return@withPlayer
                // Media3 removes the source first. Adjust the target index to
                // preserve "insert immediately before" in the remaining list.
                val target = if (from < before) before - 1 else before
                if (from != target) player.moveMediaItem(from, target)
            }
        }

        /** Decode only a tiny album-cover thumbnail on the existing IO worker.
         * One request per distinct cover ID; no bitmap work on the UI thread. */
        @JavascriptInterface fun requestCoverPalette(id: String, coverUri: String) {
            if (destroyed || !coverUri.startsWith("content://media/")) return
            try { io.execute {
                val cached = synchronized(coverPaletteCache) { coverPaletteCache[coverUri] }
                val pair = cached ?: try {
                    val source = Uri.parse(coverUri)
                    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                    contentResolver.openInputStream(source)?.use { BitmapFactory.decodeStream(it, null, bounds) }
                    if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return@execute
                    var sample = 1
                    while (bounds.outWidth / sample > 80 || bounds.outHeight / sample > 80) sample *= 2
                    val options = BitmapFactory.Options().apply { inSampleSize = sample; inPreferredConfig = android.graphics.Bitmap.Config.RGB_565 }
                    val bitmap = contentResolver.openInputStream(source)?.use { BitmapFactory.decodeStream(it, null, options) }
                        ?: return@execute
                    try {
                        // Sample upper and lower halves: lively album gradients
                        // remain recognisable while excluding tiny noisy details.
                        fun average(topHalf: Boolean): String {
                            var red=0L;var green=0L;var blue=0L;var count=0L
                            val jump = (maxOf(bitmap.width, bitmap.height) / 24).coerceAtLeast(1)
                            val fromY=if (topHalf) 0 else bitmap.height/2
                            val endY=if (topHalf) (bitmap.height/2).coerceAtLeast(1) else bitmap.height
                            for (y in fromY until endY step jump) for (x in 0 until bitmap.width step jump) {
                                val pixel=bitmap.getPixel(x,y)
                                val r=Color.red(pixel); val g=Color.green(pixel);val b=Color.blue(pixel)
                                if (maxOf(r,g,b) < 22 || minOf(r,g,b) > 237) continue
                                red+=r;green+=g;blue+=b;count++
                            }
                            if(count==0L)return "#b49b85"
                            fun channel(v: Long)=((v/count)*1.18+14).toInt().coerceIn(0,255)
                            return String.format(java.util.Locale.US,"#%02x%02x%02x",channel(red),channel(green),channel(blue))
                        }
                        Pair(average(true),average(false))
                    } finally { bitmap.recycle() }
                } catch (_: Exception) { return@execute }
                synchronized(coverPaletteCache) {
                    if(coverPaletteCache.size>=48)coverPaletteCache.remove(coverPaletteCache.keys.first())
                    coverPaletteCache[coverUri]=pair
                }
                evaluate("window.nativeCoverPalette(${JSONObject.quote(id)},${JSONObject.quote(pair.first)},${JSONObject.quote(pair.second)})")
            } } catch (_: java.util.concurrent.RejectedExecutionException) { /* destroyed */ }
        }

        /** Reorder potentially thousands of songs in one playlist operation.
         * Never execute a moveMediaItem loop here: for a shuffled 1500-track
         * playlist this triggered thousands of Media3 playlist edits on the
         * main thread, leading to ANRs and WebView renderer kills.
         * Parse JSON off the UI thread (JS bridge thread), then apply once.
         */
        @JavascriptInterface fun clearVisibleQueue() {
            withPlayer { player ->
                if(player.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS)){
                    player.stop()
                    player.clearMediaItems()
                    publishPlayerState()
                }
            }
        }

        /** Apply a hidden-track filter to the *actual* playback queue.
         * Parse the new playlist off the main thread (JavaScript bridge), then
         * perform a single Media3 transaction, preserving playback position
         * when the same song remains selected. Never delete audio files. */
        @JavascriptInterface fun replaceVisibleQueue(playlistJson: String, selectedId: String) {
            val parsed = try {
                val input = JSONArray(playlistJson)
                if(input.length() !in 1..20_000)return
                val items = ArrayList<MediaItem>(input.length())
                for(i in 0 until input.length()) {
                    val t=input.getJSONObject(i)
                    val uri=t.optString("uri")
                    if(!uri.startsWith("content://"))continue
                    items.add(MediaItem.Builder().setMediaId(t.optString("id"))
                        .setUri(uri)
                        .setMediaMetadata(MediaMetadata.Builder()
                            .setTitle(t.optString("title", "Без названия"))
                            .setArtist(t.optString("artist", ""))
                            .setAlbumTitle(t.optString("album", ""))
                            .build()).build())
                }
                items
            } catch (_: Exception){return}
            if(parsed.isEmpty())return
            withPlayer { player ->
                if(!player.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS))return@withPlayer
                val next=parsed.indexOfFirst{it.mediaId==selectedId}.coerceAtLeast(0)
                val keepPosition=player.currentMediaItem?.mediaId==parsed[next].mediaId
                val position=if(keepPosition)player.currentPosition.coerceAtLeast(0L)else 0L
                val shouldPlay=player.playWhenReady
                player.setMediaItems(parsed,next,position)
                player.prepare()
                player.playWhenReady=shouldPlay
                publishPlayerState()
            }
        }

        /** Shuffle only upcoming songs: never replace or prepare the playing
         * media item. A single future-tail replace avoids 1500 moves and keeps
         * the active decoder and audio session running without interruption. */
        @JavascriptInterface fun replaceUpcomingQueue(idsJson: String) {
            val requested = try {
                val array = JSONArray(idsJson)
                if (array.length() > 20_000) return
                ArrayList<String>(array.length()).apply {
                    for (i in 0 until array.length()) add(array.getString(i))
                }
            } catch (_: Exception) { return }
            if(requested.size != requested.toSet().size)return
            withPlayer { player ->
                if(!player.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS))return@withPlayer
                val playingIndex = player.currentMediaItemIndex
                if(playingIndex !in 0 until player.mediaItemCount)return@withPlayer
                val playingId=player.currentMediaItem?.mediaId ?: return@withPlayer
                if(requested.contains(playingId))return@withPlayer
                val available=HashMap<String, MediaItem>(player.mediaItemCount*2)
                for(i in 0 until player.mediaItemCount){
                    val item=player.getMediaItemAt(i)
                    available[item.mediaId]=item
                }
                if(requested.any{!available.containsKey(it)})return@withPlayer
                val tail=ArrayList<MediaItem>(requested.size)
                for(id in requested)tail.add(available[id] ?: return@withPlayer)
                // Keep the active item but discard already-passed duplicates.
                // Otherwise selecting a formerly played ID could seek to the
                // old occurrence instead of its new shuffled position.
                val oldTail=(playingIndex+1 until player.mediaItemCount).map {player.getMediaItemAt(it).mediaId}
                if(playingIndex==0 && oldTail==requested)return@withPlayer
                if(playingIndex>0)player.removeMediaItems(0,playingIndex)
                // The selected item is now index 0 and its decoder is untouched.
                // Only queued items beyond it are replaced; never prepare/seek.
                player.replaceMediaItems(1,player.mediaItemCount,tail)
            }
        }

        @JavascriptInterface fun reorderQueue(idsJson: String) {
            val desired = try {
                val array = JSONArray(idsJson)
                if (array.length() !in 1..20_000) return
                ArrayList<String>(array.length()).apply {
                    for (i in 0 until array.length()) add(array.getString(i))
                }
            } catch (_: Exception) { return }
            if (desired.size != desired.toSet().size) return
            withPlayer { player ->
                if (!player.isCommandAvailable(Player.COMMAND_CHANGE_MEDIA_ITEMS)) return@withPlayer
                val count = player.mediaItemCount
                if (desired.size != count || count == 0) return@withPlayer
                val byId = HashMap<String, MediaItem>(count * 2)
                val oldIds = ArrayList<String>(count)
                for (i in 0 until count) {
                    val item = player.getMediaItemAt(i)
                    if (byId.put(item.mediaId, item) != null) return@withPlayer
                    oldIds.add(item.mediaId)
                }
                if (oldIds == desired) return@withPlayer
                if (!byId.keys.containsAll(desired)) return@withPlayer
                val reordered = ArrayList<MediaItem>(count)
                for (id in desired) reordered.add(byId[id] ?: return@withPlayer)

                val currentId = player.currentMediaItem?.mediaId ?: return@withPlayer
                // Normal UI reorders place the playing track first. Update just
                // the future tail WITHOUT re-preparing the active decoder.
                if(desired.firstOrNull() == currentId) {
                    val playingIndex = player.currentMediaItemIndex
                    if(playingIndex > 0)player.removeMediaItems(0, playingIndex)
                    player.replaceMediaItems(1, player.mediaItemCount, reordered.drop(1))
                    return@withPlayer
                }
                val newCurrentIndex = desired.indexOf(currentId)
                if (newCurrentIndex < 0) return@withPlayer
                val savedPosition = player.currentPosition.coerceAtLeast(0L)
                val wasPlayWhenReady = player.playWhenReady
                // One playlist replacement instead of O(N^2) Media3 moves.
                // Explicitly retain current song and playback position.
                player.setMediaItems(reordered, newCurrentIndex, savedPosition)
                player.prepare()
                player.playWhenReady = wasPlayWhenReady
                publishPlayerState()
            }
        }
    }

    override fun onResume() {
        super.onResume()
        foreground = true
        main.removeCallbacks(progress)
        main.post(progress)
        if(reactiveRequested && reactiveMeterVisible) {
            PlaybackService.enableLevelMeter(true)
            main.removeCallbacks(levelProgress)
            main.post(levelProgress)
        }
    }

    override fun onPause() {
        foreground = false
        main.removeCallbacks(progress)
        main.removeCallbacks(levelProgress)
        // Stop capture while app UI is not visible. Playback continues normally.
        PlaybackService.enableLevelMeter(false)
        super.onPause()
    }

    override fun onDestroy() {
        destroyed = true
        foreground = false
        main.removeCallbacksAndMessages(null)
        io.shutdownNow()
        PlaybackService.enableLevelMeter(false)
        controllerFuture?.let { MediaController.releaseFuture(it) }
        if (::webView.isInitialized) {
            (webView.parent as? ViewGroup)?.removeView(webView)
            webView.destroy()
        }
        super.onDestroy()
    }
}
