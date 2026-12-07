'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  UserCheck,
  Mail,
  Phone,
  ShieldAlert,
  Send,
  Link2,
  XCircle,
  KeyRound,
  Eye,
  CheckCircle2,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import {
  type AdminAdvertiserAccessDTO,
  linkExistingAdvertiserAccountAction,
  sendAdvertiserAccessInviteAction,
  cancelPendingAdvertiserInviteAction,
  sendAdvertiserPasswordRecoveryAction,
} from '@/lib/admin/admin-advertiser-access-service';

export function AdminAdvertiserAccessPanel({ initialData }: { initialData: AdminAdvertiserAccessDTO }) {
  const [data, setData] = useState(initialData);
  const [emailInput, setEmailInput] = useState(initialData.accessEmail || '');
  const [nameInput, setNameInput] = useState(initialData.advertiserName || '');
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const runAction = async (key: string, fn: () => Promise<{ success: boolean; error?: string }>, okText: string) => {
    setBusy(key);
    setFeedback(null);
    try {
      const res = await fn();
      if (res.success) {
        setFeedback({ ok: true, text: okText });
        if (key === 'cancel') setData((prev) => ({ ...prev, inviteStatus: 'cancelled' }));
        if (key === 'invite') setData((prev) => ({ ...prev, inviteStatus: 'pending', accessEmail: emailInput }));
        if (key === 'link') setData((prev) => ({ ...prev, accountStatus: 'linked', accessEmail: emailInput }));
      } else {
        setFeedback({ ok: false, text: res.error || 'Operação não concluída.' });
      }
    } finally {
      setBusy(null);
    }
  };

  const accountBadge =
    data.accountStatus === 'linked'
      ? { label: 'Conta vinculada', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200' }
      : data.accountStatus === 'admin_conflict'
        ? { label: 'Conflito: titularidade aponta para admin', cls: 'bg-rose-50 text-rose-800 border-rose-200' }
        : { label: 'Conta não vinculada', cls: 'bg-amber-50 text-amber-800 border-amber-200' };

  return (
    <section
      aria-labelledby="acesso-anunciante-heading"
      className="rounded-3xl border border-[#DED5C7] bg-white p-5 sm:p-6 shadow-xs space-y-5 text-left"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#F0EBE2] pb-4">
        <div>
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#96751E] block">
            Titularidade &amp; Segurança • Prontuário 360
          </span>
          <h2 id="acesso-anunciante-heading" className="font-serif text-xl font-bold text-[#4B161B]">
            Acesso do Anunciante
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${accountBadge.cls}`}>
            {data.accountStatus === 'linked' ? <UserCheck className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
            {accountBadge.label}
          </span>
          <Link
            href={`/anunciante?businessId=${data.businessId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4B161B] px-3.5 py-2 text-xs font-bold text-[#F8F5EF] hover:bg-[#5D1523]"
          >
            <Eye className="h-3.5 w-3.5 text-[#C9A227]" />
            <span>Pré-visualizar Portal</span>
          </Link>
        </div>
      </div>

      {data.accountStatus === 'admin_conflict' && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900 flex items-start gap-2.5">
          <ShieldAlert className="h-4 w-4 text-rose-700 shrink-0 mt-0.5" />
          <p>
            Atenção: o campo <code>owner_id</code> desta empresa está vinculado a uma conta administrativa. Vincule a conta real do anunciante ou envie um convite abaixo para corrigir a titularidade sem expor dados do administrador.
          </p>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
        <div className="rounded-2xl bg-[#FDFBF7] border border-[#F0EBE2] p-3.5 space-y-1">
          <span className="text-[11px] font-semibold text-[#625B55]">Nome do Anunciante</span>
          <p className="font-bold text-[#301015]">{data.advertiserName || 'Não informado'}</p>
          <p className="text-[11px] text-[#625B55] inline-flex items-center gap-1">
            <Phone className="h-3 w-3" /> {data.phone || 'Sem telefone'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FDFBF7] border border-[#F0EBE2] p-3.5 space-y-1">
          <span className="text-[11px] font-semibold text-[#625B55] inline-flex items-center gap-1">
            <Mail className="h-3 w-3" /> E-mail de Acesso
          </span>
          <p className="font-bold text-[#301015] break-all">{data.accessEmail || 'Não definido'}</p>
          <p className="text-[11px] text-[#625B55]">
            Ativação: <strong>{data.activationStatus === 'activated' ? 'Ativada' : data.activationStatus === 'awaiting_first_access' ? 'Aguardando 1º acesso' : 'Não vinculada'}</strong>
          </p>
        </div>

        <div className="rounded-2xl bg-[#FDFBF7] border border-[#F0EBE2] p-3.5 space-y-1">
          <span className="text-[11px] font-semibold text-[#625B55]">Convite &amp; Elegibilidade</span>
          <p className="font-bold text-[#301015]">Convite: {data.inviteStatus}</p>
          <p className="text-[11px] text-[#625B55] inline-flex items-center gap-1">
            {data.portalEligible ? <CheckCircle2 className="h-3 w-3 text-emerald-700" /> : <Clock className="h-3 w-3 text-amber-700" />}
            {data.portalEligible ? 'Elegível ao portal completo' : 'Em contratação / pendente'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#FDFBF7] border border-[#F0EBE2] p-3.5 space-y-1">
          <span className="text-[11px] font-semibold text-[#625B55]">Contratação &amp; Auditoria</span>
          <p className="font-bold text-[#301015]">{data.planName} · {data.financialStatus}</p>
          <p className="text-[11px] text-[#625B55]">
            Vínculo: {data.masonicStatus} · Contrato: {data.contractStatus}
          </p>
          {data.adminCreatorEmail && (
            <p className="text-[10px] text-[#625B55] truncate">Criado por: {data.adminCreatorName || data.adminCreatorEmail}</p>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[#F0EBE2] bg-[#FDFBF7] p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-bold text-[#4B161B] mb-1">Nome do Anunciante</label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Nome completo do responsável"
              className="w-full rounded-xl border border-[#DED5C7] bg-white px-3 py-2 text-xs text-[#301015]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-[#4B161B] mb-1">E-mail do Anunciante</label>
            <input
              type="email"
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="anunciante@empresa.com.br"
              className="w-full rounded-xl border border-[#DED5C7] bg-white px-3 py-2 text-xs text-[#301015]"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runAction(
                'link',
                () => linkExistingAdvertiserAccountAction(data.businessId, emailInput),
                'Conta existente vinculada com sucesso.',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#4B161B] bg-white px-3 py-2 text-xs font-bold text-[#4B161B] hover:bg-[#F8F5EF] disabled:opacity-50"
          >
            <Link2 className="h-3.5 w-3.5" /> Vincular conta existente
          </button>

          <button
            type="button"
            disabled={busy !== null}
            onClick={() =>
              runAction(
                'invite',
                () => sendAdvertiserAccessInviteAction(data.businessId, emailInput, nameInput),
                'Convite seguro enviado para o e-mail do anunciante.',
              )
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#4B161B] px-3 py-2 text-xs font-bold text-[#F8F5EF] hover:bg-[#5D1523] disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5 text-[#C9A227]" />
            {data.inviteStatus === 'pending' ? 'Reenviar convite' : 'Enviar convite'}
          </button>

          {data.inviteStatus === 'pending' && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                runAction(
                  'cancel',
                  () => cancelPendingAdvertiserInviteAction(data.businessId),
                  'Convite pendente cancelado.',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-2 text-xs font-bold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              <XCircle className="h-3.5 w-3.5" /> Cancelar convite
            </button>
          )}

          {data.accountStatus === 'linked' && (
            <button
              type="button"
              disabled={busy !== null}
              onClick={() =>
                runAction(
                  'recovery',
                  () => sendAdvertiserPasswordRecoveryAction(data.businessId),
                  'Link seguro de redefinição de senha enviado.',
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#DED5C7] bg-white px-3 py-2 text-xs font-bold text-[#301015] hover:bg-stone-50 disabled:opacity-50"
            >
              <KeyRound className="h-3.5 w-3.5 text-[#96751E]" /> Enviar recuperação de acesso
            </button>
          )}
        </div>

        {feedback && (
          <p className={`text-xs font-semibold ${feedback.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
            {feedback.text}
          </p>
        )}
      </div>
    </section>
  );
}
