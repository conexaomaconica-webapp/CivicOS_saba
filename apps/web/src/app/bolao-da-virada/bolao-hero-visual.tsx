'use client';

import React, { useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'framer-motion';

/**
 * Composição decorativa do Bolão da Virada:
 * - Trevo de quatro folhas em verde esmeralda com volume e iluminação sutis.
 * - Bilhetes estritamente ilustrativos (com selo "Ilustração", sem códigos de barras,
 *   QR Codes, números de apostas ou marcas das Loterias).
 * - Parallax bidirecional suave baseado em scroll (apenas transform e opacity),
 *   respeitando prefers-reduced-motion e reduzido no mobile.
 */
export function BolaoHeroVisual() {
  const containerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useReducedMotion();

  const { scrollYProgress } = useScroll({
    target: containerRef,
    offset: ['start end', 'end start'],
  });

  const cloverY = useTransform(scrollYProgress, [0, 1], prefersReducedMotion ? [0, 0] : [18, -22]);
  const cloverRotate = useTransform(scrollYProgress, [0, 1], prefersReducedMotion ? [0, 0] : [-6, 8]);

  const ticketBackY = useTransform(scrollYProgress, [0, 1], prefersReducedMotion ? [0, 0] : [26, -18]);
  const ticketMidY = useTransform(scrollYProgress, [0, 1], prefersReducedMotion ? [0, 0] : [14, -26]);
  const ticketFrontY = useTransform(scrollYProgress, [0, 1], prefersReducedMotion ? [0, 0] : [6, -34]);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="pointer-events-none relative mx-auto flex h-48 w-full max-w-[340px] select-none items-center justify-center overflow-hidden sm:h-72 sm:max-w-[380px]"
    >
      {/* Brilho esmeralda sutil ao fundo */}
      <div className="absolute h-44 w-44 rounded-full bg-emerald-400/20 blur-3xl sm:h-56 sm:w-56" />

      {/* Bilhete ilustrativo 1 (fundo - oculto em telas muito pequenas para leveza) */}
      <motion.div
        style={{ y: ticketBackY }}
        className="hidden sm:block absolute left-3 top-6 w-40 -rotate-12 rounded-2xl border border-emerald-200/40 bg-gradient-to-br from-[#FAF7F2] to-[#E9F5EE] p-3 text-[#064E3B] shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-emerald-800/15 pb-1.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-900">Bolão</span>
          <span className="rounded bg-emerald-900/10 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-emerald-900">
            Ilustração
          </span>
        </div>
        <div className="mt-2.5 space-y-1.5">
          <div className="h-2 w-24 rounded-full bg-emerald-900/15" />
          <div className="h-2 w-16 rounded-full bg-emerald-700/15" />
          <div className="mt-2 flex gap-1">
            <span className="h-3.5 w-3.5 rounded-full bg-emerald-600/20" />
            <span className="h-3.5 w-3.5 rounded-full bg-emerald-600/20" />
            <span className="h-3.5 w-3.5 rounded-full bg-[#C69B3A]/30" />
          </div>
        </div>
      </motion.div>

      {/* Bilhete ilustrativo 2 (meio) */}
      <motion.div
        style={{ y: ticketMidY }}
        className="absolute right-2 top-8 w-36 rotate-6 rounded-2xl border border-[#E4C578]/50 bg-gradient-to-br from-[#FFFDF8] to-[#ECF8F2] p-3 text-[#064E3B] shadow-xl sm:right-3 sm:top-10 sm:w-44"
      >
        <div className="flex items-center justify-between border-b border-emerald-900/15 pb-1.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-emerald-900">Cota 2026</span>
          <span className="rounded bg-[#C69B3A]/20 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-[#6E4D10]">
            Ilustração
          </span>
        </div>
        <div className="mt-2.5 space-y-1.5">
          <div className="h-2 w-24 rounded-full bg-emerald-900/20" />
          <div className="h-2 w-20 rounded-full bg-emerald-700/15" />
          <div className="mt-2 flex items-center justify-between border-t border-dashed border-emerald-900/20 pt-2">
            <span className="h-2 w-10 rounded-full bg-[#C69B3A]/40" />
            <span className="h-2 w-8 rounded-full bg-emerald-800/20" />
          </div>
        </div>
      </motion.div>

      {/* Bilhete ilustrativo 3 (frente) */}
      <motion.div
        style={{ y: ticketFrontY }}
        className="absolute bottom-3 left-6 w-36 -rotate-3 rounded-2xl border border-emerald-300/60 bg-white/95 p-3 text-[#064E3B] shadow-2xl sm:bottom-6 sm:left-10 sm:w-44"
      >
        <div className="flex items-center justify-between border-b border-emerald-900/15 pb-1.5">
          <span className="text-[9px] font-bold uppercase tracking-wider text-[#5B1422]">Conexão</span>
          <span className="rounded bg-emerald-900/10 px-1.5 py-0.5 text-[8px] font-semibold uppercase tracking-wide text-emerald-900">
            Ilustração
          </span>
        </div>
        <div className="mt-2 space-y-1.5">
          <div className="h-2 w-28 rounded-full bg-emerald-800/20" />
          <div className="h-2 w-16 rounded-full bg-[#C69B3A]/35" />
          <div className="mt-2 flex gap-1.5">
            <span className="h-3 w-3 rounded-full bg-emerald-500/30" />
            <span className="h-3 w-3 rounded-full bg-emerald-500/30" />
            <span className="h-3 w-3 rounded-full bg-emerald-500/30" />
            <span className="h-3 w-3 rounded-full bg-[#C69B3A]/40" />
          </div>
        </div>
      </motion.div>

      {/* Trevo de quatro folhas em verde esmeralda com volume e iluminação sutis */}
      <motion.div
        style={{ y: cloverY, rotate: cloverRotate }}
        className="relative z-10 drop-shadow-[0_14px_24px_rgba(2,44,34,0.55)]"
      >
        <svg
          width="116"
          height="116"
          viewBox="0 0 120 120"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-24 w-24 sm:h-32 sm:w-32"
        >
          <defs>
            <radialGradient id="cloverLeaf" cx="35%" cy="30%" r="75%">
              <stop offset="0%" stopColor="#6EE7B7" />
              <stop offset="55%" stopColor="#10B981" />
              <stop offset="100%" stopColor="#065F46" />
            </radialGradient>
            <linearGradient id="cloverStem" x1="60" y1="68" x2="72" y2="114" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#34D399" />
              <stop offset="100%" stopColor="#064E3B" />
            </linearGradient>
          </defs>
          {/* Folha superior */}
          <path
            d="M60 56 C44 40, 38 14, 60 18 C82 14, 76 40, 60 56 Z"
            fill="url(#cloverLeaf)"
            stroke="#A7F3D0"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          {/* Folha inferior */}
          <path
            d="M60 60 C76 76, 82 100, 60 96 C38 100, 44 76, 60 60 Z"
            fill="url(#cloverLeaf)"
            stroke="#A7F3D0"
            strokeOpacity="0.35"
            strokeWidth="1.2"
          />
          {/* Folha esquerda */}
          <path
            d="M58 58 C42 74, 16 80, 20 58 C16 36, 42 42, 58 58 Z"
            fill="url(#cloverLeaf)"
            stroke="#A7F3D0"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          {/* Folha direita */}
          <path
            d="M62 58 C78 42, 104 36, 100 58 C104 80, 78 74, 62 58 Z"
            fill="url(#cloverLeaf)"
            stroke="#A7F3D0"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
          {/* Haste curva */}
          <path
            d="M60 62 C60 82, 65 98, 76 111"
            stroke="url(#cloverStem)"
            strokeWidth="4.5"
            strokeLinecap="round"
          />
          {/* Centro iluminado dourado sutil */}
          <circle cx="60" cy="58" r="5" fill="#F3DDA2" fillOpacity="0.85" />
        </svg>
      </motion.div>
    </div>
  );
}

