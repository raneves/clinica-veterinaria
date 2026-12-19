import { calcularVolume, unidadeVolume } from './secao-prescricao.component';

describe('calcularVolume (RF-18)', () => {
  it('dose mg/kg com concentração mg/mL', () => {
    // 10 mg/kg × 5 kg ÷ 50 mg/mL = 1 mL
    expect(calcularVolume(10, 'mg/kg', 5, 50, 'mg/mL')).toEqual({ valor: 1, unidade: 'mL' });
  });

  it('converte mcg/kg para mg', () => {
    // 500 mcg/kg = 0,5 mg/kg × 10 kg ÷ 5 mg/mL = 1 mL
    expect(calcularVolume(500, 'mcg/kg', 10, 5, 'mg/mL')).toEqual({ valor: 1, unidade: 'mL' });
  });

  it('concentração em % vale 10 mg/mL por ponto', () => {
    // 20 mg/kg × 3 kg ÷ (2% = 20 mg/mL) = 3 mL
    expect(calcularVolume(20, 'mg/kg', 3, 2, '%')).toEqual({ valor: 3, unidade: 'mL' });
  });

  it('arredonda para duas casas', () => {
    expect(calcularVolume(1, 'mg/kg', 1, 3, 'mg/mL')).toEqual({ valor: 0.33, unidade: 'mL' });
  });

  it('não calcula sem peso, com valores inválidos ou unidades incompatíveis', () => {
    expect(calcularVolume(10, 'mg/kg', null, 50, 'mg/mL')).toBeNull();
    expect(calcularVolume(0, 'mg/kg', 5, 50, 'mg/mL')).toBeNull();
    expect(calcularVolume(10, 'UI/kg', 5, 50, 'mg/mL')).toBeNull();
    expect(calcularVolume(10, 'mg/dia', 5, 50, 'mg/mL')).toBeNull();
  });

  it('unidadeVolume segue a concentração', () => {
    expect(unidadeVolume('mg/comprimido')).toBe('comprimido(s)');
    expect(unidadeVolume('xyz')).toBe('');
  });
});
