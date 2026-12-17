// Quadro de atendimentos: um card por atendimento, em colunas por situação (estilo Kanban).
// Em avaliação = enviado à revisão do professor · Em andamento · Validado (com retorno previsto ainda não feito) ·
// Devolvido · Concluído (validado e sem pendências). A API agrupa e limita cada coluna; "Ver mais" amplia só aquela coluna.
// Passar o mouse (ou o foco do teclado) na foto do animal ou do responsável mostra os detalhes.
import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, effect, inject, input, output, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { catchError, combineLatest, debounceTime, map, of, switchMap, tap } from 'rxjs';
import { AtendimentoListaService, ColunaQuadroId, QuadroAtendimentos } from '../../core/api/atendimento-lista.service';
import { TelefonePipe } from '../../shared/formato.pipes';
import { AvatarComponent } from '../../shared/avatar.component';

const ICONES: Record<ColunaQuadroId, string> = {
  avaliacao: 'schedule', andamento: 'play_arrow', validado: 'check_circle', devolvido: 'undo', concluido: 'task_alt',
};
const PASSO = 20;

interface Estado { carregando: boolean; erro: boolean; dados: QuadroAtendimentos | null; }

@Component({
  selector: 'app-quadro-atendimentos',
  imports: [DatePipe, DecimalPipe, RouterLink, MatButtonModule, MatIconModule, MatProgressBarModule, MatTooltipModule, TelefonePipe, AvatarComponent],
  templateUrl: './quadro-atendimentos.component.html',
  styleUrl: './quadro-atendimentos.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QuadroAtendimentosComponent {
  private readonly service = inject(AtendimentoListaService);
  readonly termo = input('');
  readonly situacao = input<ColunaQuadroId | ''>('');
  /** "Meus atendimentos": só os do aluno. */
  readonly aluno = input<string | undefined>(undefined);
  /** Total de atendimentos encontrados (para o contador da barra). */
  readonly total = output<number>();

  private readonly limites = signal<Partial<Record<ColunaQuadroId, number>>>({});
  private readonly recarga = signal(0);

  protected readonly estado = toSignal(
    combineLatest([toObservable(this.termo), toObservable(this.situacao), toObservable(this.aluno), toObservable(this.limites), toObservable(this.recarga)]).pipe(
      debounceTime(250),
      switchMap(([q, situacao, aluno, limites]) => this.service.quadro({ q: q.trim() || undefined, situacao, aluno, limites }).pipe(
        map((dados): Estado => ({ carregando: false, erro: false, dados })),
        catchError(() => of<Estado>({ carregando: false, erro: true, dados: null })),
      )),
      tap(e => this.total.emit(e.dados?.total ?? 0)),
    ),
    { initialValue: { carregando: true, erro: false, dados: null } as Estado },
  );

  constructor() {
    // nova busca ou filtro: volta cada coluna ao tamanho inicial
    effect(() => { this.termo(); this.situacao(); this.aluno(); this.limites.set({}); });
  }

  protected icone(id: ColunaQuadroId): string { return ICONES[id]; }
  protected verMais(id: ColunaQuadroId, atual: number): void { this.limites.update(l => ({ ...l, [id]: atual + PASSO })); }
  recarregar(): void { this.recarga.update(n => n + 1); }
}
