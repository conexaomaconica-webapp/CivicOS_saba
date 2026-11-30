const maxDatabaseInteger = 2147483647;
const plans = ['esquadro', 'compasso', 'acacia'];

function isDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function toCents(value: string) {
  if (!/^\d{1,8}([,.]\d{1,2})?$/.test(value)) return NaN;
  return Math.round(Number(value.replace(',', '.')) * 100);
}

function isDatabaseInteger(value: number, minimum: number) {
  return Number.isSafeInteger(value) && value >= minimum && value <= maxDatabaseInteger;
}

export function parseCampaignDraft(form: FormData) {
  const read = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };
  const draft = {
    name: read('name'),
    description: read('description'),
    planCode: read('planCode'),
    payInFull: toCents(read('payInFull')),
    installmentTotal: toCents(read('installmentTotal')),
    installments: Number(read('installments')),
    durationMonths: Number(read('durationMonths')),
    maxRedemptions: Number(read('maxRedemptions')),
    startsAt: read('startsAt'),
    endsAt: read('endsAt'),
  };
  if (draft.name.length < 3 || draft.name.length > 100 || draft.description.length > 500
    || !plans.includes(draft.planCode)
    || !isDatabaseInteger(draft.payInFull, 0) || !isDatabaseInteger(draft.installmentTotal, 0)
    || !isDatabaseInteger(draft.installments, 1) || !isDatabaseInteger(draft.durationMonths, 1)
    || !isDatabaseInteger(draft.maxRedemptions, 1)
    || !isDate(draft.startsAt) || !isDate(draft.endsAt) || draft.endsAt < draft.startsAt) {
    return null;
  }
  return draft;
}
