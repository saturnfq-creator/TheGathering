package com.thegathering.player

import android.media.audiofx.Visualizer
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.common.AudioAttributes
import androidx.media3.common.C
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaSessionService

/** The sole playback owner; Media3 handles media notification and foreground state. */
@OptIn(UnstableApi::class)
class PlaybackService : MediaSessionService() {
    companion object {
        @Volatile private var running: PlaybackService? = null
        /** Called on the main thread; never starts audio capture by itself. */
        fun enableLevelMeter(enabled: Boolean) {
            running?.let { service -> service.mainHandler.post {
                service.meterRequested = enabled
                service.refreshLevelMeter()
            } }
        }
        fun currentSessionId(): Int = running?.player?.audioSessionId ?: 0
        /** Returns -1 if unavailable; a non-negative audio level otherwise. */
        fun readLevel(): Float = running?.sampleLevel() ?: -1f
    }
    private val mainHandler = Handler(Looper.getMainLooper())
    private var meterRequested = false
    private var meterSession = -1
    private var levelMeter: Visualizer? = null
    private val levelMeasurement = Visualizer.MeasurementPeakRms()
    private fun releaseLevelMeter() {
        try { levelMeter?.enabled = false } catch (_: Exception) {}
        try { levelMeter?.release() } catch (_: Exception) {}
        levelMeter = null
        meterSession = -1
    }
    private fun refreshLevelMeter() {
        val sessionId = player?.audioSessionId ?: 0
        if (!meterRequested || sessionId <= 0) { releaseLevelMeter(); return }
        if (levelMeter != null && meterSession == sessionId) return
        releaseLevelMeter()
        try {
            val meter = Visualizer(sessionId)
            meter.setMeasurementMode(Visualizer.MEASUREMENT_MODE_PEAK_RMS)
            meter.enabled = true
            levelMeter = meter
            meterSession = sessionId
        } catch (error: Exception) {
            Log.w("TheGathering", "Audio visualizer not available", error)
            releaseLevelMeter()
        }
    }
    private fun sampleLevel(): Float {
        if(!meterRequested || player?.isPlaying != true) return -1f
        val meter = levelMeter ?: return -1f
        return try {
            if(meter.getMeasurementPeakRms(levelMeasurement) != Visualizer.SUCCESS) -1f
            else {
                val rmsDb = levelMeasurement.mRms / 100f
                val peakDb = levelMeasurement.mPeak / 100f
                val rms = ((rmsDb + 52f) / 49f).coerceIn(0f, 1f)
                val peak = ((peakDb + 42f) / 42f).coerceIn(0f, 1f)
                (rms * .78f + peak * .22f).coerceIn(0f, 1f)
            }
        } catch (_: Exception) { -1f }
    }

    private var session: MediaSession? = null
    private var player: ExoPlayer? = null

    override fun onCreate() {
        super.onCreate()
        val exo = ExoPlayer.Builder(this).build().apply {
            setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(C.USAGE_MEDIA)
                    .setContentType(C.AUDIO_CONTENT_TYPE_MUSIC)
                    .build(),
                true
            )
            setHandleAudioBecomingNoisy(true)
        }
        player = exo
        running = this
        exo.addListener(object : Player.Listener {
            override fun onAudioSessionIdChanged(audioSessionId: Int) {
                if(meterRequested) refreshLevelMeter()
            }
        })
        session = MediaSession.Builder(this, exo).build()
    }

    override fun onGetSession(controllerInfo: MediaSession.ControllerInfo): MediaSession? = session

    override fun onDestroy() {
        releaseLevelMeter()
        if(running === this)running = null
        session?.release()
        session = null
        player?.release()
        player = null
        super.onDestroy()
    }
}
