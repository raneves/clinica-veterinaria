import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ItemContagem } from '../../core/models/relatorio.models';

/** Gráfico de barras horizontais (ranking ou distribuição), acessível: cada barra tem rótulo e valor em texto. */
@Component({
  selector: 'app-barras',
  imports: [DecimalPipe],
  template: `
    @if (itens().length) {
      <div class="barras" role="list">
        @for (b of itens(); track b.rotulo) {
          <div class="linha" role="listitem">
            <span class="rot" [title]="b.rotulo">{{ b.rotulo }}</span>
            <div class="trilho" aria-hidden="true"><div class="barra" [style.width.%]="(b.valor / maior()) * 100"></div></div>
            <span class="num">{{ b.valor }}@if (b.percentual !== undefined && b.percentual !== null) { <small>{{ b.percentual | number: '1.0-1' : 'pt-BR' }}%</small> }</span>
          </div>
        }
      </div>
    } @else { <p class="vazio">{{ vazio() }}</p> }
  `,
  styles: [`
    :host { display: block; }
    .barras { display: flex; flex-direction: column; gap: 10px; }
    .linha { display: grid; grid-template-columns: minmax(120px, 34%) 1fr auto; align-items: center; gap: 12px; }
    .rot { font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .trilho { height: 10px; border-radius: 999px; background: var(--pv-surface-alt); border: 1px solid var(--pv-border); overflow: hidden; }
    .barra { height: 100%; border-radius: 999px; background: var(--pv-primary-600); min-width: 2px; }
    .num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; min-width: 36px; small { font-weight: 400; color: var(--pv-text-muted); margin-left: 6px; } }
    .vazio { color: var(--pv-text-muted); margin: 0; font-size: 13.5px; }
    @media print { .barra { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BarrasComponent {
  readonly itens = input<ItemContagem[]>([]);
  readonly vazio = input('Sem dados no período.');
  protected readonly maior = computed(() => Math.max(1, ...this.itens().map(i => i.valor)));
}
