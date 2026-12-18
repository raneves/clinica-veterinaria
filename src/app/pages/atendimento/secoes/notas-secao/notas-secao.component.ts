// Comentários da revisão (RF-21) e adendos (RF-22) de uma seção, mostrados no topo dela.
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AtendimentoClinicoService } from '../../../../core/api/atendimento-clinico.service';
import { Comentario, Secao } from '../../../../core/models/atendimento.models';
import { AtendimentoStore } from '../../atendimento.store';

@Component({
  selector: 'app-notas-secao',
  imports: [DatePipe, MatButtonModule, MatIconModule],
  templateUrl: './notas-secao.component.html',
  styleUrl: './notas-secao.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NotasSecaoComponent {
  readonly secao = input.required<Secao>();
  private readonly store = inject(AtendimentoStore);
  private readonly service = inject(AtendimentoClinicoService);
  protected readonly comentarios = computed(() => (this.store.atendimento()?.comentarios ?? []).filter(c => c.secao === this.secao()));
  protected readonly adendos = computed(() => (this.store.atendimento()?.adendos ?? []).filter(c => c.secao === this.secao()));
  protected readonly podeResolver = computed(() => !this.store.validado() && (this.store.ehClinico() || this.store.perfil() === 'recepcao'));

  protected resolver(c: Comentario): void {
    this.service.resolverComentario(this.store.atendimento()!.id, c).subscribe({ next: a => this.store.aplicar(a), error: e => this.store.erro(e) });
  }
}
