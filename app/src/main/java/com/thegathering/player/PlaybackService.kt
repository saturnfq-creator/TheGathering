package com.thegathering.player

import android.media.audiofx.Visualizer
import android.os.Handler
import android.os.Looper
import android.util.Log
import kotlin.math.ln
import kotlin.math.sqrt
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
        /** One small FFT snapshot; no raw audio crosses the WebView boundary. */
        fun readSpectrum(): SpectrumFrame? = running?.sampleSpectrum()
    }
    data class SpectrumFrame(val level: Float, val bass: Float, val mids: Float, val highs: Float)
    private val mainHandler = Handler(Looper.getMainLooper())
    private var meterRequested = false
    private var meterSession = -1
    private var levelMeter: Visualizer? = null
    private val levelMeasurement = Visualizer.MeasurementPeakRms()
    private var spectrumBytes = ByteArray(0)
    private var spectrumBinHz = 0f
    private fun releaseLevelMeter() {
        try { levelMeter?.enabled = false } catch (_: Exception) {}
        try { levelMeter?.release() } catch (_: Exception) {}
        levelMeter = null
        spectrumBytes = ByteArray(0)
        spectrumBinHz = 0f
        meterSession = -1
    }
    private fun refreshLevelMeter() {
        val sessionId = player?.audioSessionId ?: 0
        if (!meterRequested || sessionId <= 0) { releaseLevelMeter(); return }
        if (levelMeter != null && meterSession == sessionId) return
        releaseLevelMeter()
        try {
            val meter = Visualizer(sessionId)
            try {
                // <=1024 bytes -> ~43 Hz/bin at 44.1 kHz; adequate for kick,
                // rhythm-guitar and high-frequency transients. Reuse this buffer.
                val range = Visualizer.getCaptureSizeRange()
                val size = minOf(1024, range[1])
                meter.setCaptureSize(size)
                meter.setMeasurementMode(Visualizer.MEASUREMENT_MODE_PEAK_RMS)
                spectrumBytes = ByteArray(size)
                spectrumBinHz = meter.samplingRate / 1000f / size
                meter.enabled = true
                levelMeter = meter
                meterSession = sessionId
            } catch (error: Exception) {
                meter.release()
                throw error
            }
        } catch (error: Exception) {
            Log.w("TheGathering", "Audio visualizer not available", error)
            releaseLevelMeter()
        }
    }
    /** Returns spectral energy by band alongside RMS/peak loudness.
     * FFT bins: k*Fs/N; real & imaginary components at 2*k,2*k+1.
     * Sampled at a user-selected target rate, only when player screen is visible and music plays.
     * No sample buffers are copied to JavaScript or retained as recordings.
     */
    private fun sampleSpectrum(): SpectrumFrame? {
        if (!meterRequested || player?.isPlaying != true) return null
        val meter = levelMeter ?: return null
        val fft = spectrumBytes
        if (fft.size < 128 || spectrumBinHz <= 0f) return null
        return try {
            if (meter.getFft(fft) != Visualizer.SUCCESS ||
                meter.getMeasurementPeakRms(levelMeasurement) != Visualizer.SUCCESS) return null
            val rmsDb = levelMeasurement.mRms / 100f
            val peakDb = levelMeasurement.mPeak / 100f
            val rms = ((rmsDb + 52f) / 49f).coerceIn(0f, 1f)
            val peak = ((peakDb + 42f) / 42f).coerceIn(0f, 1f)
            val level = (rms * .78f + peak * .22f).coerceIn(0f, 1f)
            fun band(fromHz: Float, toHz: Float): Float {
                val last = fft.size / 2 - 1
                val lo = (fromHz / spectrumBinHz).toInt().coerceIn(1,last)
                val hi = (toHz / spectrumBinHz).toInt().coerceIn(lo,last)
                var power = 0.0
                var count = 0
                for (k in lo..hi) {
                    val real = fft[2*k].toInt().toDouble()
                    val imaginary = fft[2*k+1].toInt().toDouble()
                    power += real*real + imaginary*imaginary
                    count++
                }
                // Log compression prevents loud masters from pinning the light.
                return (ln(1.0 + sqrt(power / count)) / ln(161.0))
                    .toFloat().coerceIn(0f, 1f)
            }
            SpectrumFrame(level, band(45f,185f), band(185f,1800f), band(1800f,7800f))
        } catch (_: Exception) { null }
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
