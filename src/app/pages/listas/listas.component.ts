// RF-42: espécies, raças, pelagens, diagnósticos, exames e faixas de sinais vitais por espécie, editáveis por tela,
// com histórico de alterações. Item desativado não some dos registros antigos. Faixa alterada vira nova versão.
// Professor, médico-veterinário e RT também incluem exames (observação do RF-04); o restante é do administrador.
// RF-49: cada pelagem indica as raças em que existe (uma raça tem várias pelagens); sem raça marcada, vale para todas.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { BehaviorSubject, catchError, filter, forkJoin, map, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTableModule } from '@angular/material/table';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CatalogoService, ColecaoLista } from '../../core/api/catalogo.service';
import { AuthService } from '../../core/auth.service';
import { FaixaReferencia, ItemLista, ParametroVital, RegistroHistoricoLista } from '../../core/models/atendimento.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { CampoForm } from '../../shared/dialogs/form-dialog.component';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { PageHeaderComponent } from '../../shared/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge.component';

interface DefLista { colecao: ColecaoLista; titulo: string; singular: string; }
const LISTAS: DefLista[] = [
  { colecao: 'especies', titulo: 'Espécies', singular: 'espécie' },
  { colecao: 'racas', titulo: 'Raças', singular: 'raça' },
  { colecao: 'pelagens', titulo: 'Pelagens', singular: 'pelagem' },
  { colecao: 'diagnosticos', titulo: 'Diagnósticos', singular: 'diagnóstico' },
  { colecao: 'examesCatalogo', titulo: 'Exames', singular: 'exame' },
];
const NOMES_COLECAO: Record<string, string> = {
  especies: 'Espécies', racas: 'Raças', pelagens: 'Pelagens', diagnosticos: 'Diagnósticos', examesCatalogo: 'Exames',
  faixasReferencia: 'Faixas de referência', medicamentos: 'Medicamentos', clinicas: 'Clínicas',
};
const CATEGORIAS_EXAME = ['Laboratorial', 'Imagem', 'Cardiológico', 'Dermatológico', 'Oftalmológico', 'Outros'];

interface Dados { listas: Record<ColecaoLista, ItemLista[]>; faixas: FaixaReferencia[]; parametros: ParametroVital[]; historico: RegistroHistoricoLista[]; }

@Component({
  selector: 'app-listas',
  imports: [DatePipe, DecimalPipe, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatSelectModule, MatSlideToggleModule, MatTableModule, MatTabsModule, MatTooltipModule, PageHeaderComponent, StatusBadgeComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Listas e faixas de referência" subtitulo="Listas usadas nos cadastros e no atendimento. Nada é apagado: itens desativados continuam nos registros antigos."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Listas e faixas' }]">
        <mat-slide-toggle [checked]="inativos()" (change)="inativos.set($event.checked)">Mostrar desativados</mat-slide-toggle>
      </app-page-header>
      @if (dados(); as d) {
        <mat-card>
          <mat-tab-group mat-stretch-tabs="false" animationDuration="0ms">
            @for (l of listas; track l.colecao) {
              <mat-tab [label]="l.titulo">
                <div class="tab-body">
                  <div class="topo">
                    @if (l.colecao === 'racas') {
                      <mat-form-field subscriptSizing="dynamic" class="filtro"><mat-label>Espécie</mat-label>
                        <mat-select [value]="especieFiltro()" (selectionChange)="especieFiltro.set($event.value)">
                          <mat-option [value]="0">Todas</mat-option>@for (e of d.listas.especies; track e.id) { <mat-option [value]="e.id">{{ e.nome }}</mat-option> }
                        </mat-select></mat-form-field>
                    } @else { <span class="muted">{{ itens(d, l.colecao).length }} itens</span> }
                    @if (podeEditar(l.colecao)) { <button mat-flat-button (click)="editar(l, d)"><mat-icon>add</mat-icon>Incluir {{ l.singular }}</button> }
                    @else { <span class="muted"><mat-icon class="mini">lock</mat-icon>Somente o administrador altera esta lista.</span> }
                  </div>
                  <div class="pv-table-wrap">
                    <table mat-table [dataSource]="itens(d, l.colecao)">
                      <ng-container matColumnDef="nome"><th mat-header-cell *matHeaderCellDef>Nome</th>
                        <td mat-cell *matCellDef="let i"><b>{{ i.nome }}</b>
                          @if (l.colecao === 'racas') { <span class="cell-sub">{{ nomeEspecie(d, i.especieId) }}</span> }
                          @if (l.colecao === 'examesCatalogo') { <span class="cell-sub">{{ i.categoria }}</span> }
                          @if (l.colecao === 'pelagens') { <span class="cell-sub">{{ racasDaPelagem(d, i) }}</span> }
                          @if (l.colecao === 'especies' && i.exigeDescricao) { <span class="cell-sub">exige descrição (não convencional)</span> }</td></ng-container>
                      <ng-container matColumnDef="situacao"><th mat-header-cell *matHeaderCellDef>Situação</th>
                        <td mat-cell *matCellDef="let i"><app-status-badge [texto]="i.ativo ? 'Ativo' : 'Desativado'" [tom]="i.ativo ? 'success' : 'neutral'" /></td></ng-container>
                      <ng-container matColumnDef="acoes"><th mat-header-cell *matHeaderCellDef><span class="sr-only">Ações</span></th>
                        <td mat-cell *matCellDef="let i">@if (podeEditar(l.colecao)) {
                          <button mat-icon-button (click)="editar(l, d, i)" matTooltip="Alterar" [attr.aria-label]="'Alterar ' + i.nome"><mat-icon>edit</mat-icon></button>
                          <button mat-icon-button (click)="alternar(l.colecao, i)" [matTooltip]="i.ativo ? 'Desativar' : 'Reativar'"><mat-icon>{{ i.ativo ? 'block' : 'settings_backup_restore' }}</mat-icon></button> }</td></ng-container>
                      <tr mat-header-row *matHeaderRowDef="colunas"></tr>
                      <tr mat-row *matRowDef="let row; columns: colunas" [class.inativo]="!row.ativo"></tr>
                    </table>
                  </div>
                </div>
              </mat-tab>
            }

            <mat-tab label="Faixas de sinais vitais">
              <div class="tab-body">
                <div class="topo">
                  <span class="muted">Valores fora da faixa ficam destacados no atendimento e na ficha (sem bloquear o registro). Alterar cria uma nova versão.</span>
                  @if (ehAdmin()) { <button mat-flat-button (click)="novaFaixa(d)"><mat-icon>add</mat-icon>Nova faixa</button> }
                </div>
                <div class="pv-table-wrap">
                  <table mat-table [dataSource]="faixas(d)">
                    <ng-container matColumnDef="especie"><th mat-header-cell *matHeaderCellDef>Espécie</th><td mat-cell *matCellDef="let f">{{ nomeEspecie(d, f.especieId) }}</td></ng-container>
                    <ng-container matColumnDef="parametro"><th mat-header-cell *matHeaderCellDef>Parâmetro</th><td mat-cell *matCellDef="let f">{{ parametro(d, f.parametroId)?.nome }}</td></ng-container>
                    <ng-container matColumnDef="faixa"><th mat-header-cell *matHeaderCellDef>Faixa normal</th>
                      <td mat-cell *matCellDef="let f" class="num">{{ f.minimo | number: '1.0-2' : 'pt-BR' }} a {{ f.maximo | number: '1.0-2' : 'pt-BR' }} {{ parametro(d, f.parametroId)?.unidade }}</td></ng-container>
                    <ng-container matColumnDef="vigencia"><th mat-header-cell *matHeaderCellDef>Vigência</th>
                      <td mat-cell *matCellDef="let f" class="num">{{ f.vigenteDesde | date: 'dd/MM/yyyy' }} – @if (f.vigenteAte) { {{ f.vigenteAte | date: 'dd/MM/yyyy' }} } @else { <app-status-badge texto="Vigente" tom="success" /> }
                        <span class="cell-sub">{{ f.fonte }}</span></td></ng-container>
                    <ng-container matColumnDef="acoes"><th mat-header-cell *matHeaderCellDef><span class="sr-only">Ações</span></th>
                      <td mat-cell *matCellDef="let f">@if (ehAdmin() && !f.vigenteAte) { <button mat-stroked-button (click)="novaVersao(d, f)"><mat-icon>edit</mat-icon>Nova versão</button> }</td></ng-container>
                    <tr mat-header-row *matHeaderRowDef="colunasFaixa"></tr>
                    <tr mat-row *matRowDef="let row; columns: colunasFaixa" [class.inativo]="!!row.vigenteAte"></tr>
                  </table>
                </div>
              </div>
            </mat-tab>

            <mat-tab label="Histórico de alterações">
              <div class="tab-body">
                <div class="pv-table-wrap">
                  <table mat-table [dataSource]="d.historico">
                    <ng-container matColumnDef="quando"><th mat-header-cell *matHeaderCellDef>Data e hora</th><td mat-cell *matCellDef="let h" class="num">{{ h.dataHora | date: 'dd/MM/yyyy HH:mm' }}</td></ng-container>
                    <ng-container matColumnDef="lista"><th mat-header-cell *matHeaderCellDef>Lista</th><td mat-cell *matCellDef="let h">{{ nomeColecao(h.colecao) }}</td></ng-container>
                    <ng-container matColumnDef="acao"><th mat-header-cell *matHeaderCellDef>Alteração</th>
                      <td mat-cell *matCellDef="let h"><b>{{ h.acao }}</b><span class="cell-sub">{{ resumo(h) }}</span></td></ng-container>
                    <ng-container matColumnDef="usuario"><th mat-header-cell *matHeaderCellDef>Por</th><td mat-cell *matCellDef="let h">{{ h.usuario.nome }}</td></ng-container>
                    <tr mat-header-row *matHeaderRowDef="colunasHist"></tr>
                    <tr mat-row *matRowDef="let row; columns: colunasHist"></tr>
                  </table>
                  @if (!d.historico.length) { <p class="muted vazio">Nenhuma alteração registrada ainda.</p> }
                </div>
              </div>
            </mat-tab>
          </mat-tab-group>
        </mat-card>
      } @else if (dados() === null) {
        <mat-card class="pv-state erro"><mat-icon>error</mat-icon><p>Não foi possível carregar as listas.</p></mat-card>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .tab-body { padding: 16px 20px 20px; display: flex; flex-direction: column; gap: 12px; }
    .topo { display: flex; flex-wrap: wrap; gap: 12px; justify-content: space-between; align-items: center; }
    .filtro { width: 220px; }
    .muted { color: var(--pv-text-muted); font-size: 13.5px; display: inline-flex; align-items: center; gap: 4px; }
    .mini { font-size: 16px; width: 16px; height: 16px; }
    .vazio { padding: 16px; }
    tr.inativo td { color: var(--pv-text-subtle); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ListasComponent {
  private readonly catalogo = inject(CatalogoService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  private readonly auth = inject(AuthService);

  protected readonly listas = LISTAS;
  protected readonly colunas = ['nome', 'situacao', 'acoes'];
  protected readonly colunasFaixa = ['especie', 'parametro', 'faixa', 'vigencia', 'acoes'];
  protected readonly colunasHist = ['quando', 'lista', 'acao', 'usuario'];
  protected readonly inativos = signal(false);
  protected readonly especieFiltro = signal(0);
  protected readonly ehAdmin = computed(() => this.auth.perfil() === 'admin');

  private readonly recarga = new BehaviorSubject<void>(undefined);
  protected readonly dados = toSignal(this.recarga.pipe(switchMap(() => forkJoin({
    listas: forkJoin(Object.fromEntries(LISTAS.map(l => [l.colecao, this.catalogo.listar(l.colecao)])) as Record<ColecaoLista, ReturnType<CatalogoService['listar']>>),
    faixas: this.catalogo.faixas(), parametros: this.catalogo.parametros(), historico: this.catalogo.historico(),
  }).pipe(map(d => d as Dados | null | undefined), catchError(() => of(null))))), { initialValue: undefined as Dados | null | undefined });

  protected podeEditar(c: ColecaoLista): boolean { return this.ehAdmin() || (c === 'examesCatalogo' && ['professor', 'rt'].includes(this.auth.perfil() ?? '')); }
  protected itens(d: Dados, c: ColecaoLista): ItemLista[] {
    return d.listas[c].filter(i => (this.inativos() || i.ativo) && (c !== 'racas' || !this.especieFiltro() || i.especieId === this.especieFiltro()));
  }
  protected faixas(d: Dados): FaixaReferencia[] {
    return d.faixas.filter(f => this.inativos() || !f.vigenteAte).sort((a, b) => a.especieId - b.especieId || a.parametroId - b.parametroId || b.vigenteDesde.localeCompare(a.vigenteDesde));
  }
  protected nomeEspecie(d: Dados, id?: number): string { return d.listas.especies.find(e => e.id === id)?.nome ?? '—'; }
  /** RF-49: "Todas as raças" ou os nomes das raças da pelagem. */
  protected racasDaPelagem(d: Dados, p: ItemLista): string {
    const ids = p.racaIds ?? [];
    if (!ids.length) return 'Todas as raças';
    const nomes = d.listas.racas.filter(r => ids.includes(r.id)).map(r => r.nome);
    return nomes.length > 4 ? `${nomes.slice(0, 4).join(', ')} e mais ${nomes.length - 4}` : nomes.join(', ');
  }
  protected parametro(d: Dados, id: number): ParametroVital | undefined { return d.parametros.find(p => p.id === id); }
  protected nomeColecao(c: string): string { return NOMES_COLECAO[c] ?? c; }
  protected resumo(h: RegistroHistoricoLista): string {
    const nome = (x: Record<string, unknown> | null) => (x ? String(x['nome'] ?? x['nomeComercial'] ?? (x['minimo'] !== undefined ? `${x['minimo']} a ${x['maximo']}` : x['id'])) : '');
    const antes = nome(h.antes), depois = nome(h.depois);
    return antes && antes !== depois ? `${antes} → ${depois}` : depois;
  }

  protected editar(l: DefLista, d: Dados, item?: ItemLista): void {
    const campos: CampoForm[] = [{ nome: 'nome', rotulo: 'Nome', tipo: 'texto', obrigatorio: true, inteira: true }];
    if (l.colecao === 'racas') campos.push({ nome: 'especieId', rotulo: 'Espécie', tipo: 'select', obrigatorio: true, opcoes: d.listas.especies.map(e => ({ valor: e.id, rotulo: e.nome })) });
    if (l.colecao === 'examesCatalogo') campos.push({ nome: 'categoria', rotulo: 'Categoria', tipo: 'select', obrigatorio: true, opcoes: CATEGORIAS_EXAME });
    if (l.colecao === 'pelagens') {
      campos.push({
        nome: 'racaIds', rotulo: 'Raças com esta pelagem', tipo: 'multiselect', inteira: true, dica: 'Deixe vazio para valer em todas as raças.',
        opcoes: d.listas.racas.filter(r => r.ativo || item?.racaIds?.includes(r.id)).map(r => ({ valor: r.id, rotulo: `${this.nomeEspecie(d, r.especieId)} · ${r.nome}` }))
          .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR')),
      });
    }
    if (l.colecao === 'especies') campos.push({ nome: 'ordem', rotulo: 'Ordem na lista', tipo: 'numero', min: 1, passo: 1 }, { nome: 'exigeDescricao', rotulo: 'Exige descrição (espécie não convencional)', tipo: 'checkbox' });
    this.dialogos.formulario({
      titulo: item ? `Alterar ${l.singular}` : `Incluir ${l.singular}`, campos,
      valor: item ? { ...item, racaIds: item.racaIds ?? [] } : { especieId: this.especieFiltro() || d.listas.especies[0]?.id, categoria: 'Laboratorial', racaIds: [] },
      confirmar: item ? 'Salvar alterações' : 'Incluir',
      salvar: v => this.catalogo.salvarItem(l.colecao, { ...item, ...v, ativo: item?.ativo ?? true } as Partial<ItemLista>),
    }).pipe(filter(Boolean)).subscribe(() => { this.snack.open('Lista atualizada.', 'Fechar', { duration: 2500 }); this.recarga.next(); });
  }

  protected alternar(c: ColecaoLista, i: ItemLista): void {
    this.catalogo.alternarAtivo(c, i.id, !i.ativo).subscribe({
      next: () => { this.snack.open(i.ativo ? 'Desativado. Continua nos registros antigos.' : 'Reativado.', 'Fechar', { duration: 3000 }); this.recarga.next(); },
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }

  protected novaVersao(d: Dados, f: FaixaReferencia): void {
    const p = this.parametro(d, f.parametroId);
    this.dialogos.formulario({
      titulo: `Nova versão · ${this.nomeEspecie(d, f.especieId)} · ${p?.nome}`, subtitulo: `A faixa atual (${f.minimo} a ${f.maximo} ${p?.unidade}) fica no histórico, com vigência encerrada hoje.`,
      campos: [
        { nome: 'minimo', rotulo: `Mínimo (${p?.unidade})`, tipo: 'numero', obrigatorio: true, passo: 0.1 },
        { nome: 'maximo', rotulo: `Máximo (${p?.unidade})`, tipo: 'numero', obrigatorio: true, passo: 0.1 },
        { nome: 'fonte', rotulo: 'Fonte / justificativa', tipo: 'texto', inteira: true },
      ],
      valor: { minimo: f.minimo, maximo: f.maximo, fonte: '' }, confirmar: 'Criar nova versão',
      salvar: v => this.catalogo.novaVersaoFaixa(f.id, { minimo: Number(v['minimo']), maximo: Number(v['maximo']), fonte: String(v['fonte'] ?? '') }),
    }).pipe(filter(Boolean)).subscribe(() => { this.snack.open('Nova versão da faixa criada.', 'Fechar', { duration: 2500 }); this.recarga.next(); });
  }

  protected novaFaixa(d: Dados): void {
    this.dialogos.formulario({
      titulo: 'Nova faixa de referência',
      campos: [
        { nome: 'especieId', rotulo: 'Espécie', tipo: 'select', obrigatorio: true, opcoes: d.listas.especies.filter(e => e.ativo).map(e => ({ valor: e.id, rotulo: e.nome })) },
        { nome: 'parametroId', rotulo: 'Parâmetro', tipo: 'select', obrigatorio: true, opcoes: d.parametros.map(p => ({ valor: p.id, rotulo: `${p.nome} (${p.unidade})` })) },
        { nome: 'minimo', rotulo: 'Mínimo', tipo: 'numero', obrigatorio: true, passo: 0.1 },
        { nome: 'maximo', rotulo: 'Máximo', tipo: 'numero', obrigatorio: true, passo: 0.1 },
        { nome: 'fonte', rotulo: 'Fonte / justificativa', tipo: 'texto', inteira: true },
      ],
      confirmar: 'Incluir',
      salvar: v => this.catalogo.novaFaixa({ especieId: Number(v['especieId']), parametroId: Number(v['parametroId']), minimo: Number(v['minimo']), maximo: Number(v['maximo']), fonte: String(v['fonte'] ?? '') }),
    }).pipe(filter(Boolean)).subscribe(() => { this.snack.open('Faixa incluída.', 'Fechar', { duration: 2500 }); this.recarga.next(); });
  }
}
