'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  Loader2,
  Mail,
  Save,
  UserRound,
} from 'lucide-react';
import { createAdminAdvertiserAction } from '@/lib/admin/admin-advertiser-create-service';
import { createAdminBusinessCategoryAction } from '@/lib/admin/admin-businesses-service';
import { formatCpfCnpj, formatPhone } from '@/lib/onboarding/onboarding-validation';
import { getCommercialPlanName } from '@/lib/admin/approval-display';

interface Option { id: string; name: string }
interface PlanOption { code: string; title: string }

export default function AdvertiserCreateForm({
  tenantId,
  categories: initialCategories,
  plans,
}: {
  tenantId: string;
  categories: Option[];
  plans: PlanOption[];
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState<string>('');
  const [cnpjCpf, setCnpjCpf] = useState('');
  const [phone, setPhone] = useState('');
  const [categories, setCategories] = useState<Option[]>(initialCategories);
  const [categoryId, setCategoryId] = useState('');
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [savingCategory, setSavingCategory] = useState(false);
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Cria a categoria só se ainda não existir (a ação devolve a existente quando o nome já está no catálogo) e a seleciona.
  async function handleCreateCategory() {
    setCategoryError(null);
    const name = newCategoryName.trim().replace(/\s+/g, ' ');
    const existing = categories.find((item) => item.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setCategoryId(existing.id);
      setNewCategoryName('');
      setAddingCategory(false);
      return;
    }
    setSavingCategory(true);
    const result = await createAdminBusinessCategoryAction(tenantId, name);
    setSavingCategory(false);
    if (!result.success || !result.category) {
      setCategoryError(result.error ?? 'Não foi possível criar a categoria.');
      return;
    }
    const created = result.category;
    setCategories((current) => [...current.filter((item) => item.id !== created.id), created].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
    setCategoryId(created.id);
    setNewCategoryName('');
    setAddingCategory(false);
  }


  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    const data = new FormData(event.currentTarget);
    const temporaryPassword = String(data.get('temporaryPassword') ?? '');
    const confirmTemporaryPassword = String(data.get('confirmTemporaryPassword') ?? '');
    if (temporaryPassword !== confirmTemporaryPassword) {
      setError('A confirmação da senha temporária não confere.');
      setLoading(false);
      return;
    }

    const result = await createAdminAdvertiserAction({
      tenantId: String(data.get('tenantId') || tenantId),
      responsibleName: String(data.get('responsibleName') ?? ''),
      responsibleEmail: String(data.get('responsibleEmail') ?? ''),
      temporaryPassword,
      tradingName: String(data.get('tradingName') ?? ''),
      legalName: String(data.get('legalName') ?? ''),
      cnpj: cnpjCpf || String(data.get('cnpj') ?? ''),
      phone: phone || String(data.get('phone') ?? ''),
      categoryId: String(data.get('categoryId') ?? ''),
      planCode: selectedPlan,
    });

    if (!result.success || !result.businessId) {
      setError(result.error ?? 'Empresa criada, mas não foi possível identificar o cadastro.');
      setLoading(false);
      return;
    }

    router.push(`/admin/empresas/${result.businessId}/vinculo-maconico`);
    router.refresh();
  }

  const inputClass =
    'w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm text-stone-900 outline-none focus:border-[#3B0B14] focus:ring-2 focus:ring-[#3B0B14]/10';

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <input type="hidden" name="tenantId" value={tenantId} />

      {/* Dados do Responsável */}
      <section className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs">
        <h2 className="mb-4 flex items-center gap-2 font-serif text-lg font-bold text-stone-900">
          <UserRound className="h-5 w-5 text-[#3B0B14]" /> Responsável pelo anúncio
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Nome completo
            <input required name="responsibleName" className={inputClass} />
          </label>
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            E-mail
            <input required type="email" name="responsibleEmail" className={inputClass} />
          </label>
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Senha temporária
            <input
              required
              minLength={8}
              type={showPassword ? 'text' : 'password'}
              name="temporaryPassword"
              autoComplete="new-password"
              className={inputClass}
            />
          </label>
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Confirmar senha temporária
            <input
              required
              minLength={8}
              type={showPassword ? 'text' : 'password'}
              name="confirmTemporaryPassword"
              autoComplete="new-password"
              className={inputClass}
            />
          </label>
        </div>
        <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-xs font-semibold text-stone-600">
          <input
            type="checkbox"
            checked={showPassword}
            onChange={(event) => setShowPassword(event.target.checked)}
          />{' '}
          Mostrar senha
        </label>
        <p className="mt-3 flex items-center gap-1.5 text-xs text-stone-500">
          <Mail className="h-3.5 w-3.5" /> Para contas novas, o acesso é liberado com esta senha e marcado para troca.
          Se o e-mail já existir, a senha atual não será alterada.
        </p>
      </section>

      {/* Dados da Empresa & Plano */}
      <section className="rounded-2xl border border-stone-300 bg-white p-5 shadow-xs space-y-4">
        <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-stone-900">
          <Building2 className="h-5 w-5 text-[#3B0B14]" /> Dados da empresa e plano
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Nome fantasia
            <input required name="tradingName" className={inputClass} />
          </label>
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Razão social
            <input required name="legalName" className={inputClass} />
          </label>
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            CNPJ ou CPF
            <input
              required
              name="cnpj"
              value={cnpjCpf}
              onChange={(e) => setCnpjCpf(formatCpfCnpj(e.target.value))}
              inputMode="numeric"
              placeholder="000.000.000-00 ou 00.000.000/0000-00"
              className={inputClass}
            />
          </label>
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Telefone / WhatsApp
            <input
              name="phone"
              value={phone}
              onChange={(e) => setPhone(formatPhone(e.target.value))}
              inputMode="tel"
              placeholder="(00) 00000-0000"
              className={inputClass}
            />
          </label>
          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Categoria Principal *
            <select required name="categoryId" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputClass}>
              <option value="">Selecione a categoria principal</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
            <p className="text-[11px] font-normal text-stone-500">
              Esta é a categoria de destaque exibida nos cards da vitrine. Categorias secundárias adicionais podem ser vinculadas no Prontuário 360 da empresa.
            </p>
            {!addingCategory ? (
              <button
                type="button"
                onClick={() => setAddingCategory(true)}
                className="mt-1 text-xs font-bold text-[#3B0B14] underline underline-offset-2 hover:text-[#5d1523]"
              >
                Não encontrou? Cadastrar nova categoria
              </button>
            ) : (
              <div className="mt-2 space-y-2 rounded-xl border border-stone-300 bg-stone-50 p-3">
                <input
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                  placeholder="Nome da nova categoria (3 a 80 caracteres)"
                  maxLength={80}
                  className={inputClass}
                />
                {categoryError && <p className="text-xs font-semibold text-rose-700" role="alert">{categoryError}</p>}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCreateCategory}
                    disabled={savingCategory || newCategoryName.trim().length < 3}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B0B14] px-3 py-1.5 text-xs font-bold text-[#C9A227] disabled:opacity-60"
                  >
                    {savingCategory && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Criar e selecionar
                  </button>
                  <button
                    type="button"
                    onClick={() => { setAddingCategory(false); setCategoryError(null); setNewCategoryName(''); }}
                    className="rounded-lg bg-stone-200 px-3 py-1.5 text-xs font-bold text-stone-700"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </label>

          <label className="space-y-1.5 text-xs font-bold text-stone-700">
            Plano comercial
            <select
              required
              name="planCode"
              value={selectedPlan}
              onChange={(e) => setSelectedPlan(e.target.value)}
              className={inputClass}
            >
              <option value="">Selecione o plano</option>
              {plans.map((item) => (
                <option key={item.code} value={item.code}>
                  {getCommercialPlanName(item.code || item.title)}
                </option>
              ))}
            </select>
          </label>
        </div>

      </section>

      {error && (
        <div role="alert" className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          {error}
        </div>
      )}

      <div className="flex justify-end gap-3">
        <Link
          href="/admin/empresas"
          className="rounded-xl border border-stone-300 bg-white px-5 py-2.5 text-sm font-bold text-stone-700 hover:bg-stone-50"
        >
          Cancelar
        </Link>
        <button
          disabled={loading}
          className="flex items-center gap-2 rounded-xl bg-[#3B0B14] px-5 py-2.5 text-sm font-extrabold text-[#C9A227] disabled:opacity-60 shadow-sm hover:brightness-110 transition-all"
        >
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          Cadastrar anunciante
        </button>
      </div>
    </form>
  );
}
