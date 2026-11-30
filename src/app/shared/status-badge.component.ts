import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type TomBadge = 'success' | 'info' | 'warning' | 'danger' | 'brand' | 'neutral';

const TONS: Record<string, TomBadge> = {
  'Validado': 'success', 'Curado': 'success',
  'Em revisão': 'info', 'Melhorou': 'info', 'Em atendimento': 'info',
  'Em andamento': 'warning', 'Rascunho': 'warning', 'Aguardando': 'warning', 'Em tratamento': 'warning',
  'Devolvido': 'danger', 'Atrasado': 'danger', 'Sem resposta': 'danger',
  'Hoje': 'brand', 'Receita controlada': 'brand',
};

/** Selo de situação com cor semântica (ex.: Validado, Em revisão). */
@Component({
  selector: 'app-status-badge',
  template: `<span [class]="tomFinal()">{{ texto() }}</span>`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusBadgeComponent {
  readonly texto = input.required<string>();
  /** Opcional: força a cor quando o texto não está no mapa. */
  readonly tom = input<TomBadge>();
  protected readonly tomFinal = computed<string>(() => `pv-badge ${this.tom() ?? TONS[this.texto()] ?? 'neutral'}`);
}
