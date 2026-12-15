import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import {
  Maximize,
  Pause,
  Play,
  Refresh,
  Subtitle,
  VolumeHigh,
  VolumeLow,
  VolumeSlash,
  Warning2,
} from 'iconsax-react';
import { Spinner } from '../ui';

export interface AppVideoPlayerProps {
  src: string;
  poster?: string;
  /** Sizing/aspect passed through to the wrapper (what callers used to put on `<video>`). */
  className?: string;
  /** Feed behaviour: start muted and play only while the player is mostly on screen. */
  autoPlayMuted?: boolean;
  /** Start muted without the on-screen autoplay behaviour (cover-video style). */
  muted?: boolean;
  loop?: boolean;
  /**
   * How the video fills the wrapper. `fill` (default) stretches to the
   * wrapper's box; `contain` keeps the original aspect ratio inside a
   * full-width, height-capped stage (portrait clips get dark side bars, the
   * same treatment as feed images).
   */
  fit?: 'fill' | 'contain';
  /** Optional WebVTT captions. The CC button only appears when provided. */
  captionsSrc?: string;
  captionsLabel?: string;
  /** Called when the media fails to load (cover screens swap in a fallback). */
  onError?: () => void;
}

const SPEEDS = [1, 1.25, 1.5, 2, 0.75] as const;

/**
 * Cross-player guard: the feed must never play two videos at once, so a player
 * that starts pauses every other mounted player.
 */
const activePauseHandles = new Set<() => void>();

function clockTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

/**
 * The app's own video player: a `<video>` without native controls plus a custom
 * bottom control bar (play/pause, seek track in brand violet, time, volume,
 * playback speed, captions, fullscreen) laid over a gradient scrim. The bar
 * shows while paused or while the pointer moves, and fades out ~2.5s after the
 * last input during playback. Autoplay is always muted; sound only starts when
 * the viewer explicitly unmutes.
 */
export function AppVideoPlayer({
  src,
  poster,
  className = '',
  autoPlayMuted = false,
  muted = false,
  loop = false,
  fit = 'fill',
  captionsSrc,
  captionsLabel = 'English',
  onError,
}: AppVideoPlayerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef<number | null>(null);
  const userPaused = useRef(false);
  const dragging = useRef(false);
  const pauseHandle = useRef<() => void>(() => undefined);

  const [playing, setPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(autoPlayMuted || muted);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState<number>(1);
  const [captionsOn, setCaptionsOn] = useState(captionsSrc !== undefined);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [barVisible, setBarVisible] = useState(true);
  const [buffering, setBuffering] = useState(false);
  const [failed, setFailed] = useState(false);

  /** Silence the video without letting its own pause handler loop back. */
  function pauseSelf(): void {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
  }
  pauseHandle.current = pauseSelf;

  function scheduleHide(): void {
    if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
    hideTimer.current = null;
    setBarVisible(true);
    if (videoRef.current && !videoRef.current.paused) {
      hideTimer.current = window.setTimeout(() => setBarVisible(false), 2_500);
    }
  }

  useEffect(() => {
    return () => {
      if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
      activePauseHandles.delete(pauseHandle.current);
    };
  }, []);

  useEffect(() => {
    setCurrent(0);
    setDuration(0);
    setPlaying(false);
    setBuffering(false);
    setFailed(false);
    userPaused.current = false;
    const video = videoRef.current;
    if (video) video.playbackRate = rate;
    // `rate` is intentionally not a dependency: changing speed must not reset position.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]);

  // Feed behaviour: autoplay muted, but only while mostly on screen.
  useEffect(() => {
    if (!autoPlayMuted) return undefined;
    const video = videoRef.current;
    const wrap = wrapRef.current;
    if (!video || !wrap || typeof IntersectionObserver !== 'function') return undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const onScreen = entry.isIntersecting && entry.intersectionRatio >= 0.6;
          if (onScreen && !userPaused.current) {
            video.muted = true;
            setIsMuted(true);
            try {
              void video.play()?.catch(() => undefined);
            } catch {
              /* jsdom has no media playback */
            }
          } else if (!onScreen) {
            video.pause();
          }
        }
      },
      { threshold: [0, 0.6] },
    );
    observer.observe(wrap);
    return () => observer.disconnect();
  }, [autoPlayMuted]);

  function togglePlay(): void {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      userPaused.current = false;
      try {
        void video.play()?.catch(() => undefined);
      } catch {
        /* jsdom has no media playback */
      }
    } else {
      userPaused.current = true;
      video.pause();
    }
  }

  function nudge(deltaSeconds: number): void {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const next = Math.min(Math.max(video.currentTime + deltaSeconds, 0), video.duration);
    video.currentTime = next;
    setCurrent(next);
    scheduleHide();
  }

  function seekAt(clientX: number, track: HTMLDivElement): void {
    const rect = track.getBoundingClientRect();
    const ratio = rect.width === 0 ? 0 : (clientX - rect.left) / rect.width;
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const next = Math.min(Math.max(ratio, 0), 1) * video.duration;
    video.currentTime = next;
    setCurrent(next);
  }

  function onTrackPointerDown(event: PointerEvent<HTMLDivElement>): void {
    dragging.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    seekAt(event.clientX, event.currentTarget);
  }

  function onTrackPointerMove(event: PointerEvent<HTMLDivElement>): void {
    if (dragging.current) seekAt(event.clientX, event.currentTarget);
  }

  function onTrackPointerUp(event: PointerEvent<HTMLDivElement>): void {
    dragging.current = false;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
  }

  /** Keyboard seeking on the focused progress track (5s steps, Home/End). */
  function onTrackKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      nudge(event.key === 'ArrowLeft' ? -5 : 5);
    } else if (event.key === 'Home') {
      event.preventDefault();
      event.stopPropagation();
      video.currentTime = 0;
      setCurrent(0);
      scheduleHide();
    } else if (event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      video.currentTime = video.duration;
      setCurrent(video.duration);
      scheduleHide();
    }
  }

  function toggleMute(): void {
    const video = videoRef.current;
    if (!video) return;
    video.muted = !video.muted;
    setIsMuted(video.muted);
    if (!video.muted && video.volume === 0) {
      video.volume = 1;
      setVolume(1);
    }
    scheduleHide();
  }

  function changeVolume(event: ChangeEvent<HTMLInputElement>): void {
    const next = Number(event.target.value);
    const video = videoRef.current;
    if (!video) return;
    video.volume = next;
    video.muted = next === 0;
    setVolume(next);
    setIsMuted(next === 0);
    scheduleHide();
  }

  function cycleSpeed(): void {
    const video = videoRef.current;
    const index = SPEEDS.indexOf(rate as (typeof SPEEDS)[number]);
    const next = SPEEDS[(index + 1) % SPEEDS.length];
    setRate(next);
    if (video) video.playbackRate = next;
    scheduleHide();
  }

  function toggleCaptions(): void {
    const video = videoRef.current;
    const next = !captionsOn;
    setCaptionsOn(next);
    const track = video?.textTracks?.[0];
    if (track) track.mode = next ? 'showing' : 'hidden';
    scheduleHide();
  }

  function toggleFullscreen(): void {
    const wrap = wrapRef.current;
    if (!wrap) return;
    try {
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        void document.exitFullscreen?.();
      } else {
        void wrap.requestFullscreen?.();
      }
    } catch {
      /* fullscreen is optional — no-op where unsupported */
    }
  }

  function retry(): void {
    const video = videoRef.current;
    setFailed(false);
    setBuffering(true);
    if (!video) return;
    try {
      video.load();
      void video.play()?.catch(() => undefined);
    } catch {
      /* jsdom has no media playback */
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    const target = event.target as HTMLElement | null;
    const interactive = target?.closest?.('button, [role="slider"], input') != null;
    if (event.key === ' ' || event.key === 'Enter') {
      if (interactive) return;
      event.preventDefault();
      togglePlay();
      return;
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      nudge(-5);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      nudge(5);
    }
  }

  const percent = duration > 0 ? Math.min((current / duration) * 100, 100) : 0;
  const VolumeIcon = isMuted || volume === 0 ? VolumeSlash : volume < 0.5 ? VolumeLow : VolumeHigh;

  return (
    <div
      ref={wrapRef}
      className={`relative overflow-hidden bg-black ${className}`}
      onPointerMove={scheduleHide}
      onKeyDown={onKeyDown}
    >
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        playsInline
        loop={loop}
        muted={isMuted}
        preload="metadata"
        aria-label="Video"
        className={
          fit === 'contain'
            ? 'block h-auto w-full max-h-[inherit] object-contain'
            : 'h-full w-full object-contain'
        }
        onClick={togglePlay}
        onPlay={() => {
          setPlaying(true);
          setBuffering(false);
          activePauseHandles.add(pauseHandle.current);
          activePauseHandles.forEach((pause) => {
            if (pause !== pauseHandle.current) pause();
          });
          scheduleHide();
        }}
        onPause={() => {
          setPlaying(false);
          setBarVisible(true);
          activePauseHandles.delete(pauseHandle.current);
          if (hideTimer.current !== null) window.clearTimeout(hideTimer.current);
          hideTimer.current = null;
        }}
        onWaiting={() => setBuffering(true)}
        onStalled={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onPlaying={() => setBuffering(false)}
        onTimeUpdate={() => setCurrent(videoRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => {
          setDuration(videoRef.current?.duration ?? 0);
          if (videoRef.current) videoRef.current.playbackRate = rate;
        }}
        onVolumeChange={() => {
          const video = videoRef.current;
          setIsMuted(video?.muted ?? false);
          setVolume(video?.volume ?? 0);
        }}
        onError={() => {
          setFailed(true);
          setPlaying(false);
          onError?.();
        }}
      >
        {captionsSrc && (
          <track
            kind="captions"
            src={captionsSrc}
            srcLang="en"
            label={captionsLabel}
          />
        )}
      </video>

      {failed ? (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-black/80 px-6 text-center">
          <Warning2 size={26} className="text-white/80" />
          <p className="text-caption font-semibold text-white">Video could not be played.</p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex items-center gap-1.5 rounded-pill border border-white/25 px-3 py-1.5 text-caption font-bold text-white transition-colors duration-200 hover:border-white/60"
          >
            <Refresh size={14} />
            Retry
          </button>
        </div>
      ) : (
        <>
          {buffering && !playing && (
            <div
              role="status"
              aria-label="Loading video"
              className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center"
            >
              <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/45">
                <Spinner size={30} className="text-white" />
              </span>
            </div>
          )}

          {!playing && !buffering && (
            <button
              type="button"
              aria-label="Play video"
              onClick={togglePlay}
              className="absolute left-1/2 top-1/2 z-10 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white transition-colors duration-200 hover:bg-black/60"
            >
              <Play size={26} variant="Bold" />
            </button>
          )}
        </>
      )}

      {!failed && (
        <div
          className={`absolute inset-x-0 bottom-0 transition-opacity duration-200 ${
            barVisible ? 'opacity-100' : 'pointer-events-none opacity-0'
          }`}
          onFocus={scheduleHide}
        >
          <div className="bg-gradient-to-t from-black/70 to-transparent px-3 pb-2 pt-8">
            <div
              role="slider"
              tabIndex={0}
              aria-label="Seek"
              aria-orientation="horizontal"
              aria-valuemin={0}
              aria-valuemax={Math.max(1, Math.round(duration))}
              aria-valuenow={Math.round(current)}
              aria-valuetext={`${clockTime(current)} of ${clockTime(duration)}`}
              onKeyDown={onTrackKeyDown}
              onPointerDown={onTrackPointerDown}
              onPointerMove={onTrackPointerMove}
              onPointerUp={onTrackPointerUp}
              className="relative h-4 cursor-pointer touch-none"
            >
              <span className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-pill bg-white/25" />
              <span
                className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-pill bg-primary"
                style={{ width: `${percent}%` }}
              />
              <span
                className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
                style={{ left: `${percent}%` }}
              />
            </div>

            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                aria-label={playing ? 'Pause' : 'Play'}
                onClick={togglePlay}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-colors duration-200 hover:bg-white/15"
              >
                {playing ? <Pause size={16} variant="Bold" /> : <Play size={16} variant="Bold" />}
              </button>
              <span className="shrink-0 text-caption tabular-nums text-white/90">
                {clockTime(current)} / {clockTime(duration)}
              </span>
              <span className="flex-1" />

              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={isMuted ? 0 : volume}
                onChange={changeVolume}
                className="hidden h-1 w-16 shrink-0 cursor-pointer accent-[color:var(--eh-primary)] tablet:block"
              />
              <button
                type="button"
                aria-label={isMuted ? 'Unmute' : 'Mute'}
                aria-pressed={isMuted}
                onClick={toggleMute}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-colors duration-200 hover:bg-white/15"
              >
                <VolumeIcon size={16} />
              </button>
              <button
                type="button"
                aria-label={`Playback speed: ${rate}×`}
                onClick={cycleSpeed}
                className="flex h-7 min-w-8 shrink-0 items-center justify-center rounded-full px-1 text-[11px] font-bold text-white transition-colors duration-200 hover:bg-white/15"
              >
                {rate}×
              </button>
              {captionsSrc && (
                <button
                  type="button"
                  aria-label={captionsOn ? 'Turn captions off' : 'Turn captions on'}
                  aria-pressed={captionsOn}
                  onClick={toggleCaptions}
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors duration-200 hover:bg-white/15 ${
                    captionsOn ? 'text-brandviolet' : 'text-white'
                  }`}
                >
                  <Subtitle size={16} />
                </button>
              )}
              <button
                type="button"
                aria-label="Fullscreen"
                onClick={toggleFullscreen}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white transition-colors duration-200 hover:bg-white/15"
              >
                <Maximize size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
