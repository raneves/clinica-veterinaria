// Indicadores (RF-32 a RF-36), calculados pela API a partir dos atendimentos registrados, com filtros por clínica,
// período e espécie e exportação para Excel. Só dados agregados: nada identifica o responsável (RNF-15).
//   RF-32 produção clínica · RF-33 diagnósticos e terapêutica · RF-34 retorno e adesão · RF-35 pesquisa e ensino ·
//   RF-36 como os responsáveis conheceram a clínica (coordenação e administrador).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { NgTemplateOutlet } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, debounceTime, forkJoin, map, of, switchMap, tap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { EspecieService } from '../../core/api/especie.service';
import { RelatorioService } from '../../core/api/relatorio.service';
import { LinkCartao, podeAcessar } from '../../core/auth/acesso';
import { AuthService } from '../../core/auth/auth.service';
import { Especie } from '../../core/models/clinica.models';
import {
  FiltroRelatorio, ItemContagem, RelatorioAcademico, RelatorioAcompanhamento, RelatorioClinico, RelatorioOrigem, RelatorioProducao,
} from '../../core/models/relatorio.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { BarrasComponent } from '../../shared/relatorios/barras/barras.component';
import { Planilha, descreverFiltro, exportarParaExcel } from '../../shared/relatorios/exportar';
import { FILTRO_INICIAL, FiltroRelatorioComponent } from '../../shared/relatorios/filtro-relatorio/filtro-relatorio.component';
import { hojeIso } from '../../core/util/data';

interface Dados {
  producao: RelatorioProducao; clinicos: RelatorioClinico; acompanhamento: RelatorioAcompanhamento;
  academico: RelatorioAcademico; origem: RelatorioOrigem | null;
}
interface Estado { erro: string | null; dados: Dados | null; }
/** Cartão do topo: abre a lista de origem (se o perfil puder) ou a aba com o detalhe nesta tela. */
interface Cartao { icone: string; valor: string; rotulo: string; link: LinkCartao | null; aba: number; }
/** Abas do grupo, na ordem do template. */
const ABA = { producao: 0, clinicos: 1, acompanhamento: 2, academico: 3 } as const;

@Component({
  selector: 'app-indicadores',
  imports: [
    NgTemplateOutlet, RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, MatTableModule, MatTabsModule, MatTooltipModule,
    PageHeaderComponent, BarrasComponent, FiltroRelatorioComponent,
  ],
  templateUrl: './indicadores.component.html',
  styleUrl: './indicadores.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IndicadoresComponent {
  private readonly service = inject(RelatorioService);
  private readonly auth = inject(AuthService);
  private readonly especies = toSignal(inject(EspecieService).especies$.pipe(catchError(() => of([] as Especie[]))), { initialValue: [] as Especie[] });

  protected readonly filtro = signal<FiltroRelatorio>(FILTRO_INICIAL);
  protected readonly veDocente = computed(() => ['coord', 'admin', 'rt'].includes(this.auth.perfil() ?? ''));
  /** RF-36: relatório de origem é da coordenação (marketing) e do administrador; o pesquisador não vê. */
  private readonly veOrigem = computed(() => ['coord', 'admin', 'rt'].includes(this.auth.perfil() ?? ''));
  protected readonly colunasAcademico = ['rotulo', 'casos', 'pesquisa', 'ensino'];

  protected readonly carregando = signal(true);
  protected readonly estado = toSignal(
    toObservable(this.filtro).pipe(
      debounceTime(150),
      tap(() => this.carregando.set(true)),
      switchMap(f => forkJoin({
        producao: this.service.producao(f), clinicos: this.service.clinicos(f), acompanhamento: this.service.acompanhamento(f),
        academico: this.service.academico(f), origem: this.veOrigem() ? this.service.origem(f) : of(null),
      }).pipe(
        map((dados): Estado => ({ erro: null, dados })),
        catchError(e => of<Estado>({ erro: mensagemDeErro(e, 'Não foi possível calcular os indicadores. Verifique se a API está rodando.'), dados: null })),
        tap(() => this.carregando.set(false)),
      )),
    ),
    { initialValue: { erro: null, dados: null } as Estado },
  );

  /** Aba aberta no grupo de abas (os cartões do topo podem trocar). */
  protected readonly aba = signal<number>(ABA.producao);

  protected readonly cartoes = computed<Cartao[]>(() => {
    const d = this.estado().dados;
    if (!d) return [];
    const perfil = this.auth.perfil();
    // RNF-15: o pesquisador só vê dados agregados; listas com nomes de pacientes/responsáveis não são oferecidas a ele.
    const link = (rota: string, params?: Record<string, string>): LinkCartao | null =>
      perfil !== 'pesquisador' && podeAcessar(perfil, rota) ? { rota, params } : null;
    const a = d.acompanhamento;
    return [
      { icone: 'assignment', valor: String(d.producao.total), rotulo: 'Atendimentos', link: link('/atendimentos'), aba: ABA.producao },
      { icone: 'pets', valor: String(d.producao.pacientes), rotulo: 'Pacientes atendidos', link: link('/animais'), aba: ABA.producao },
      { icone: 'verified', valor: String(d.producao.validados), rotulo: 'Atendimentos validados', link: link('/atendimentos', { situacao: 'Validado' }), aba: ABA.producao },
      { icone: 'event_repeat', valor: this.taxa(a.taxaRetorno), rotulo: `Taxa de retorno (${a.retornosRealizados} de ${a.retornosPrevistos})`, link: link('/retornos'), aba: ABA.acompanhamento },
      { icone: 'thumb_up', valor: this.taxa(a.taxaAdesaoTotal), rotulo: 'Adesão total ao tratamento', link: null, aba: ABA.acompanhamento },
      { icone: 'science', valor: String(d.academico.pesquisa), rotulo: 'Casos disponíveis para pesquisa', link: podeAcessar(perfil, '/pesquisa') ? { rota: '/pesquisa' } : null, aba: ABA.academico },
    ];
  });

  /** Abre a aba do detalhe e rola até ela. */
  protected verAba(i: number): void {
    this.aba.set(i);
    document.getElementById('abas-indicadores')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  protected readonly colunasOrigem = computed(() => ['municipio', ...(this.estado().dados?.origem?.porCanal ?? []).map((_, i) => `c${i}`), 'total']);

  protected taxa(v: number | null): string { return v === null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`; }

  protected exportar(): void {
    const d = this.estado().dados;
    if (!d) return;
    const f = this.filtro();
    const lista = (titulo: string, itens: ItemContagem[], coluna = 'Item'): Planilha =>
      ({ titulo, cabecalho: [coluna, 'Quantidade', '%'], linhas: itens.map(i => [i.rotulo, i.valor, i.percentual ?? null]) });
    const planilhas: Planilha[] = [
      { titulo: 'Resumo', cabecalho: ['Indicador', 'Valor'], linhas: [
        ['Atendimentos', d.producao.total], ['Pacientes atendidos', d.producao.pacientes], ['Atendimentos validados', d.producao.validados],
        ['Retornos previstos', d.acompanhamento.retornosPrevistos], ['Retornos realizados', d.acompanhamento.retornosRealizados],
        ['Taxa de retorno (%)', d.acompanhamento.taxaRetorno], ['Adesão total (%)', d.acompanhamento.taxaAdesaoTotal],
        ['Casos com TCLE', d.academico.comTcle], ['Casos para pesquisa', d.academico.pesquisa], ['Casos para ensino', d.academico.ensino],
      ] },
      lista('Atendimentos por mês', d.producao.porMes, 'Mês'), lista('Casos por espécie', d.producao.porEspecie, 'Espécie'),
      lista('Casos por município', d.producao.porMunicipio, 'Município'), lista('Por tipo de atendimento', d.producao.porTipo, 'Tipo'),
      lista('Diagnósticos mais frequentes', d.clinicos.diagnosticos, 'Diagnóstico'), lista('Princípios ativos mais prescritos', d.clinicos.principiosAtivos, 'Princípio ativo'),
      lista('Classes terapêuticas', d.clinicos.classes, 'Classe'), lista('Adesão ao tratamento', d.acompanhamento.adesao, 'Adesão'),
      lista('Desfecho dos casos', d.acompanhamento.desfechos, 'Desfecho'),
      { titulo: 'Pesquisa e ensino por espécie', cabecalho: ['Espécie', 'Casos', 'Pesquisa', 'Ensino'], linhas: d.academico.porEspecie.map(x => [x.rotulo, x.casos, x.pesquisa, x.ensino]) },
    ];
    if (d.origem) {
      const canais = d.origem.porCanal.map(c => c.rotulo);
      planilhas.push(lista('Como conheceram a clínica', d.origem.porCanal, 'Canal'), {
        titulo: 'Origem por município', cabecalho: ['Município', ...canais, 'Total'],
        linhas: d.origem.porMunicipio.map(m => [m.municipio, ...canais.map(c => m.canais[c] ?? 0), m.total]),
      });
    }
    exportarParaExcel(`indicadores-${hojeIso()}`, planilhas, this.descricao(f));
  }

  private descricao(f: FiltroRelatorio): string {
    return descreverFiltro({
      clinica: this.auth.clinicas().find(c => c.id === f.clinicaId)?.nome ?? 'todas as minhas clínicas',
      de: f.de, ate: f.ate, especie: this.especies().find(e => e.id === f.especieId)?.nome,
    });
  }
}
