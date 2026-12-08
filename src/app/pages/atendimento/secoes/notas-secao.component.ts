// Comentários da revisão (RF-21) e adendos (RF-22) de uma seção, mostrados no topo dela.
import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DatePipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { AtendimentoClinicoService } from '../../../core/api/atendimento-clinico.service';
import { Comentario, Secao } from '../../../core/models/atendimento.models';
import { AtendimentoStore } from '../atendimento.store';

@Component({
  selector: 'app-notas-secao',
  imports: [DatePipe, MatButtonModule, MatIconModule],
  template: `
    @for (c of comentarios(); track c.id) {
      <div class="nota" [class.resolvida]="c.resolvido" role="note">
        <mat-icon>{{ c.resolvido ? 'task_alt' : 'rate_review' }}</mat-icon>
        <div class="corpo">
          <span class="meta">Revisão · {{ c.autor.nome }} · {{ c.dataHora | date: 'dd/MM/yyyy HH:mm' }}@if (c.resolvido) { · resolvido }</span>
          <span>{{ c.texto }}</span>
        </div>
        @if (!c.resolvido && podeResolver()) { <button mat-button type="button" (click)="resolver(c)">Marcar como resolvido</button> }
      </div>
    }
    @for (a of adendos(); track a.id) {
      <div class="nota adendo" role="note">
        <mat-icon>post_add</mat-icon>
        <div class="corpo"><span class="meta">Adendo · {{ a.autor.nome }}@if (a.autor.crmv) { ({{ a.autor.crmv }}) } · {{ a.dataHora | date: 'dd/MM/yyyy HH:mm' }}</span><span>{{ a.texto }}</span></div>
      </div>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; gap: 8px; &:empty { display: none; } }
    .nota { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: var(--pv-radius-sm); border: 1px solid var(--pv-warning-bd); background: var(--pv-warning-bg); color: var(--pv-warning-fg); font-size: 13.5px;
      mat-icon { flex: none; font-size: 20px; width: 20px; height: 20px; margin-top: 1px; }
      .corpo { flex: 1; display: flex; flex-direction: column; gap: 2px; color: var(--pv-text); }
      .meta { font-size: 12px; color: var(--pv-text-muted); } }
    .nota.resolvida { background: var(--pv-surface-alt); border-color: var(--pv-border); color: var(--pv-text-subtle); .corpo { color: var(--pv-text-muted); } }
    .nota.adendo { background: var(--pv-info-bg); border-color: var(--pv-info-bd); color: var(--pv-info-fg); }
  `],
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
