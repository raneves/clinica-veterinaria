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
import { AuthService } from '../../core/auth/auth.service';
import { FaixaReferencia, ItemLista, ParametroVital, RegistroHistoricoLista } from '../../core/models/atendimento.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { CampoForm } from '../../shared/dialogs/form-dialog/form-dialog.component';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';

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
  templateUrl: './listas.component.html',
  styleUrl: './listas.component.css',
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
