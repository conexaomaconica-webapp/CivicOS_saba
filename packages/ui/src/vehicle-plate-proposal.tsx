'use client';

import { useRef, useState } from 'react';

const option = 'cm_solicitar_placa';

export function proposalWhatsAppUrl(value: string): URL | null {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    if (url.hostname === 'wa.me' && /^\/\d+\/?$/.test(url.pathname)) return url;
    if (['api.whatsapp.com', 'web.whatsapp.com'].includes(url.hostname) &&
        /^\/send\/?$/.test(url.pathname) && /^\d+$/.test(url.searchParams.get('phone') ?? '')) return url;
  } catch {
    return null;
  }
  return null;
}

export function requestsVehiclePlate(value: string): boolean {
  return proposalWhatsAppUrl(value)?.searchParams.get(option) === '1';
}

export function setVehiclePlateOption(value: string, enabled: boolean): string {
  const url = proposalWhatsAppUrl(value);
  if (!url || (!enabled && !url.searchParams.has(option))) return value;
  if (enabled) url.searchParams.set(option, '1');
  else url.searchParams.delete(option);
  return url.href;
}

export function vehicleProposalHref(value: string, plate: string): string | null {
  const normalized = plate.trim().toUpperCase().replace(/^([A-Z]{3})-/, '$1');
  const url = proposalWhatsAppUrl(value);
  if (!url || url.searchParams.get(option) !== '1' || !/^[A-Z]{3}\d[A-Z0-9]\d{2}$/.test(normalized)) return null;
  url.searchParams.delete(option);
  const message = url.searchParams.get('text');
  url.searchParams.set('text', [message, `Placa: ${normalized}`].filter(Boolean).join('\n'));
  return url.href;
}

export function VehiclePlateProposal({ url, label, className }: { url: string; label: string; className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [plate, setPlate] = useState('');
  const href = vehicleProposalHref(url, plate);
  return <>
    <button type="button" className={className} onClick={() => { setPlate(''); dialog.current?.showModal(); }}>{label}</button>
    <dialog ref={dialog} aria-label="Solicitar proposta com placa" className="vehicle-proposal-dialog m-auto rounded-xl p-5 shadow-lg backdrop:bg-black/50">
      <form onSubmit={event => {
        event.preventDefault();
        if (href) {
          dialog.current?.close();
          window.open(href, '_blank', 'noopener,noreferrer');
        }
      }}>
        <label className="block font-semibold">Placa do carro ou da moto
          <input className="mt-2 block w-full rounded border p-2" autoFocus required maxLength={8}
            autoComplete="off" autoCapitalize="characters" placeholder="ABC1234 ou ABC1D23"
            value={plate} onChange={event => setPlate(event.target.value.toUpperCase())} />
        </label>
        {plate.length >= 7 && !href && <p role="status">Use o formato ABC1234 ou ABC1D23.</p>}
        <div className="mt-4 flex justify-end gap-3">
          <button type="button" onClick={() => dialog.current?.close()}>Cancelar</button>
          <button type="submit" className={className} disabled={!href}>Solicitar proposta</button>
        </div>
      </form>
    </dialog>
  </>;
}
