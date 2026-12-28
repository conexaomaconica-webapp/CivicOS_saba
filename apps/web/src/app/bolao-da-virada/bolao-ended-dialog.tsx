'use client';

import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  onConsult: () => void;
}

/** Popup de encerramento. O <dialog> nativo cuida de foco, tecla Esc e restauração. */
export function BolaoEndedDialog({ open, onClose, onConsult }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="bolao-ended-title"
      aria-describedby="bolao-ended-text"
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-3xl border border-[#C69B3A] bg-white p-6 text-[#2A1419] shadow-2xl backdrop:bg-black/60"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="bolao-ended-title" className="text-lg font-bold text-[#5B1422]">
          Vendas encerradas 🍀
        </h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-[#7A6267]">
          <X className="h-5 w-5" />
        </button>
      </div>
      <div id="bolao-ended-text" className="mt-3 space-y-3 text-sm leading-relaxed">
        <p>As vendas do Bolão Conexão entre Irmãos — Mega da Virada foram encerradas.</p>
        <p>
          Agradecemos a todos os irmãos que participaram. Desejamos boa sorte a todos que adquiriram suas cotas!
        </p>
        <p>
          Quem já possui uma solicitação pode continuar consultando sua participação. Os detalhes dos jogos e dos
          recibos serão informados pela organização nos canais do respectivo bolão.
        </p>
      </div>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={onConsult}
          className="rounded-xl bg-[#064E3B] px-4 py-3 text-xs font-bold text-white hover:bg-[#043927] sm:flex-1"
        >
          Consultar minha participação
        </button>
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-[#D9C7A3] px-4 py-3 text-xs font-bold text-[#5B1422] sm:flex-1"
        >
          Continuar na página
        </button>
      </div>
    </dialog>
  );
}
