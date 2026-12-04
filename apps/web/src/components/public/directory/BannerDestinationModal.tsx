'use client';

import React, { useEffect, useState } from 'react';
import { Check, Download, RotateCcw, Share2, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface BannerDestinationModalProps {
  open: boolean;
  title: string;
  imageUrl: string;
  onClose: () => void;
}

export function BannerDestinationModal({
  open,
  title,
  imageUrl,
  onClose,
}: BannerDestinationModalProps) {
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleShare = async () => {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, url: imageUrl });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(imageUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // cancelamento pelo usuário
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title || 'Material informativo'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] sm:max-w-5xl bg-[#1a0a0d] text-white sm:rounded-2xl sm:border sm:border-[#C9A227]/35 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Barra superior: título + zoom + compartilhar + baixar + fechar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#301015] px-4 py-3">
          <p className="text-xs sm:text-sm font-bold text-[#F8F5EF] truncate max-w-[200px] sm:max-w-md">
            {title || 'Material informativo'}
          </p>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Diminuir zoom"
              onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
              disabled={zoom <= 1}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-[11px] font-mono px-1.5 min-w-[42px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Aumentar zoom"
              onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
              disabled={zoom >= 3}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            {zoom > 1 && (
              <button
                type="button"
                aria-label="Redefinir zoom"
                onClick={() => setZoom(1)}
                className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              aria-label="Compartilhar imagem"
              onClick={() => void handleShare()}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 h-8 text-xs font-semibold cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Share2 className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{copied ? 'Copiado' : 'Compartilhar'}</span>
            </button>

            <a
              href={imageUrl}
              target="_blank"
              rel="noopener noreferrer"
              download
              aria-label="Abrir ou baixar imagem original"
              className="inline-flex items-center gap-1 rounded-lg bg-[#C9A227] hover:bg-[#d8b136] text-[#301015] px-2.5 h-8 text-xs font-bold"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Salvar</span>
            </a>

            <button
              type="button"
              aria-label="Fechar visualizador"
              onClick={onClose}
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer ml-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Área de visualização integral sem distorção nem recorte */}
        <div className="flex-1 overflow-auto flex items-center justify-center p-2 sm:p-4 bg-black/40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={imageUrl}
            alt={title || 'Imagem informativa'}
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: 'center center',
            }}
            className="max-w-full max-h-[82dvh] sm:max-h-[78vh] w-auto h-auto object-contain transition-transform duration-150 select-none"
          />
        </div>
      </div>
    </div>
  );
}

