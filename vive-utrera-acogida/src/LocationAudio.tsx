import { Headphones, Pause, Play, Square } from 'lucide-react';
import { useRef, useState } from 'react';
import { formatLanguageLabel, type Language, type Location } from './content';
import { useMediaSource } from './offline/useMediaSource';

interface Props {
  location: Location;
  languages: Language[];
  preferred: string;
  t: (key: string) => string;
  offline: boolean;
}

export function LocationAudio({ location, languages, preferred, t, offline }: Props) {
  const [selection, setSelection] = useState<string>();
  const [trackId, setTrackId] = useState<string>();
  const availableLanguages = languages.filter((language) =>
    location.audios.some((audio) => audio.language === language.code),
  );
  const language = selection
    ?? availableLanguages.find(({ code }) => code === preferred)?.code
    ?? availableLanguages[0]?.code;
  const tracks = location.audios.filter((audio) => audio.language === language);
  const track = tracks.find(({ id }) => id === trackId) ?? tracks[0];

  const audioPath = useMediaSource(track?.path, offline);
  if (!track || !audioPath) return null;

  return (
    <section className="audio-panel">
      <div className="audio-heading">
        <h2 lang={track.language}><Headphones size={21} aria-hidden="true" />{track.title}</h2>
        <label className="audio-language">
          <span className="sr-only">{t('audio.language')}</span>
          <select value={language} onChange={(event) => {
            setSelection(event.target.value);
            setTrackId(undefined);
          }}>
            {availableLanguages.map((item) => (
              <option key={item.code} value={item.code}>{formatLanguageLabel(item.label, item.icon)}</option>
            ))}
          </select>
        </label>
      </div>
      {tracks.length > 1 && (
        <label className="audio-tracks">
          <span className="sr-only">{t('audio.track')}</span>
          <select value={track.id} onChange={(event) => setTrackId(event.target.value)}>
            {tracks.map((item) => <option key={item.id} value={item.id} lang={item.language}>{item.title}</option>)}
          </select>
        </label>
      )}
      <AudioControls key={track.id + audioPath} src={audioPath} title={track.title} t={t} />
    </section>
  );
}

function timeLabel(seconds: number) {
  const time = Math.floor(seconds);
  return Math.floor(time / 60) + ':' + String(time % 60).padStart(2, '0');
}

function AudioControls({ src, title, t }: { src: string; title: string; t: Props['t'] }) {
  const player = useRef<HTMLAudioElement>(null);
  const [phase, setPhase] = useState<'ready' | 'playing' | 'paused'>('ready');
  const [error, setError] = useState(false);
  const [duration, setDuration] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  async function toggleAudio() {
    const audio = player.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      return;
    }
    setError(false);
    try {
      await audio.play();
    } catch (reason) {
      if (!(reason instanceof DOMException && reason.name === 'AbortError')) setError(true);
    }
  }

  function stopAudio() {
    const audio = player.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setElapsed(0);
    setPhase('ready');
  }

  const Icon = phase === 'playing' ? Pause : Play;
  const label = phase === 'playing' ? 'audio.pause' : phase === 'paused' ? 'audio.resume' : 'audio.play';

  return (
    <>
      <div className="audio-actions">
        <button className="button audio-primary" type="button" onClick={() => void toggleAudio()}>
          <Icon size={23} aria-hidden="true" />{t(label)}
        </button>
        <button className="button audio-stop" type="button" onClick={stopAudio}>
          <Square size={18} aria-hidden="true" />{t('audio.stop')}
        </button>
      </div>
      <div className="audio-timeline">
        <input type="range" min={0} max={duration || 1} step="any" value={Math.min(elapsed, duration)}
          aria-label={t('audio.progress')} aria-valuetext={timeLabel(elapsed)} disabled={!duration}
          onChange={(event) => {
            const audio = player.current;
            if (!audio) return;
            const time = event.target.valueAsNumber;
            audio.currentTime = time;
            setElapsed(time);
          }} />
        <span aria-hidden="true">{timeLabel(elapsed)} / {timeLabel(duration)}</span>
      </div>
      <audio ref={player} src={src} preload="metadata" aria-label={title}
        onDurationChange={({ currentTarget }) => setDuration(Number.isFinite(currentTarget.duration) ? currentTarget.duration : 0)}
        onTimeUpdate={({ currentTarget }) => setElapsed(currentTarget.currentTime)}
        onPlay={() => { setPhase('playing'); setError(false); }}
        onPause={(event) => {
          const audio = event.currentTarget;
          setPhase(audio.currentTime > 0 && !audio.ended ? 'paused' : 'ready');
        }}
        onEnded={() => setPhase('ready')}
        onError={() => { setError(true); setPhase('ready'); }} />
      {error && <p role="alert">{t('audio.error')}</p>}
    </>
  );
}
