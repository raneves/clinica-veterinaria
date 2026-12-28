// RF-38: gestão docente (coordenação). Por professor: atendimentos supervisionados, validados, pendentes de revisão,
// devolvidos, tempo médio entre o envio à revisão e a validação e a pendência mais antiga. Filtros por clínica e período.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { catchError, debounceTime, map, of, switchMap, tap } from 'rxjs';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { RelatorioService } from '../../core/api/relatorio.service';
import { LinkCartao, podeAcessar } from '../../core/auth/acesso';
import { AuthService } from '../../core/auth/auth.service';
import { FiltroRelatorio, LinhaDocente } from '../../core/models/relatorio.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { descreverFiltro, exportarParaExcel } from '../../shared/relatorios/exportar';
import { FILTRO_INICIAL, FiltroRelatorioComponent } from '../../shared/relatorios/filtro-relatorio/filtro-relatorio.component';
import { hojeIso } from '../../core/util/data';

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
  imports: [RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, MatTableModule, MatTooltipModule, PageHeaderComponent, FiltroRelatorioComponent],
  templateUrl: './gestao-docente.component.html',
  styleUrl: './gestao-docente.component.css',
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

  /** Totais do topo. Cada um abre a lista de atendimentos filtrada; se o perfil não abre essa lista, o total fica só informativo. */
  protected readonly cartoes = computed(() => {
    const t = this.totais();
    if (!t) return [];
    const link = (rota: string, situacao?: string): LinkCartao | null =>
      podeAcessar(this.auth.perfil(), rota) ? { rota, params: situacao ? { situacao } : undefined } : null;
    return [
      { valor: t.supervisionados, rotulo: 'supervisionados', link: link('/atendimentos'), alerta: false },
      { valor: t.validados, rotulo: 'validados', link: link('/atendimentos', 'Validado'), alerta: false },
      { valor: t.pendentes, rotulo: 'aguardando revisão', link: link('/revisao'), alerta: t.pendentes > 0 },
      { valor: t.devolvidos, rotulo: 'devolvidos ao aluno', link: link('/atendimentos', 'Devolvido'), alerta: false },
    ];
  });

  protected exportar(): void {
    const l = this.estado().linhas ?? [];
    const f = this.filtro();
    exportarParaExcel(`gestao-docente-${hojeIso()}`, [{
      titulo: 'Gestão docente',
      cabecalho: ['Professor', 'CRMV', 'Supervisionados', 'Validados', 'Pendentes', 'Devolvidos', 'Em andamento', 'Tempo médio até validar (h)', 'Pendência mais antiga (h)'],
      linhas: l.map(p => [p.professor, p.crmv, p.supervisionados, p.validados, p.pendentes, p.devolvidos, p.emAndamento, p.tempoMedioHoras, p.pendenteMaisAntigoHoras]),
    }], descreverFiltro({ clinica: this.auth.clinicas().find(c => c.id === f.clinicaId)?.nome ?? 'todas as minhas clínicas', de: f.de, ate: f.ate }));
  }
}
