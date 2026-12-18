// RF-08 A a D: queixa principal e anamnese em quatro partes, navegáveis por página, com barra de progresso e cores.
// Todos os campos são obrigatórios para enviar à revisão (vale responder "não" ou "nega"); dá para salvar parcial.
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Anamnese, AtendimentoClinico, DominiosClinicos, ItemDataProduto } from '../../../../core/models/atendimento.models';
import { AtendimentoStore } from '../../atendimento.store';
import { criarAutosave } from '../../autosave';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';

type Parte = 'A' | 'B' | 'C' | 'D';
const SITUACOES_VACINA = ['Vacinado', 'Vacinação incompleta', 'Não vacinado', 'Não sabe informar'];
const SITUACOES_VERMIFUGO = ['Vermifugado', 'Vermifugação atrasada', 'Não vermifugado', 'Não sabe informar'];
const SEM_ITENS = ['Não vacinado', 'Não vermifugado', 'Não sabe informar'];
const cheio = (v: unknown) => String(v ?? '').trim() !== '';

@Component({
  selector: 'app-secao-anamnese',
  imports: [ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, NotasSecaoComponent],
  templateUrl: './secao-anamnese.component.html',
  styleUrls: ['../secoes.css', './secao-anamnese.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoAnamneseComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly fb = inject(FormBuilder);
  private readonly ligarAutosave = criarAutosave(this.store, 'anamnese', () => this.form(), () => this.parcial(), inject(DestroyRef));

  protected readonly partes: { id: Parte; titulo: string }[] = [
    { id: 'A', titulo: 'Evolução da queixa' }, { id: 'B', titulo: 'Manejo geral' }, { id: 'C', titulo: 'Saúde progressiva' }, { id: 'D', titulo: 'Sistemas' },
  ];
  protected readonly blocosDataProduto = [
    { chave: 'vacinacao', titulo: 'Vacinação', item: 'vacina', situacoes: SITUACOES_VACINA },
    { chave: 'vermifugacao', titulo: 'Vermifugação', item: 'vermífugo', situacoes: SITUACOES_VERMIFUGO },
  ];
  protected readonly parte = signal<Parte>('A');
  protected readonly form = signal<FormGroup | null>(null);
  protected readonly d = signal<DominiosClinicos>(null as unknown as DominiosClinicos);
  protected readonly salvando = signal(false);
  protected readonly editavel = signal(false);
  /** Muda a cada edição, para recalcular o progresso. */
  private readonly valor = signal<Record<string, unknown>>({});

  constructor() {
    effect(() => {
      const a = this.store.atendimento(), d = this.store.dominios();
      if (!a || !d) return;
      untracked(() => {
        this.d.set(d);
        this.editavel.set(this.store.podeEditar('anamnese'));
        const atual = this.form();
        if (!atual || atual.pristine) this.montar(a, d);
      });
    });
  }

  private montar(a: AtendimentoClinico, d: DominiosClinicos): void {
    const an: Anamnese = a.anamnese ?? {};
    const lista = (itens: ItemDataProduto[] | undefined) => this.fb.array((itens ?? []).map(i => this.itemForm(i)));
    const f = this.fb.group({
      queixaPrincipal: [a.queixaPrincipal ?? ''],
      queixa: this.fb.group({
        tempoEvolucao: [an.queixa?.tempoEvolucao ?? ''], tipoEvolucao: [an.queixa?.tipoEvolucao ?? ''],
        tratamentoPrevio: [an.queixa?.tratamentoPrevio ?? ''], respostaTratamento: [an.queixa?.respostaTratamento ?? ''],
      }),
      manejo: this.fb.group({
        comportamento: [an.manejo?.comportamento ?? ''], alimentacao: [an.manejo?.alimentacao ?? ''], alimentacaoDetalhe: [an.manejo?.alimentacaoDetalhe ?? ''],
        ambiente: [an.manejo?.ambiente ?? ''], acessoRua: [an.manejo?.acessoRua ?? ''],
        vacinacao: this.fb.group({ situacao: [an.manejo?.vacinacao?.situacao ?? ''], itens: lista(an.manejo?.vacinacao?.itens) }),
        vermifugacao: this.fb.group({ situacao: [an.manejo?.vermifugacao?.situacao ?? ''], itens: lista(an.manejo?.vermifugacao?.itens) }),
      }),
      saude: this.fb.group({
        doencasAnteriores: [an.saude?.doencasAnteriores ?? ''], medicacaoContinua: [an.saude?.medicacaoContinua ?? ''], demaisQueixas: [an.saude?.demaisQueixas ?? ''],
      }),
      sistemas: this.fb.group(Object.fromEntries(d.sistemasAnamnese.map(s => [s, this.fb.group({
        situacao: [an.sistemas?.[s]?.situacao ?? ''], descricao: [an.sistemas?.[s]?.descricao ?? ''],
      })]))),
    });
    if (!this.editavel()) f.disable({ emitEvent: false });
    f.valueChanges.subscribe(() => this.valor.set(f.getRawValue()));
    this.ligarAutosave(f);
    this.form.set(f);
    this.valor.set(f.getRawValue());
  }

  private itemForm(i?: ItemDataProduto) { return this.fb.group({ produto: [i?.produto ?? ''], data: [i?.data ?? ''] }); }
  protected itens(f: FormGroup, chave: string): FormArray { return f.get(['manejo', chave, 'itens']) as FormArray; }
  protected semItens(f: FormGroup, chave: string): boolean { return SEM_ITENS.includes(f.get(['manejo', chave, 'situacao'])?.value); }
  protected adicionarItem(f: FormGroup, chave: string): void { this.itens(f, chave).push(this.itemForm()); f.markAsDirty(); }

  protected mover(passo: number): void {
    const ids = this.partes.map(p => p.id);
    this.parte.set(ids[Math.min(3, Math.max(0, ids.indexOf(this.parte()) + passo))]);
  }

  // ---- progresso (as mesmas regras que a API confere ao enviar à revisão) ----
  protected completa(p: Parte): boolean {
    const v = this.valor() as { queixa?: Record<string, string>; manejo?: Record<string, any>; saude?: Record<string, string>; sistemas?: Record<string, { situacao: string; descricao: string }> };
    switch (p) {
      case 'A': return ['tempoEvolucao', 'tipoEvolucao', 'tratamentoPrevio', 'respostaTratamento'].every(c => cheio(v.queixa?.[c]));
      case 'B': {
        const m = v.manejo ?? {};
        const ok = (b: { situacao: string; itens: ItemDataProduto[] }) => SEM_ITENS.includes(b?.situacao) || (cheio(b?.situacao) && (b?.itens ?? []).some(i => cheio(i.produto) && cheio(i.data)));
        return ['comportamento', 'alimentacao', 'ambiente', 'acessoRua'].every(c => cheio(m[c])) && ok(m['vacinacao']) && ok(m['vermifugacao']);
      }
      case 'C': return ['doencasAnteriores', 'medicacaoContinua', 'demaisQueixas'].every(c => cheio(v.saude?.[c]));
      case 'D': return this.respondidos() === (this.d()?.sistemasAnamnese.length ?? -1);
    }
  }
  protected respondidos(): number {
    const s = (this.valor() as { sistemas?: Record<string, { situacao: string; descricao: string }> }).sistemas ?? {};
    return Object.values(s).filter(x => x.situacao === 'Nega' || (x.situacao === 'Sim' && cheio(x.descricao))).length;
  }
  protected percentual(): number {
    const pesos = (['A', 'B', 'C'] as Parte[]).filter(p => this.completa(p)).length + this.respondidos() / Math.max(1, this.d()?.sistemasAnamnese.length ?? 1);
    return Math.round((pesos / 4) * 100);
  }

  private parcial(): Partial<AtendimentoClinico> | null {
    const f = this.form();
    if (!f) return null;
    const { queixaPrincipal, ...anamnese } = f.getRawValue();
    return { queixaPrincipal: String(queixaPrincipal ?? '').trim(), anamnese: anamnese as Anamnese };
  }

  protected salvar(): void {
    const f = this.form();
    if (!f) return;
    this.salvando.set(true);
    this.store.salvar(this.parcial()!, 'Anamnese salva.').subscribe({
      next: () => { this.salvando.set(false); f.markAsPristine(); },
      error: () => this.salvando.set(false),
    });
  }
}
