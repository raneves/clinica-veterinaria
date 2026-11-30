import { AbstractControl, ValidationErrors } from '@angular/forms';

export const soDigitos = (v: unknown): string => String(v ?? '').replace(/\D/g, '');

/** CPF com dígitos verificadores (espelha f_cpf_valido do banco). */
export function cpfValido(valor: unknown): boolean {
  const d = soDigitos(valor);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number): number => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
}

/** CNPJ com dígitos verificadores (espelha f_cnpj_valido). */
export function cnpjValido(valor: unknown): boolean {
  const d = soDigitos(valor);
  if (d.length !== 14 || /^(\d)\1+$/.test(d)) return false;
  const dv = (n: number): number => {
    const pesos = n === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * pesos[i];
    const r = s % 11; return r < 2 ? 0 : 11 - r;
  };
  return dv(12) === Number(d[12]) && dv(13) === Number(d[13]);
}

/** 18 anos ou mais (data ISO yyyy-MM-dd). */
export function maiorDeIdade(iso: string, hoje = new Date()): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a + 18, m - 1, d) <= new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
}

export const validarCpf = (c: AbstractControl): ValidationErrors | null => (!c.value || cpfValido(c.value) ? null : { cpf: true });
export const validarCnpj = (c: AbstractControl): ValidationErrors | null => (!c.value || cnpjValido(c.value) ? null : { cnpj: true });
export const validarMaioridade = (c: AbstractControl): ValidationErrors | null => (!c.value || maiorDeIdade(String(c.value)) ? null : { menor: true });
