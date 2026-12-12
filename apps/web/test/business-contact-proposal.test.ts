import { describe, expect, it } from 'vitest';
import { formatPhone, tollFreeNationalDigits, validatePhone } from '@/lib/onboarding/onboarding-validation';
import { requestsVehiclePlate, setVehiclePlateOption, vehicleProposalHref } from '@saas/ui/vehicle-plate-proposal';

describe('contatos 0800 da empresa', () => {
  it.each(['0800 123 4567', '(08) 00123-4567', '+55 800 123 4567'])('aceita %s ao editar o cadastro', value => {
    expect(validatePhone(value)).toBeNull();
    expect(formatPhone(value)).toBe('0800 123 4567');
    expect(tollFreeNationalDigits(value)).toBe('08001234567');
  });

  it('rejeita 0800 incompleto', () => {
    expect(validatePhone('0800 123 456')).toBeTruthy();
  });
});

describe('proposta por placa', () => {
  const original = 'https://wa.me/558001234567?text=Olá%20%26%20obrigado!';
  const enabled = setVehiclePlateOption(original, true);

  it.each(['abc-1234', 'abc1d23'])('mantém o destinatário e a mensagem ao incluir %s', plate => {
    const target = new URL(vehicleProposalHref(enabled, plate)!);
    expect(target.pathname).toBe('/558001234567');
    expect(target.searchParams.get('text')).toBe('Olá & obrigado!\nPlaca: ' + plate.toUpperCase().replace('-', ''));
    expect(requestsVehiclePlate(target.href)).toBe(false);
  });

  it('exige ativação explícita em um link de WhatsApp e uma placa completa', () => {
    expect(requestsVehiclePlate(original)).toBe(false);
    expect(requestsVehiclePlate(setVehiclePlateOption(enabled, false))).toBe(false);
    expect(vehicleProposalHref(enabled, 'ABC')).toBeNull();
    expect(requestsVehiclePlate(enabled.replace('wa.me', 'wa.me.example.org'))).toBe(false);
  });
});
