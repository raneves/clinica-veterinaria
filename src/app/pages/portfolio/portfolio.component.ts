// RF-37: relatório de produção acadêmica por aluno (portfólio). O aluno vê só os próprios atendimentos; coordenação,
// professor, RT e administrador escolhem o aluno. Atendimentos, espécies e diagnósticos vistos, com exportação em PDF
// (Imprimir > Salvar como PDF: a página sai sem menu, só com o relatório).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, combineLatest, debounceTime, map, of, switchMap, tap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { RelatorioService } from '../../core/api/relatorio.service';
import { AuthService } from '../../core/auth.service';
import { AlunoOpcao, FiltroRelatorio, RelatorioAluno } from '../../core/models/relatorio.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';
import { BarrasComponent } from '../../shared/relatorios/barras.component';
import { descreverFiltro } from '../../shared/relatorios/exportar';
import { FILTRO_INICIAL, FiltroRelatorioComponent } from '../../shared/relatorios/filtro-relatorio.component';

interface Estado { erro: string | null; dados: RelatorioAluno | null; }

@Component({
  selector: 'app-portfolio',
  imports: [
    DatePipe, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatProgressBarModule, MatSelectModule, MatTableModule,
    PageHeaderComponent, StatusBadgeComponent, BarrasComponent, FiltroRelatorioComponent,
  ],
  template: `
    <div class="pv-page">
      <div class="nao-imprimir">
        <app-page-header [titulo]="ehAluno() ? 'Meu portfólio' : 'Produção por aluno'"
                         [subtitulo]="ehAluno() ? 'Seus atendimentos, espécies e diagnósticos vistos, para comprovar a prática clínica.' : 'Atendimentos, espécies e diagnósticos vistos por aluno.'"
                         [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: ehAluno() ? 'Meu portfólio' : 'Produção por aluno' }]">
          @if (ehAluno()) { <a mat-stroked-button routerLink="/meus-atendimentos"><mat-icon>assignment</mat-icon>Meus atendimentos</a> }
          <button mat-flat-button (click)="imprimir()" [disabled]="!estado().dados"><mat-icon>picture_as_pdf</mat-icon>Exportar PDF</button>
        </app-page-header>

        <mat-card class="filtro">
          @if (!ehAluno()) {
            <mat-form-field subscriptSizing="dynamic" class="aluno">
              <mat-label>Aluno</mat-label>
              <mat-select [value]="alunoId()" (selectionChange)="alunoId.set($event.value)">
                @for (a of alunos(); track a.id) { <mat-option [value]="a.id">{{ a.nome }}@if (!a.ativo) { (inativo) }</mat-option> }
                @empty { <mat-option disabled>Nenhum aluno nas suas clínicas.</mat-option> }
              </mat-select>
            </mat-form-field>
          }
          <app-filtro-relatorio [(filtro)]="filtro" />
        </mat-card>
      </div>

      @let e = estado();
      @if (carregando()) { <mat-progress-bar class="nao-imprimir" mode="indeterminate" aria-label="Carregando" /> }
      @if (e.erro) {
        <mat-card><div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>{{ e.erro }}</p></div></mat-card>
      } @else if (!ehAluno() && !alunoId()) {
        <mat-card><div class="pv-state"><mat-icon>school</mat-icon><p>Escolha o aluno.</p></div></mat-card>
      } @else if (e.dados; as d) {
        <article class="relatorio">
          <header class="cabecalho">
            <div>
              <h2>{{ d.aluno.nome }}</h2>
              <p>@if (d.aluno.turma) { Turma {{ d.aluno.turma }} · } @if (d.aluno.semestre) { {{ d.aluno.semestre }}º semestre · } {{ filtroTexto() }}</p>
            </div>
            <p class="emitido">Prontuário Vet · emitido em {{ agora | date: "dd/MM/yyyy 'às' HH:mm" }}</p>
          </header>

          <div class="mini">
            <div><b>{{ d.total }}</b><span>atendimentos</span></div>
            <div><b>{{ d.validados }}</b><span>validados pelo professor</span></div>
            <div><b>{{ d.pacientes }}</b><span>pacientes</span></div>
            <div><b>{{ d.porEspecie.length }}</b><span>espécies</span></div>
          </div>

          <div class="grade">
            <section><h3>Espécies atendidas</h3><app-barras [itens]="d.porEspecie" /></section>
            <section><h3>Diagnósticos vistos</h3><app-barras [itens]="d.porDiagnostico" /></section>
            <section><h3>Tipo de atendimento</h3><app-barras [itens]="d.porTipo" /></section>
          </div>

          <h3>Atendimentos</h3>
          <div class="pv-table-wrap">
            <table mat-table [dataSource]="d.atendimentos">
              <ng-container matColumnDef="data"><th mat-header-cell *matHeaderCellDef>Data</th><td mat-cell *matCellDef="let a" class="num">{{ a.data | date: 'dd/MM/yyyy' }}</td></ng-container>
              <ng-container matColumnDef="numero"><th mat-header-cell *matHeaderCellDef>Atendimento</th>
                <td mat-cell *matCellDef="let a"><a class="num" [routerLink]="['/atendimentos', a.numero]">{{ a.numero }}</a><span class="cell-sub">{{ a.tipo }}</span></td></ng-container>
              <ng-container matColumnDef="paciente"><th mat-header-cell *matHeaderCellDef>Paciente</th><td mat-cell *matCellDef="let a">{{ a.paciente }}<span class="cell-sub">{{ a.especie }}</span></td></ng-container>
              <ng-container matColumnDef="diagnostico"><th mat-header-cell *matHeaderCellDef>Diagnóstico</th><td mat-cell *matCellDef="let a">{{ a.diagnostico }}</td></ng-container>
              <ng-container matColumnDef="professor"><th mat-header-cell *matHeaderCellDef>Professor</th><td mat-cell *matCellDef="let a">{{ a.professores }}</td></ng-container>
              <ng-container matColumnDef="situacao"><th mat-header-cell *matHeaderCellDef>Situação</th><td mat-cell *matCellDef="let a"><app-status-badge [texto]="a.status" /></td></ng-container>
              <tr mat-header-row *matHeaderRowDef="colunas"></tr>
              <tr mat-row *matRowDef="let row; columns: colunas"></tr>
            </table>
            @if (!d.atendimentos.length) { <p class="vazio">Nenhum atendimento no período.</p> }
          </div>
        </article>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .filtro { padding: 14px 16px; display: flex; flex-direction: column; gap: 12px; }
    .aluno { width: 320px; max-width: 100%; }
    .relatorio { display: flex; flex-direction: column; gap: 18px; padding: 20px 22px; background: var(--pv-surface); border: 1px solid var(--pv-border); border-radius: var(--pv-radius-lg); }
    .cabecalho { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 8px; border-bottom: 2px solid var(--pv-primary-700); padding-bottom: 10px;
      h2 { margin: 0; font-size: 20px; } p { margin: 2px 0 0; color: var(--pv-text-muted); font-size: 13px; } .emitido { align-self: flex-end; } }
    .mini { display: flex; flex-wrap: wrap; gap: 12px; > div { display: flex; flex-direction: column; padding: 10px 16px; border-radius: var(--pv-radius); background: var(--pv-surface-alt); border: 1px solid var(--pv-border); min-width: 140px; }
      b { font-size: 22px; font-variant-numeric: tabular-nums; } span { font-size: 12.5px; color: var(--pv-text-muted); } }
    .grade { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 22px 32px; }
    h3 { margin: 0 0 10px; font-size: 14.5px; font-weight: 600; }
    .vazio { color: var(--pv-text-muted); font-size: 13px; padding: 12px 16px; margin: 0; }
    @media print {
      .nao-imprimir { display: none !important; }
      .relatorio { border: 0; padding: 0; }
      .grade { grid-template-columns: 1fr 1fr; }
      tr { break-inside: avoid; }
    }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortfolioComponent {
  private readonly service = inject(RelatorioService);
  private readonly auth = inject(AuthService);
  protected readonly ehAluno = computed(() => this.auth.perfil() === 'aluno');
  protected readonly colunas = ['data', 'numero', 'paciente', 'diagnostico', 'professor', 'situacao'];
  protected readonly filtro = signal<FiltroRelatorio>(FILTRO_INICIAL);
  protected readonly alunoId = signal<number | null>(null);
  protected readonly carregando = signal(false);
  protected readonly agora = new Date();

  protected readonly alunos = toSignal(
    this.service.alunos().pipe(
      tap(l => { if (!this.ehAluno() && l.length === 1) this.alunoId.set(l[0].id); }),
      catchError(() => of([] as AlunoOpcao[])),
    ),
    { initialValue: [] as AlunoOpcao[] },
  );

  protected readonly estado = toSignal(combineLatest([toObservable(this.filtro), toObservable(this.alunoId)]).pipe(
    debounceTime(150),
    switchMap(([f, alunoId]) => {
      if (!this.ehAluno() && !alunoId) return of<Estado>({ erro: null, dados: null });
      this.carregando.set(true);
      return this.service.aluno(alunoId, f).pipe(
        map((dados): Estado => ({ erro: null, dados })),
        catchError(e => of<Estado>({ erro: mensagemDeErro(e, 'Não foi possível carregar o relatório. Verifique se a API está rodando.'), dados: null })),
        tap(() => this.carregando.set(false)),
      );
    }),
  ), { initialValue: { erro: null, dados: null } as Estado });

  protected readonly filtroTexto = computed(() => {
    const f = this.filtro();
    return descreverFiltro({ clinica: this.auth.clinicas().find(c => c.id === f.clinicaId)?.nome ?? 'todas', de: f.de, ate: f.ate });
  });

  protected imprimir(): void { window.print(); }
}
