import { FormControl } from '@angular/forms';
import {
  cnpjValido,
  cpfValido,
  maiorDeIdade,
  soDigitos,
  validarCpf,
  validarMaioridade,
} from './validadores';

describe('validadores', () => {
  it('soDigitos remove a máscara', () => {
    expect(soDigitos('529.982.247-25')).toBe('52998224725');
    expect(soDigitos(null)).toBe('');
  });

  it('cpfValido confere os dígitos verificadores', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('529.982.247-24')).toBe(false);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cpfValido('123')).toBe(false);
  });

  it('cnpjValido confere os dígitos verificadores', () => {
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('11.222.333/0001-80')).toBe(false);
    expect(cnpjValido('00.000.000/0000-00')).toBe(false);
  });

  it('maiorDeIdade considera o dia exato do 18º aniversário', () => {
    const hoje = new Date(2026, 11, 19);
    expect(maiorDeIdade('2008-12-19', hoje)).toBe(true);
    expect(maiorDeIdade('2008-12-20', hoje)).toBe(false);
    expect(maiorDeIdade('19/12/2008', hoje)).toBe(false);
  });

  it('validadores de formulário ignoram campo vazio', () => {
    expect(validarCpf(new FormControl(''))).toBeNull();
    expect(validarCpf(new FormControl('111.111.111-11'))).toEqual({ cpf: true });
    expect(validarMaioridade(new FormControl(''))).toBeNull();
  });
});
