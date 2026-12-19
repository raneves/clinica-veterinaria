import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MarcaInstituicaoComponent, SIMBOLO_INSTITUICAO } from './marca-instituicao.component';

describe('MarcaInstituicaoComponent', () => {
  let fixture: ComponentFixture<MarcaInstituicaoComponent>;
  const img = (): HTMLImageElement => fixture.nativeElement.querySelector('img');
  const quadro = (): HTMLElement => fixture.nativeElement.querySelector('.quadro');

  beforeEach(() => {
    fixture = TestBed.createComponent(MarcaInstituicaoComponent);
    fixture.detectChanges();
  });

  it('mostra o símbolo da instituição com texto alternativo', () => {
    expect(img().getAttribute('src')).toBe(SIMBOLO_INSTITUICAO.src);
    expect(img().alt).toBe('Unopar');
  });

  it('usa o tamanho padrão de 40px', () => {
    expect(quadro().style.width).toBe('40px');
    expect(quadro().style.height).toBe('40px');
  });

  it('aceita tamanho e texto alternativo informados', () => {
    fixture.componentRef.setInput('tamanho', 28);
    fixture.componentRef.setInput('alt', '');
    fixture.detectChanges();
    expect(quadro().style.width).toBe('28px');
    expect(img().getAttribute('alt')).toBe('');
  });
});
