// Quadro de atendimentos, com uma aba por situação:
//   Todos        → as 5 colunas lado a lado (estilo Kanban)
//   Em avaliação · Em andamento · Validado · Devolvido · Concluído → só os cartões daquela situação, em grade
// O número sobre cada aba é o total daquela situação (respeita a busca). Trocar de aba carrega só aquela situação.
// A API limita os cartões por coluna; "Ver mais" amplia só a coluna (ou a aba) pedida.
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, model, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, combineLatest, debounceTime, map, of, switchMap, tap } from 'rxjs';
import { AtendimentoListaService, ColunaQuadroId, QuadroAtendimentos } from '../../../core/api/atendimento-lista.service';
import { CartaoAtendimentoComponent } from '../cartao-atendimento/cartao-atendimento.component';

/** Abas do quadro, na ordem em que aparecem. */
const ABAS: { id: ColunaQuadroId | ''; nome: string; icone: string }[] = [
  { id: '', nome: 'Todos', icone: 'view_kanban' },
  { id: 'avaliacao', nome: 'Em avaliação', icone: 'schedule' },
  { id: 'andamento', nome: 'Em andamento', icone: 'play_arrow' },
  { id: 'validado', nome: 'Validado', icone: 'check_circle' },
  { id: 'devolvido', nome: 'Devolvido', icone: 'undo' },
  { id: 'concluido', nome: 'Concluído', icone: 'task_alt' },
];
const ICONES = Object.fromEntries(ABAS.map(a => [a.id, a.icone])) as Record<ColunaQuadroId, string>;
const PASSO = 20;

interface Estado { erro: boolean; dados: QuadroAtendimentos | null; }

@Component({
  selector: 'app-quadro-atendimentos',
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule, MatTabsModule, MatTooltipModule, CartaoAtendimentoComponent],
  templateUrl: './quadro-atendimentos.component.html',
  styleUrl: './quadro-atendimentos.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuadroAtendimentosComponent {
  private readonly service = inject(AtendimentoListaService);
  readonly termo = input('');
  /** Aba aberta: '' = Todos. Two-way (`[(situacao)]`), para a página também saber a aba (ex.: vinda da URL). */
  readonly situacao = model<ColunaQuadroId | ''>('');
  /** "Meus atendimentos": só os do aluno. */
  readonly aluno = input<string | undefined>(undefined);
  /** Total de atendimentos da aba aberta (para o contador da barra). */
  readonly total = output<number>();

  protected readonly abas = ABAS;
  private readonly limites = signal<Partial<Record<ColunaQuadroId, number>>>({});
  private readonly recarga = signal(0);
  /** Enquanto uma consulta está em andamento (troca de aba, busca, "ver mais"). O conteúdo anterior fica visível, esmaecido. */
  protected readonly carregando = signal(true);

  protected readonly estado = toSignal(
    combineLatest([toObservable(this.termo), toObservable(this.situacao), toObservable(this.aluno), toObservable(this.limites), toObservable(this.recarga)]).pipe(
      tap(() => this.carregando.set(true)),
      debounceTime(200),
      switchMap(([q, situacao, aluno, limites]) => this.service.quadro({ q: q.trim() || undefined, situacao, aluno, limites }).pipe(
        map((dados): Estado => ({ erro: false, dados })),
        catchError(() => of<Estado>({ erro: true, dados: null })),
      )),
      tap(e => { this.carregando.set(false); this.total.emit(e.dados?.total ?? 0); }),
    ),
    { initialValue: { erro: false, dados: null } as Estado },
  );

  /** Números das abas: guardam o último valor conhecido, para não piscarem durante a troca de aba. */
  protected readonly totais = computed(() => {
    const d = this.estado().dados;
    return d ? { '': d.totalGeral, ...d.totais } as Record<ColunaQuadroId | '', number> : null;
  });
  protected readonly indiceAba = computed(() => Math.max(0, ABAS.findIndex(a => a.id === this.situacao())));

  constructor() {
    // nova busca ou outra aba: cada coluna volta ao tamanho inicial
    effect(() => { this.termo(); this.situacao(); this.aluno(); this.limites.set({}); });
  }

  protected trocarAba(i: number): void { this.situacao.set(ABAS[i]?.id ?? ''); }
  protected icone(id: ColunaQuadroId): string { return ICONES[id]; }
  protected verMais(id: ColunaQuadroId, atual: number): void { this.limites.update(l => ({ ...l, [id]: atual + PASSO })); }
  recarregar(): void { this.recarga.update(n => n + 1); }
}
