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
import { AuthService } from '../../core/auth/auth.service';
import { podeVerProntuario } from '../../core/auth/acesso';
import { AlunoOpcao, FiltroRelatorio, RelatorioAluno } from '../../core/models/relatorio.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { BarrasComponent } from '../../shared/relatorios/barras/barras.component';
import { descreverFiltro } from '../../shared/relatorios/exportar';
import { FILTRO_INICIAL, FiltroRelatorioComponent } from '../../shared/relatorios/filtro-relatorio/filtro-relatorio.component';

interface Estado { erro: string | null; dados: RelatorioAluno | null; }

@Component({
  selector: 'app-portfolio',
  imports: [
    DatePipe, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatProgressBarModule, MatSelectModule, MatTableModule,
    PageHeaderComponent, StatusBadgeComponent, BarrasComponent, FiltroRelatorioComponent,
  ],
  templateUrl: './portfolio.component.html',
  styleUrl: './portfolio.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PortfolioComponent {
  private readonly service = inject(RelatorioService);
  private readonly auth = inject(AuthService);
  /** Coordenação consulta a produção, mas não abre o prontuário (RNF-04). */
  protected readonly verProntuario = computed(() => podeVerProntuario(this.auth.perfil()));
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
