import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { ItemContagem } from '../../../core/models/relatorio.models';

/** Gráfico de barras horizontais (ranking ou distribuição), acessível: cada barra tem rótulo e valor em texto. */
@Component({
  selector: 'app-barras',
  imports: [DecimalPipe],
  templateUrl: './barras.component.html',
  styleUrl: './barras.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BarrasComponent {
  readonly itens = input<ItemContagem[]>([]);
  readonly vazio = input('Sem dados no período.');
  protected readonly maior = computed(() => Math.max(1, ...this.itens().map(i => i.valor)));
}
