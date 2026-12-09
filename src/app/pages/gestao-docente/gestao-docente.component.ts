// RF-38: gestão docente (coordenação). Por professor: atendimentos supervisionados, validados, pendentes de revisão,
// devolvidos, tempo médio entre o envio à revisão e a validação e a pendência mais antiga. Filtros por clínica e período.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, map, of, switchMap, tap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RelatorioService } from '../../core/api/relatorio.service';
import { AuthService } from '../../core/auth.service';
import { FiltroRelatorio, LinhaDocente } from '../../core/models/relatorio.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { descreverFiltro, exportarParaExcel } from '../../shared/relatorios/exportar';
import { FILTRO_INICIAL, FiltroRelatorioComponent } from '../../shared/relatorios/filtro-relatorio.component';

/** "45 min", "3,5 h", "2,1 dias". */
export function duracao(horas: number | null): string {
  if (horas === null) return '—';
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`;
  if (horas < 48) return `${horas.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h`;
  return `${(horas / 24).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} dias`;
}

interface Estado { erro: string | null; linhas: LinhaDocente[] | null; }

@Component({
  selector: 'app-gestao-docente',
  imports: [MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, MatTableModule, MatTooltipModule, PageHeaderComponent, FiltroRelatorioComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Gestão docente" subtitulo="Atendimentos supervisionados, validados e pendentes por professor, com o tempo médio até a validação."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Gestão docente' }]">
        <button mat-stroked-button (click)="exportar()" [disabled]="!estado().linhas?.length"><mat-icon>download</mat-icon>Exportar para Excel</button>
      </app-page-header>

      <mat-card class="filtro"><app-filtro-relatorio [(filtro)]="filtro" [comEspecie]="false" /></mat-card>

      @let e = estado();
      @if (totais(); as t) {
        <div class="mini">
          <div><b>{{ t.supervisionados }}</b><span>supervisionados</span></div>
          <div><b>{{ t.validados }}</b><span>validados</span></div>
          <div [class.alerta]="t.pendentes > 0"><b>{{ t.pendentes }}</b><span>aguardando revisão</span></div>
          <div><b>{{ t.devolvidos }}</b><span>devolvidos ao aluno</span></div>
        </div>
      }
      <mat-card>
        @if (carregando()) { <mat-progress-bar mode="indeterminate" aria-label="Calculando" /> }
        @if (e.erro) {
          <div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>{{ e.erro }}</p></div>
        } @else if (e.linhas; as lista) {
          <div class="pv-table-wrap">
            <table mat-table [dataSource]="lista">
              <ng-container matColumnDef="professor"><th mat-header-cell *matHeaderCellDef>Professor</th>
                <td mat-cell *matCellDef="let p"><b>{{ p.professor }}</b>@if (p.crmv) { <span class="cell-sub">{{ p.crmv }}</span> }</td></ng-container>
              <ng-container matColumnDef="supervisionados"><th mat-header-cell *matHeaderCellDef class="right">Supervisionados</th><td mat-cell *matCellDef="let p" class="num right">{{ p.supervisionados }}</td></ng-container>
              <ng-container matColumnDef="validados"><th mat-header-cell *matHeaderCellDef class="right">Validados</th><td mat-cell *matCellDef="let p" class="num right">{{ p.validados }}</td></ng-container>
              <ng-container matColumnDef="pendentes"><th mat-header-cell *matHeaderCellDef class="right">Pendentes</th>
                <td mat-cell *matCellDef="let p" class="num right" [class.alerta]="p.pendentes > 0">{{ p.pendentes }}</td></ng-container>
              <ng-container matColumnDef="devolvidos"><th mat-header-cell *matHeaderCellDef class="right">Devolvidos</th><td mat-cell *matCellDef="let p" class="num right">{{ p.devolvidos }}</td></ng-container>
              <ng-container matColumnDef="tempoMedio"><th mat-header-cell *matHeaderCellDef class="right" matTooltip="Do envio à revisão até a validação">Tempo médio até validar</th>
                <td mat-cell *matCellDef="let p" class="num right">{{ duracao(p.tempoMedioHoras) }}@if (p.validacoesMedidas) { <span class="cell-sub">{{ p.validacoesMedidas }} {{ p.validacoesMedidas === 1 ? 'validação medida' : 'validações medidas' }}</span> }</td></ng-container>
              <ng-container matColumnDef="maisAntigo"><th mat-header-cell *matHeaderCellDef class="right">Pendência mais antiga</th>
                <td mat-cell *matCellDef="let p" class="num right">{{ duracao(p.pendenteMaisAntigoHoras) }}</td></ng-container>
              <tr mat-header-row *matHeaderRowDef="colunas"></tr>
              <tr mat-row *matRowDef="let row; columns: colunas"></tr>
            </table>
            @if (!lista.length) { <p class="vazio">Nenhum atendimento supervisionado no período.</p> }
          </div>
          <p class="nota">O tempo só é medido em atendimentos enviados à revisão pelo sistema. Atendimentos importados de antes não têm essa data.</p>
        }
      </mat-card>
    </div>
  `,
  styles: [`
    :host { display: block; }
    .filtro { padding: 14px 16px; }
    .right { text-align: right; }
    td.alerta { color: var(--pv-warning-fg); font-weight: 700; }
    .vazio, .nota { color: var(--pv-text-muted); font-size: 13px; padding: 12px 16px; margin: 0; }
    .mini { display: flex; flex-wrap: wrap; gap: 12px; > div { display: flex; flex-direction: column; padding: 10px 16px; border-radius: var(--pv-radius); background: var(--pv-surface); border: 1px solid var(--pv-border); min-width: 150px; }
      b { font-size: 22px; font-variant-numeric: tabular-nums; } span { font-size: 12.5px; color: var(--pv-text-muted); }
      .alerta { background: var(--pv-warning-bg); border-color: var(--pv-warning-bd); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class GestaoDocenteComponent {
  private readonly service = inject(RelatorioService);
  private readonly auth = inject(AuthService);
  protected readonly colunas = ['professor', 'supervisionados', 'validados', 'pendentes', 'devolvidos', 'tempoMedio', 'maisAntigo'];
  protected readonly duracao = duracao;
  protected readonly filtro = signal<FiltroRelatorio>(FILTRO_INICIAL);
  protected readonly carregando = signal(true);

  protected readonly estado = toSignal(toObservable(this.filtro).pipe(
    debounceTime(150),
    tap(() => this.carregando.set(true)),
    switchMap(f => this.service.docente(f).pipe(
      map((r): Estado => ({ erro: null, linhas: r.professores })),
      catchError(e => of<Estado>({ erro: mensagemDeErro(e, 'Não foi possível carregar os dados. Verifique se a API está rodando.'), linhas: null })),
      tap(() => this.carregando.set(false)),
    )),
  ), { initialValue: { erro: null, linhas: null } as Estado });

  protected readonly totais = computed(() => {
    const l = this.estado().linhas;
    if (!l?.length) return null;
    const soma = (k: 'supervisionados' | 'validados' | 'pendentes' | 'devolvidos') => l.reduce((s, x) => s + x[k], 0);
    return { supervisionados: soma('supervisionados'), validados: soma('validados'), pendentes: soma('pendentes'), devolvidos: soma('devolvidos') };
  });

  protected exportar(): void {
    const l = this.estado().linhas ?? [];
    const f = this.filtro();
    exportarParaExcel(`gestao-docente-${new Date().toISOString().slice(0, 10)}`, [{
      titulo: 'Gestão docente',
      cabecalho: ['Professor', 'CRMV', 'Supervisionados', 'Validados', 'Pendentes', 'Devolvidos', 'Em andamento', 'Tempo médio até validar (h)', 'Pendência mais antiga (h)'],
      linhas: l.map(p => [p.professor, p.crmv, p.supervisionados, p.validados, p.pendentes, p.devolvidos, p.emAndamento, p.tempoMedioHoras, p.pendenteMaisAntigoHoras]),
    }], descreverFiltro({ clinica: this.auth.clinicas().find(c => c.id === f.clinicaId)?.nome ?? 'todas as minhas clínicas', de: f.de, ate: f.ate }));
  }
}
