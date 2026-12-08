// Lista de atendimentos da clínica. Um só componente atende três telas, escolhidas pelo dado `modo` da rota:
//   todos   → /atendimentos          (todos, com filtro de situação)
//   revisao → /revisao               (fila do professor: só "Em revisão", o mais antigo primeiro)
//   meus    → /meus-atendimentos     (do aluno logado)
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatPaginatorModule } from '@angular/material/paginator';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { environment } from '../../../environments/environment';
import { AtendimentoListaService } from '../../core/api/atendimento-lista.service';
import { AuthService } from '../../core/auth.service';
import { listaPaginada } from '../../shared/lista-paginada';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

export type ModoAtendimentos = 'todos' | 'revisao' | 'meus';

const TEXTOS: Record<ModoAtendimentos, { titulo: string; subtitulo: string; vazio: string }> = {
  todos: { titulo: 'Atendimentos', subtitulo: 'Todos os atendimentos da clínica, do mais recente para o mais antigo.', vazio: 'Nenhum atendimento encontrado.' },
  revisao: { titulo: 'Fila de revisão', subtitulo: 'Atendimentos enviados pelos alunos e aguardando validação. O que espera há mais tempo aparece primeiro.', vazio: 'Nenhum atendimento aguardando revisão.' },
  meus: { titulo: 'Meus atendimentos', subtitulo: 'Histórico dos atendimentos em que você é o aluno responsável.', vazio: 'Você ainda não tem atendimentos.' },
};
/** Aluno de demonstração: no modo demo, quem não é aluno vê os atendimentos dele em "Meus atendimentos". */
const ALUNO_DEMO = 'Ana Lima';

@Component({
  selector: 'app-atendimentos',
  imports: [
    DatePipe, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatPaginatorModule,
    MatProgressBarModule, MatSelectModule, MatTableModule, PageHeaderComponent, StatusBadgeComponent,
  ],
  template: `
    <div class="pv-page">
      <app-page-header [titulo]="texto().titulo" [subtitulo]="texto().subtitulo"
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: texto().titulo }]">
        @if (modo() === 'todos') { <a mat-flat-button routerLink="/atendimentos/novo"><mat-icon>add</mat-icon>Abrir atendimento</a> }
      </app-page-header>

      <mat-card>
        @let s = lista.estado();
        <div class="pv-toolbar-busca">
          <mat-form-field appearance="outline" subscriptSizing="dynamic">
            <mat-icon matPrefix>search</mat-icon>
            <input matInput type="search" placeholder="Buscar por animal, número, diagnóstico ou aluno" aria-label="Buscar atendimento"
                   [value]="lista.termo()" (input)="lista.buscar($any($event.target).value)">
          </mat-form-field>
          @if (modo() === 'todos') {
            <mat-form-field appearance="outline" subscriptSizing="dynamic" class="filtro">
              <mat-label>Situação</mat-label>
              <mat-select [value]="situacao()" (selectionChange)="situacao.set($event.value)">
                <mat-option value="">Todas</mat-option>
                @for (x of situacoes; track x) { <mat-option [value]="x">{{ x }}</mat-option> }
              </mat-select>
            </mat-form-field>
          }
          <span class="muted num">{{ s.total }} {{ s.total === 1 ? 'atendimento' : 'atendimentos' }}</span>
        </div>
        @if (modo() === 'meus' && demo()) {
          <p class="demo-aviso"><mat-icon>info</mat-icon>Modo demonstração: você não é aluno, então esta tela mostra os atendimentos de {{ alunoDemo }}.</p>
        }
        @if (s.carregando) { <mat-progress-bar mode="indeterminate" /> }

        @if (s.erro) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>Não foi possível carregar os atendimentos. Verifique se a API está rodando.</p>
            <button mat-flat-button (click)="lista.recarregar()">Tentar novamente</button></div>
        } @else if (!s.itens.length && !s.carregando) {
          <div class="pv-state"><mat-icon>assignment</mat-icon><p>{{ texto().vazio }}</p></div>
        } @else if (s.itens.length) {
          <div class="pv-table-wrap">
            <table mat-table [dataSource]="s.itens">
              <ng-container matColumnDef="numero"><th mat-header-cell *matHeaderCellDef>Número</th>
                <td mat-cell *matCellDef="let a"><span class="num">{{ a.numero }}</span><span class="cell-sub">{{ a.data | date: 'dd/MM/yyyy' }}</span></td></ng-container>
              <ng-container matColumnDef="paciente"><th mat-header-cell *matHeaderCellDef>Paciente</th>
                <td mat-cell *matCellDef="let a"><a class="paciente" [routerLink]="['/ficha-animal', a.animalId]"><b>{{ a.animal?.nome ?? '—' }}</b></a><span class="cell-sub">{{ a.animal?.especie }}@if (a.animal?.raca) { · {{ a.animal.raca }} }</span></td></ng-container>
              <ng-container matColumnDef="tipo"><th mat-header-cell *matHeaderCellDef>Tipo e diagnóstico</th>
                <td mat-cell *matCellDef="let a">{{ a.tipo }}<span class="cell-sub">{{ a.diagnostico }}</span></td></ng-container>
              <ng-container matColumnDef="equipe"><th mat-header-cell *matHeaderCellDef>Aluno e professor</th>
                <td mat-cell *matCellDef="let a">{{ a.aluno }}<span class="cell-sub">{{ a.professor }}</span></td></ng-container>
              <ng-container matColumnDef="status"><th mat-header-cell *matHeaderCellDef>Situação</th>
                <td mat-cell *matCellDef="let a"><app-status-badge [texto]="a.status" /></td></ng-container>
              <ng-container matColumnDef="acoes"><th mat-header-cell *matHeaderCellDef><span class="sr-only">Ações</span></th>
                <td mat-cell *matCellDef="let a">
                  @if (modo() === 'revisao') { <a mat-flat-button [routerLink]="['/atendimentos', a.numero]">Revisar</a> }
                  @else { <a mat-stroked-button [routerLink]="['/atendimentos', a.numero]"><mat-icon>open_in_new</mat-icon>Abrir</a> }
                </td></ng-container>
              <tr mat-header-row *matHeaderRowDef="colunas"></tr>
              <tr mat-row *matRowDef="let row; columns: colunas"></tr>
            </table>
          </div>
        }
        <mat-paginator [length]="s.total" [pageSize]="lista.tamanho()" [pageIndex]="lista.pagina() - 1"
                       [pageSizeOptions]="[10, 25, 50]" (page)="lista.irPara($event)" showFirstLastButtons aria-label="Paginação" />
      </mat-card>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .filtro { flex: 0 1 220px; }
    .paciente { color: inherit; text-decoration: none; &:hover { text-decoration: underline; } }
    .muted { color: var(--pv-text-muted); font-size: 13.5px; }
    .demo-aviso { display: flex; align-items: center; gap: 8px; margin: 0; padding: 8px 20px; font-size: 13px; color: var(--pv-text-muted);
      mat-icon { font-size: 18px; width: 18px; height: 18px; } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AtendimentosComponent {
  private readonly service = inject(AtendimentoListaService);
  private readonly auth = inject(AuthService);

  /** Vem de `data: { modo }` na rota (withComponentInputBinding). */
  readonly modo = input<ModoAtendimentos>('todos');
  readonly texto = computed(() => TEXTOS[this.modo()]);
  readonly situacoes = ['Em andamento', 'Em revisão', 'Devolvido', 'Validado'];
  readonly alunoDemo = ALUNO_DEMO;
  readonly situacao = signal('');
  readonly colunas = ['numero', 'paciente', 'tipo', 'equipe', 'status', 'acoes'];

  /** No modo demonstração, quem não é aluno enxerga "Meus atendimentos" como o aluno de demonstração. */
  readonly demo = computed(() => environment.modoDemo && this.auth.perfil() !== 'aluno');
  private readonly nomeAluno = computed(() => (this.demo() ? ALUNO_DEMO : (this.auth.usuario()?.nome ?? '')));

  readonly lista = listaPaginada(c => {
    const modo = this.modo();
    return this.service.listar({
      q: c.q, pagina: c.pagina ?? 1, tamanho: c.tamanho ?? 10,
      status: modo === 'revisao' ? 'Em revisão' : modo === 'todos' ? this.situacao() || undefined : undefined,
      aluno: modo === 'meus' ? this.nomeAluno() : undefined,
      maisAntigoPrimeiro: modo === 'revisao',
    });
  });

  constructor() {
    // trocar o filtro de situação volta para a página 1 e consulta de novo
    effect(() => { this.situacao(); untracked(() => { this.lista.buscar(this.lista.termo()); this.lista.recarregar(); }); });
  }
}
