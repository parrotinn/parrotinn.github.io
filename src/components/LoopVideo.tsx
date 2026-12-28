import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';

/** 無聲循環短片：滑到畫面內才播放，點一下可以暫停；系統設定減少動態時不自動播放 */
export function LoopVideo({ src, poster, label, className = '' }: { src: string; poster: string; label: string; className?: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  const stopped = useRef(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    stopped.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setPaused(stopped.current);
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !stopped.current) v.play().catch(() => setPaused(true));
      else v.pause();
    });
    io.observe(v);
    return () => io.disconnect();
  }, []);

  const toggle = () => {
    const v = ref.current;
    if (!v) return;
    stopped.current = !v.paused;
    setPaused(stopped.current);
    if (stopped.current) v.pause();
    else v.play().catch(() => setPaused(true));
  };

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={`${paused ? '播放' : '暫停'}影片：${label}`}
      className={`relative block overflow-hidden bg-accent-soft ${className}`}
    >
      <video ref={ref} src={src} poster={poster} muted loop playsInline preload="none" className="absolute inset-0 h-full w-full object-cover object-[60%_30%]" />
      {paused && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-white/90 text-brown shadow">
            <Play className="h-5 w-5" />
          </span>
        </span>
      )}
    </button>
  );
}
