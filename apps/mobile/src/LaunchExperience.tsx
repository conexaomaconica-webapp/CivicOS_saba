import { useEffect, useRef, useState } from 'react';

const BRAND_CACHE_KEY = 'cm_mobile_brand_cache_v1';

type CachedMobileBrand = {
  launchVideoMobileUrl?: string | null;
  launchAnimationEnabled?: boolean;
};

function readCachedMobileBrand(): CachedMobileBrand {
  try {
    const raw = localStorage.getItem(BRAND_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as CachedMobileBrand;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

type LaunchExperienceProps = {
  onComplete: () => void;
};

export function LaunchExperience({ onComplete }: LaunchExperienceProps) {
  const [cachedBrand] = useState<CachedMobileBrand>(() => readCachedMobileBrand());
  const candidateSources = [
    cachedBrand.launchVideoMobileUrl?.trim() || null,
    './splash_conexao1.mp4',
    './splash_conexao1.webm',
  ].filter((src, index, arr): src is string => Boolean(src) && arr.indexOf(src) === index);
  const [sourceIndex, setSourceIndex] = useState(0);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const activeVideoSrc = candidateSources[sourceIndex] ?? null;

  const advanceOrFail = () => {
    if (sourceIndex + 1 < candidateSources.length) {
      setSourceIndex((prev) => prev + 1);
    } else {
      setFailed(true);
    }
  };

  useEffect(() => {
    if (cachedBrand.launchAnimationEnabled === false) {
      onComplete();
    }
  }, [cachedBrand.launchAnimationEnabled, onComplete]);

  // Atualiza cache de marca/campanha em segundo plano para o próximo acesso
  useEffect(() => {
    fetch('https://www.conexaomaconica.com.br/api/mobile/brand', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success && data.brand) {
          try {
            localStorage.setItem(BRAND_CACHE_KEY, JSON.stringify(data.brand));
          } catch {
            // Ignore storage errors
          }
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    // Timeout de segurança: nunca trava o app na abertura sob nenhuma hipótese
    const timer = setTimeout(() => {
      onComplete();
    }, 5500);

    const finishWhenBackgrounded = () => {
      if (document.visibilityState === 'hidden') onComplete();
    };
    document.addEventListener('visibilitychange', finishWhenBackgrounded);

    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', finishWhenBackgrounded);
    };
  }, [onComplete]);

  // Inicialização explícita do vídeo no WebView (Android/iOS) a cada candidato de fonte
  useEffect(() => {
    if (!activeVideoSrc || failed) return;
    const video = videoRef.current;
    if (video) {
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.setAttribute('webkit-playsinline', 'true');
      video.load();
      const playPromise = video.play();
      if (playPromise !== undefined) {
        playPromise
          .then(() => setPlaying(true))
          .catch((err) => {
            console.warn('[LaunchExperience] Autoplay prevenido ou formato não suportado:', activeVideoSrc, err);
            advanceOrFail();
          });
      }
    }
  }, [activeVideoSrc, failed]);

  // Se o vídeo falhar ou formato não for suportado, exibe imagem institucional e avança automaticamente
  useEffect(() => {
    if (failed) {
      const fallbackTimer = setTimeout(() => {
        onComplete();
      }, 2200);
      return () => clearTimeout(fallbackTimer);
    }
  }, [failed, onComplete]);

  if (failed) {
    return (
      <section className="launch-screen launch-fallback" aria-label="Abertura da Conexão Maçônica">
        <button
          type="button"
          onClick={onComplete}
          className="launch-skip-btn"
          aria-label="Pular abertura"
        >
          Pular
        </button>
        <button type="button" className="launch-fallback-continue-btn" onClick={onComplete} aria-label="Continuar para o aplicativo">
          <img src="./splash.svg" alt="Conexão Maçônica — Tradição que une! conexão que fortalece!" />
        </button>
      </section>
    );
  }

  return (
    <section className={`launch-screen${playing ? ' launch-playing' : ''}`} aria-label="Abertura da Conexão Maçônica">
      <button
        type="button"
        onClick={onComplete}
        className="launch-skip-btn"
        aria-label="Pular abertura"
      >
        Pular
      </button>
      {activeVideoSrc && (
        <video
          key={activeVideoSrc}
          ref={videoRef}
          src={activeVideoSrc}
          autoPlay
          muted
          playsInline
          preload="auto"
          poster="./splash.svg"
          onPlay={() => setPlaying(true)}
          onEnded={onComplete}
          onError={advanceOrFail}
        />
      )}
    </section>
  );
}
