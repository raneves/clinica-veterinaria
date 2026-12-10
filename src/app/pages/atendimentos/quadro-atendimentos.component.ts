// Quadro de atendimentos: um card por atendimento, em colunas por situação (estilo Kanban).
// Em avaliação = enviado à revisão do professor · Em andamento · Validado (com retorno previsto ainda não feito) ·
// Devolvido · Concluído (validado e sem pendências). A API agrupa e limita cada coluna; "Ver mais" amplia só aquela coluna.
// Passar o mouse (ou o foco do teclado) na foto do animal ou do responsável mostra os detalhes.
import { DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, output, signal } from '@angular/core';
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
  template: `
    @let e = estado();
    @if (e.carregando) { <mat-progress-bar mode="indeterminate" aria-label="Carregando atendimentos" /> }
    @if (e.erro) {
      <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar os atendimentos. Verifique se a API está rodando.</p>
        <button mat-flat-button (click)="recarregar()">Tentar novamente</button></div>
    } @else if (e.dados; as d) {
      <div class="quadro">
        @for (col of d.colunas; track col.id) {
          <section [class]="'coluna ' + col.id" [attr.aria-label]="col.nome + ': ' + col.total">
            <header class="cab" [matTooltip]="col.descricao" matTooltipPosition="above">
              <span class="ic" aria-hidden="true"><mat-icon>{{ icone(col.id) }}</mat-icon></span>
              <h2>{{ col.nome }}</h2>
              <span class="qtd num">{{ col.total }}</span>
            </header>

            @for (c of col.cards; track c.id) {
              <article class="card">
                <div class="topo">
                  <a class="numero num" [routerLink]="['/atendimentos', c.numero]">{{ c.numero }}</a>
                  <span class="selo"><span class="ponto"></span>{{ col.nome }}</span>
                </div>

                <div class="meio">
                  <div class="pessoa">
                    <button type="button" class="av" [attr.aria-label]="'Detalhes de ' + (c.animal?.nome ?? 'paciente')"
                            [attr.aria-describedby]="'tip-a-' + c.id">
                      <app-avatar [fotoId]="c.animal?.fotoId" tipo="animal" [tamanho]="52" [nome]="c.animal?.nome ?? ''" />
                      <span class="tip" role="tooltip" [id]="'tip-a-' + c.id">
                        <b>{{ c.animal?.nome ?? '—' }}</b>
                        <span>{{ c.animal?.especie }} · {{ c.animal?.raca }}</span>
                        <span>{{ c.animal?.sexo }}@if (c.animal?.idade) { · {{ c.animal?.idade }} }@if (c.animal?.pesoKg) { · {{ c.animal?.pesoKg | number: '1.1-2' : 'pt-BR' }} kg }</span>
                        @if (c.animal?.prontuario) { <span class="sub">Prontuário {{ c.animal?.prontuario }}</span> }
                        @if (c.queixa) { <span class="sub">Queixa: {{ c.queixa }}</span> }
                        @if (c.alunos) { <span class="sub">Aluno: {{ c.alunos }}</span> }
                      </span>
                    </button>
                    @if (c.animal) {
                      <a class="nome" [routerLink]="['/ficha-animal', c.animal.id]">{{ c.animal.nome }}</a>
                      <span class="papel">{{ c.animal.especie }} · {{ c.animal.raca }}</span>
                    } @else { <span class="nome">—</span> }
                  </div>

                  <div class="pessoa resp">
                    <button type="button" class="av" [attr.aria-label]="'Detalhes de ' + (c.responsavel?.nome ?? 'responsável')"
                            [attr.aria-describedby]="'tip-r-' + c.id">
                      <app-avatar [fotoId]="c.responsavel?.fotoId" tipo="pessoa" [tamanho]="52" [nome]="c.responsavel?.nome ?? ''" />
                      <span class="tip" role="tooltip" [id]="'tip-r-' + c.id">
                        <b>{{ c.responsavel?.nome ?? '—' }}</b>
                        @if (c.responsavel?.telefone) { <span>{{ c.responsavel?.telefone | telefone }}</span> }
                        @if (c.responsavel?.municipio) { <span>{{ c.responsavel?.municipio }}/{{ c.responsavel?.uf }}</span> }
                        <span class="sub">{{ c.responsavel?.pacientes }} {{ c.responsavel?.pacientes === 1 ? 'paciente' : 'pacientes' }}@if (c.responsavel?.desde) { · cliente desde {{ c.responsavel?.desde | date: 'MM/yyyy' }} }</span>
                      </span>
                    </button>
                    @if (c.responsavel) {
                      <a class="nome" [routerLink]="['/responsaveis', c.responsavel.id, 'editar']">{{ c.responsavel.nome }}</a>
                    } @else { <span class="nome">—</span> }
                    <span class="papel">Tutor</span>
                  </div>
                </div>

                <div class="rodape">
                  <span class="data"><mat-icon aria-hidden="true">event</mat-icon>{{ c.data | date: 'dd/MM/yyyy' }}@if (c.tipo === 'Retorno') { <mat-icon class="tipo" matTooltip="Retorno" aria-label="Retorno">event_repeat</mat-icon> }</span>
                  <a mat-icon-button class="abrir" [routerLink]="['/atendimentos', c.numero]" [attr.aria-label]="'Abrir atendimento ' + c.numero" matTooltip="Abrir atendimento">
                    <mat-icon>open_in_new</mat-icon></a>
                </div>
              </article>
            } @empty {
              <p class="vazio">Nenhum atendimento.</p>
            }

            @if (col.total > col.cards.length) {
              <button mat-button class="mais" type="button" (click)="verMais(col.id, col.cards.length)">
                <mat-icon>expand_more</mat-icon>Ver mais ({{ col.total - col.cards.length }})</button>
            }
          </section>
        }
      </div>
    }
  `,
  styles: [`
    :host { display: block; }
    // 5 colunas a partir de ~1366 px de tela; em telas menores as colunas quebram linha (sem rolagem lateral, que cortaria os detalhes)
    .quadro { display: grid; grid-template-columns: repeat(auto-fit, minmax(196px, 1fr)); gap: 12px; align-items: start; padding: 12px; }

    // cores de cada situação (pastel): fundo da coluna, card, borda, selo e texto
    .coluna { --fundo: #EAF2FC; --cartao: #F7FAFE; --borda: #CFE0F5; --selo: #DCEAFB; --cor: #2F6DB5; --texto: #1F4F8A;
      background: var(--fundo); border: 1px solid var(--borda); border-radius: 18px; padding: 10px; display: flex; flex-direction: column; gap: 10px; min-width: 0; }
    .andamento { --fundo: #FDF5DC; --cartao: #FFFBEE; --borda: #F0DFA6; --selo: #FBEBB8; --cor: #B07E00; --texto: #704C00; }
    .validado { --fundo: #E7F5EC; --cartao: #F5FBF7; --borda: #C7E6D1; --selo: #D3EFDD; --cor: #2E8A55; --texto: #1D5E39; }
    .devolvido { --fundo: #FCEBEC; --cartao: #FFF7F7; --borda: #F2CBCE; --selo: #F9D9DB; --cor: #C0392B; --texto: #922A20; }
    .concluido { --fundo: #F1ECFA; --cartao: #FAF8FE; --borda: #DCD1F1; --selo: #E6DDF7; --cor: #6B4FB3; --texto: #4F3A8C; }

    .cab { display: flex; align-items: center; gap: 8px; padding: 2px 2px; }
    .cab .ic { width: 28px; height: 28px; border-radius: 10px; background: #fff; color: var(--cor); display: inline-flex; align-items: center; justify-content: center; flex: none;
      box-shadow: 0 1px 2px rgba(0, 0, 0, .06); mat-icon { font-size: 20px; width: 20px; height: 20px; } }
    .cab h2 { margin: 0; flex: 1; min-width: 0; font-size: 14.5px; font-weight: 700; color: var(--texto); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .cab .qtd { min-width: 28px; height: 26px; padding: 0 8px; box-sizing: border-box; border-radius: 13px; background: #fff; color: var(--texto); font-size: 13px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center; }

    .card { background: var(--cartao); border: 1px solid var(--borda); border-radius: 14px; padding: 12px 12px 6px; display: flex; flex-direction: column; gap: 10px;
      box-shadow: 0 1px 2px rgba(60, 20, 40, .06), 0 3px 8px rgba(60, 20, 40, .05); transition: transform .16s ease, box-shadow .16s ease; }
    .card:hover, .card:focus-within { transform: translateY(-3px); box-shadow: 0 10px 24px rgba(60, 20, 40, .14), 0 2px 6px rgba(60, 20, 40, .08); }
    @media (prefers-reduced-motion: reduce) { .card { transition: none; } .card:hover, .card:focus-within { transform: none; } }

    .topo { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px 6px; }
    .numero { font-size: 12.5px; font-weight: 600; letter-spacing: -.02em; color: var(--pv-text); text-decoration: none; white-space: nowrap; &:hover { text-decoration: underline; } }
    .selo { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 7px; border-radius: 11px; background: var(--selo); color: var(--texto);
      font-size: 10.5px; font-weight: 600; white-space: nowrap; .ponto { width: 6px; height: 6px; border-radius: 50%; background: var(--cor); } }

    .meio { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
    .pessoa { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; min-width: 0; }
    .resp { border-left: 1px solid var(--borda); }
    .nome { margin-top: 4px; max-width: 100%; font-size: 14px; font-weight: 700; color: var(--pv-text); text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      &:hover { text-decoration: underline; } }
    .papel { max-width: 100%; font-size: 11.5px; color: var(--pv-text-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .av { position: relative; padding: 0; border: 0; background: none; border-radius: 50%; cursor: default; line-height: 0;
      app-avatar { border-radius: 50%; box-shadow: 0 0 0 3px #fff, 0 2px 6px rgba(0, 0, 0, .12); }
      &:focus-visible { outline: 3px solid var(--pv-primary-300); outline-offset: 3px; } }
    .tip { display: none; position: absolute; bottom: calc(100% + 10px); left: 50%; transform: translateX(-50%); z-index: 30; width: 220px; padding: 12px 14px; border-radius: 12px;
      background: #2A1B23; color: #fff; text-align: left; font-size: 12.5px; line-height: 1.5; box-shadow: 0 8px 24px rgba(0, 0, 0, .25); flex-direction: column;
      b { font-size: 15px; } .sub { color: #D9C3CE; }
      &::after { content: ''; position: absolute; top: 100%; left: 50%; margin-left: -7px; border: 7px solid transparent; border-top-color: #2A1B23; } }
    .av:hover .tip, .av:focus-visible .tip { display: flex; }

    .rodape { display: flex; align-items: center; justify-content: space-between; padding-top: 4px; border-top: 1px dashed var(--borda); }
    .data { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--pv-text-muted); white-space: nowrap; mat-icon { font-size: 16px; width: 16px; height: 16px; } .tipo { color: var(--texto); } }
    .abrir { color: var(--texto); }
    .vazio { margin: 4px; color: var(--pv-text-muted); font-size: 13px; text-align: center; }
    .mais { align-self: center; color: var(--texto); }
  `],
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
