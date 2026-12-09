// Indicadores (RF-32 a RF-36), calculados pela API a partir dos atendimentos registrados, com filtros por clínica,
// período e espécie e exportação para Excel. Só dados agregados: nada identifica o responsável (RNF-15).
//   RF-32 produção clínica · RF-33 diagnósticos e terapêutica · RF-34 retorno e adesão · RF-35 pesquisa e ensino ·
//   RF-36 como os responsáveis conheceram a clínica (coordenação e administrador).
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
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
import { AuthService } from '../../core/auth.service';
import { Especie } from '../../core/models/clinica.models';
import {
  FiltroRelatorio, ItemContagem, RelatorioAcademico, RelatorioAcompanhamento, RelatorioClinico, RelatorioOrigem, RelatorioProducao,
} from '../../core/models/relatorio.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { BarrasComponent } from '../../shared/relatorios/barras.component';
import { Planilha, descreverFiltro, exportarParaExcel } from '../../shared/relatorios/exportar';
import { FILTRO_INICIAL, FiltroRelatorioComponent } from '../../shared/relatorios/filtro-relatorio.component';

interface Dados {
  producao: RelatorioProducao; clinicos: RelatorioClinico; acompanhamento: RelatorioAcompanhamento;
  academico: RelatorioAcademico; origem: RelatorioOrigem | null;
}
interface Estado { erro: string | null; dados: Dados | null; }

@Component({
  selector: 'app-indicadores',
  imports: [
    RouterLink, MatButtonModule, MatCardModule, MatIconModule, MatProgressBarModule, MatTableModule, MatTabsModule, MatTooltipModule,
    PageHeaderComponent, BarrasComponent, FiltroRelatorioComponent,
  ],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Indicadores" subtitulo="Calculados a partir dos atendimentos registrados. Nomes, telefones e endereços de responsáveis não aparecem aqui."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Indicadores' }]">
        <button mat-stroked-button (click)="exportar()" [disabled]="!estado().dados"><mat-icon>download</mat-icon>Exportar para Excel</button>
        @if (veDocente()) { <a mat-stroked-button routerLink="/gestao-docente"><mat-icon>school</mat-icon>Gestão docente</a> }
      </app-page-header>

      <mat-card class="filtro"><app-filtro-relatorio [(filtro)]="filtro" /></mat-card>

      @let e = estado();
      @if (carregando()) { <mat-progress-bar mode="indeterminate" aria-label="Calculando indicadores" /> }
      @if (e.erro) {
        <mat-card><div class="pv-state erro" role="alert"><mat-icon>error</mat-icon><p>{{ e.erro }}</p></div></mat-card>
      } @else if (e.dados; as d) {
        <div class="stats">
          <mat-card class="stat"><span class="ic"><mat-icon>assignment</mat-icon></span><div><b>{{ d.producao.total }}</b><span>Atendimentos</span></div></mat-card>
          <mat-card class="stat"><span class="ic"><mat-icon>pets</mat-icon></span><div><b>{{ d.producao.pacientes }}</b><span>Pacientes atendidos</span></div></mat-card>
          <mat-card class="stat"><span class="ic"><mat-icon>verified</mat-icon></span><div><b>{{ d.producao.validados }}</b><span>Atendimentos validados</span></div></mat-card>
          <mat-card class="stat"><span class="ic"><mat-icon>event_repeat</mat-icon></span>
            <div><b>{{ taxa(d.acompanhamento.taxaRetorno) }}</b><span>Taxa de retorno ({{ d.acompanhamento.retornosRealizados }} de {{ d.acompanhamento.retornosPrevistos }})</span></div></mat-card>
          <mat-card class="stat"><span class="ic"><mat-icon>thumb_up</mat-icon></span>
            <div><b>{{ taxa(d.acompanhamento.taxaAdesaoTotal) }}</b><span>Adesão total ao tratamento</span></div></mat-card>
          <mat-card class="stat"><span class="ic"><mat-icon>science</mat-icon></span><div><b>{{ d.academico.pesquisa }}</b><span>Casos disponíveis para pesquisa</span></div></mat-card>
        </div>

        <mat-card>
          <mat-tab-group mat-stretch-tabs="false" animationDuration="0ms">
            <mat-tab label="Produção clínica">
              <div class="tab-body grade">
                <section><h3>Atendimentos por mês</h3><app-barras [itens]="d.producao.porMes" /></section>
                <section><h3>Casos por espécie</h3><app-barras [itens]="d.producao.porEspecie" /></section>
                <section><h3>Casos por município</h3><p class="nota">Município do responsável: mostra o alcance regional da clínica.</p><app-barras [itens]="d.producao.porMunicipio" /></section>
                <section><h3>Primeira consulta, retorno e nova consulta</h3><app-barras [itens]="d.producao.porTipo" />
                  @if (d.producao.porClinica.length > 1) { <h3 class="mt">Por clínica</h3><app-barras [itens]="d.producao.porClinica" /> }</section>
              </div>
            </mat-tab>

            <mat-tab label="Diagnósticos e terapêutica">
              <div class="tab-body">
                <p class="nota">{{ d.clinicos.comDiagnostico }} de {{ d.clinicos.atendimentos }} atendimentos com diagnóstico principal ou suspeita ·
                  {{ d.clinicos.itensPrescritos }} itens prescritos (assinados), {{ d.clinicos.controleEspecial }} de controle especial.</p>
                <div class="grade">
                  <section><h3>Diagnósticos mais frequentes</h3><app-barras [itens]="d.clinicos.diagnosticos" /></section>
                  <section><h3>Princípios ativos mais prescritos</h3><app-barras [itens]="d.clinicos.principiosAtivos" /></section>
                  <section><h3>Classes terapêuticas</h3><app-barras [itens]="d.clinicos.classes" /></section>
                </div>
              </div>
            </mat-tab>

            <mat-tab label="Retorno e adesão">
              <div class="tab-body">
                <div class="mini">
                  <div><b>{{ d.acompanhamento.retornosPrevistos }}</b><span>retornos previstos</span></div>
                  <div><b>{{ d.acompanhamento.retornosRealizados }}</b><span>realizados</span></div>
                  <div class="alerta"><b>{{ d.acompanhamento.retornosNaoRealizados }}</b><span>não realizados (vencidos)</span></div>
                  <div><b>{{ d.acompanhamento.retornosAguardando }}</b><span>aguardando a data</span></div>
                </div>
                <p class="nota">Taxa de retorno = retornos realizados ÷ retornos previstos. Adesão registrada nos atendimentos de retorno ({{ d.acompanhamento.retornosComAdesao }} de {{ d.acompanhamento.retornos }}).</p>
                <div class="grade">
                  <section><h3>Adesão ao tratamento</h3><app-barras [itens]="d.acompanhamento.adesao" vazio="Nenhum retorno com adesão registrada no período." /></section>
                  <section><h3>Desfecho dos casos</h3><app-barras [itens]="d.acompanhamento.desfechos" vazio="Nenhum desfecho registrado no período." /></section>
                  <section><h3>Motivos de adesão parcial ou não adesão</h3><app-barras [itens]="d.acompanhamento.motivosNaoAdesao" vazio="Nenhum motivo registrado." /></section>
                </div>
              </div>
            </mat-tab>

            <mat-tab label="Pesquisa e ensino">
              <div class="tab-body">
                <div class="mini">
                  <div><b>{{ d.academico.casos }}</b><span>casos atendidos</span></div>
                  <div><b>{{ d.academico.comTcle }}</b><span>com TCLE assinado</span></div>
                  <div><b>{{ d.academico.pesquisa }}</b><span>autorizados para pesquisa</span></div>
                  <div><b>{{ d.academico.ensino }}</b><span>autorizados para ensino</span></div>
                </div>
                <p class="nota">Só contam casos com TCLE e a autorização correspondente. Atendimentos validados desses casos:
                  {{ d.academico.atendimentosValidadosPesquisa }} para pesquisa e {{ d.academico.atendimentosValidadosEnsino }} para ensino.</p>
                <div class="pv-table-wrap">
                  <table mat-table [dataSource]="d.academico.porEspecie">
                    <ng-container matColumnDef="rotulo"><th mat-header-cell *matHeaderCellDef>Espécie</th><td mat-cell *matCellDef="let x">{{ x.rotulo }}</td></ng-container>
                    <ng-container matColumnDef="casos"><th mat-header-cell *matHeaderCellDef class="right">Casos</th><td mat-cell *matCellDef="let x" class="num right">{{ x.casos }}</td></ng-container>
                    <ng-container matColumnDef="pesquisa"><th mat-header-cell *matHeaderCellDef class="right">Pesquisa</th><td mat-cell *matCellDef="let x" class="num right">{{ x.pesquisa }}</td></ng-container>
                    <ng-container matColumnDef="ensino"><th mat-header-cell *matHeaderCellDef class="right">Ensino</th><td mat-cell *matCellDef="let x" class="num right">{{ x.ensino }}</td></ng-container>
                    <tr mat-header-row *matHeaderRowDef="colunasAcademico"></tr>
                    <tr mat-row *matRowDef="let row; columns: colunasAcademico"></tr>
                  </table>
                  @if (!d.academico.porEspecie.length) { <p class="nota vazio">Sem casos no período.</p> }
                </div>
              </div>
            </mat-tab>

            @if (d.origem; as o) {
              <mat-tab label="Origem dos responsáveis">
                <div class="tab-body">
                  <p class="nota">{{ o.responsaveis }} responsáveis com atendimento no período. Cada responsável conta uma vez.</p>
                  <div class="grade">
                    <section><h3>Como conheceram a clínica</h3><app-barras [itens]="o.porCanal" /></section>
                    <section><h3>"Outro": respostas mais comuns</h3><app-barras [itens]="o.outros" vazio="Nenhuma resposta em Outro." /></section>
                  </div>
                  <h3>Por município</h3>
                  <div class="pv-table-wrap">
                    <table mat-table [dataSource]="o.porMunicipio">
                      <ng-container matColumnDef="municipio"><th mat-header-cell *matHeaderCellDef>Município</th><td mat-cell *matCellDef="let x">{{ x.municipio }}</td></ng-container>
                      @for (c of o.porCanal; track c.rotulo) {
                        <ng-container [matColumnDef]="'c' + $index"><th mat-header-cell *matHeaderCellDef class="right">{{ c.rotulo }}</th><td mat-cell *matCellDef="let x" class="num right">{{ x.canais[c.rotulo] || '—' }}</td></ng-container>
                      }
                      <ng-container matColumnDef="total"><th mat-header-cell *matHeaderCellDef class="right">Total</th><td mat-cell *matCellDef="let x" class="num right"><b>{{ x.total }}</b></td></ng-container>
                      <tr mat-header-row *matHeaderRowDef="colunasOrigem()"></tr>
                      <tr mat-row *matRowDef="let row; columns: colunasOrigem()"></tr>
                    </table>
                  </div>
                </div>
              </mat-tab>
            }
          </mat-tab-group>
        </mat-card>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .filtro { padding: 14px 16px; }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; }
    .stat { flex-direction: row; align-items: center; gap: 14px; padding: 16px 18px; }
    .stat .ic { width: 42px; height: 42px; border-radius: 12px; display: inline-flex; align-items: center; justify-content: center; background: var(--pv-primary-50); color: var(--pv-primary-700); flex: none; }
    .stat div { display: flex; flex-direction: column; min-width: 0; }
    .stat b { font-size: 24px; line-height: 1.1; font-variant-numeric: tabular-nums; }
    .stat span:not(.ic) { color: var(--pv-text-muted); font-size: 13px; }
    .tab-body { padding: 16px 20px 22px; display: flex; flex-direction: column; gap: 14px; }
    .grade { display: grid; grid-template-columns: repeat(auto-fit, minmax(340px, 1fr)); gap: 22px 32px; }
    h3 { margin: 0 0 10px; font-size: 14.5px; font-weight: 600; } h3.mt { margin-top: 18px; }
    .nota { margin: 0 0 8px; color: var(--pv-text-muted); font-size: 13px; } .vazio { padding: 12px 0; }
    .mini { display: flex; flex-wrap: wrap; gap: 12px; > div { display: flex; flex-direction: column; padding: 10px 16px; border-radius: var(--pv-radius); background: var(--pv-surface-alt); border: 1px solid var(--pv-border); min-width: 150px; }
      b { font-size: 22px; font-variant-numeric: tabular-nums; } span { font-size: 12.5px; color: var(--pv-text-muted); }
      .alerta { background: var(--pv-warning-bg); border-color: var(--pv-warning-bd); } }
    .right { text-align: right; }
  `],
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
    exportarParaExcel(`indicadores-${new Date().toISOString().slice(0, 10)}`, planilhas, this.descricao(f));
  }

  private descricao(f: FiltroRelatorio): string {
    return descreverFiltro({
      clinica: this.auth.clinicas().find(c => c.id === f.clinicaId)?.nome ?? 'todas as minhas clínicas',
      de: f.de, ate: f.ate, especie: this.especies().find(e => e.id === f.especieId)?.nome,
    });
  }
}
