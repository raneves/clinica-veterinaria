// RF-08 A a D: queixa principal e anamnese em quatro partes, navegáveis por página, com barra de progresso e cores.
// Todos os campos são obrigatórios para enviar à revisão (vale responder "não" ou "nega"); dá para salvar parcial.
import { ChangeDetectionStrategy, Component, effect, inject, signal, untracked } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Anamnese, AtendimentoClinico, DominiosClinicos, ItemDataProduto } from '../../../core/models/atendimento.models';
import { AtendimentoStore } from '../atendimento.store';
import { NotasSecaoComponent } from './notas-secao.component';

type Parte = 'A' | 'B' | 'C' | 'D';
const SITUACOES_VACINA = ['Vacinado', 'Vacinação incompleta', 'Não vacinado', 'Não sabe informar'];
const SITUACOES_VERMIFUGO = ['Vermifugado', 'Vermifugação atrasada', 'Não vermifugado', 'Não sabe informar'];
const SEM_ITENS = ['Não vacinado', 'Não vermifugado', 'Não sabe informar'];
const cheio = (v: unknown) => String(v ?? '').trim() !== '';

@Component({
  selector: 'app-secao-anamnese',
  imports: [ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, NotasSecaoComponent],
  template: `
    <app-notas-secao secao="anamnese" />
    @if (form(); as f) {
      <form [formGroup]="f" (ngSubmit)="salvar()" novalidate>
        <mat-form-field class="inteira">
          <mat-label>Queixa principal</mat-label>
          <textarea matInput rows="2" formControlName="queixaPrincipal" required></textarea>
          <mat-hint>Registrada na recepção; o aluno ou professor pode complementar.</mat-hint>
        </mat-form-field>

        <div class="progresso">
          <mat-progress-bar mode="determinate" [value]="percentual()" />
          <span class="num">{{ percentual() }}% preenchido</span>
        </div>
        <nav class="partes" aria-label="Partes da anamnese">
          @for (p of partes; track p.id) {
            <button type="button" class="parte" [class.atual]="parte() === p.id" [class.ok]="completa(p.id)" (click)="parte.set(p.id)" [attr.aria-current]="parte() === p.id">
              <span class="letra">{{ p.id }}</span><span class="txt">{{ p.titulo }}</span>
              <mat-icon>{{ completa(p.id) ? 'check_circle' : 'radio_button_unchecked' }}</mat-icon>
            </button>
          }
        </nav>

        @switch (parte()) {
          @case ('A') {
            <div formGroupName="queixa" class="pv-grid">
              <mat-form-field><mat-label>Tempo de evolução</mat-label><input matInput formControlName="tempoEvolucao" placeholder="Ex.: 3 dias"></mat-form-field>
              <mat-form-field><mat-label>Tipo de evolução</mat-label>
                <mat-select formControlName="tipoEvolucao">@for (o of d().tiposEvolucao; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
              <mat-form-field><mat-label>Tratamento prévio</mat-label><textarea matInput rows="2" formControlName="tratamentoPrevio" placeholder="O que já foi dado, dose e por quanto tempo. Se nenhum: nega"></textarea></mat-form-field>
              <mat-form-field><mat-label>Resposta ao tratamento</mat-label>
                <mat-select formControlName="respostaTratamento">@for (o of d().respostasTratamento; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
            </div>
          }
          @case ('B') {
            <div formGroupName="manejo" class="col">
              <div class="pv-grid">
                <mat-form-field><mat-label>Comportamento</mat-label><input matInput formControlName="comportamento" placeholder="Ex.: dócil em casa, ansioso com visitas"></mat-form-field>
                <mat-form-field><mat-label>Alimentação</mat-label>
                  <mat-select formControlName="alimentacao">@for (o of d().alimentacoes; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
                <mat-form-field><mat-label>Detalhe da alimentação</mat-label><input matInput formControlName="alimentacaoDetalhe" placeholder="Marca, quantidade e frequência"></mat-form-field>
                <mat-form-field><mat-label>Ambiente em que vive</mat-label>
                  <mat-select formControlName="ambiente">@for (o of d().ambientes; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
                <mat-form-field><mat-label>Acesso à rua</mat-label>
                  <mat-select formControlName="acessoRua">@for (o of d().acessosRua; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
              </div>
              @for (bloco of blocosDataProduto; track bloco.chave) {
                <fieldset [formGroupName]="bloco.chave" class="caixa">
                  <legend>{{ bloco.titulo }}</legend>
                  <mat-form-field class="sit"><mat-label>Situação</mat-label>
                    <mat-select formControlName="situacao">@for (o of bloco.situacoes; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
                  @if (!semItens(f, bloco.chave)) {
                    <div formArrayName="itens" class="itens">
                      @for (g of itens(f, bloco.chave).controls; track $index; let i = $index) {
                        <div [formGroupName]="i" class="item">
                          <mat-form-field><mat-label>Produto</mat-label><input matInput formControlName="produto" required></mat-form-field>
                          <mat-form-field><mat-label>Data</mat-label><input matInput type="date" formControlName="data" required></mat-form-field>
                          @if (editavel()) { <button mat-icon-button type="button" (click)="itens(f, bloco.chave).removeAt(i); f.markAsDirty()" aria-label="Remover"><mat-icon>close</mat-icon></button> }
                        </div>
                      }
                      @if (editavel()) { <button mat-stroked-button type="button" (click)="adicionarItem(f, bloco.chave)"><mat-icon>add</mat-icon>Adicionar {{ bloco.item }}</button> }
                    </div>
                  }
                </fieldset>
              }
            </div>
          }
          @case ('C') {
            <div formGroupName="saude" class="pv-grid">
              <mat-form-field class="span-all"><mat-label>Doenças anteriores</mat-label><textarea matInput rows="2" formControlName="doencasAnteriores" placeholder="Se nenhuma: nega"></textarea></mat-form-field>
              <mat-form-field class="span-all"><mat-label>Medicação contínua</mat-label><textarea matInput rows="2" formControlName="medicacaoContinua" placeholder="Se nenhuma: nega"></textarea></mat-form-field>
              <mat-form-field class="span-all"><mat-label>Demais queixas</mat-label><textarea matInput rows="2" formControlName="demaisQueixas" placeholder="Se nenhuma: nega"></textarea></mat-form-field>
            </div>
          }
          @case ('D') {
            <div class="acoes-sistemas">
              <span class="muted">{{ respondidos() }} de {{ d().sistemasAnamnese.length }} sistemas respondidos. "Sim" exige descrição.</span>
              @if (editavel()) { <button mat-stroked-button type="button" (click)="negarRestantes(f)"><mat-icon>done_all</mat-icon>Marcar os restantes como "nega"</button> }
            </div>
            <div formGroupName="sistemas" class="sistemas">
              @for (s of d().sistemasAnamnese; track s) {
                <div [formGroupName]="s" class="sistema" [class.sim]="f.get(['sistemas', s, 'situacao'])?.value === 'Sim'">
                  <span class="nome">{{ s }}</span>
                  <mat-button-toggle-group formControlName="situacao" [attr.aria-label]="s" hideSingleSelectionIndicator>
                    <mat-button-toggle value="Nega">Nega</mat-button-toggle><mat-button-toggle value="Sim">Sim</mat-button-toggle>
                  </mat-button-toggle-group>
                  @if (f.get(['sistemas', s, 'situacao'])?.value === 'Sim') {
                    <mat-form-field class="desc" subscriptSizing="fixed"><mat-label>Descreva</mat-label><input matInput formControlName="descricao" required></mat-form-field>
                  }
                </div>
              }
            </div>
          }
        }

        <div class="rodape-secao">
          <div>
            @if (parte() !== 'A') { <button mat-button type="button" (click)="mover(-1)"><mat-icon>chevron_left</mat-icon>Anterior</button> }
            @if (parte() !== 'D') { <button mat-button type="button" (click)="mover(1)">Próxima<mat-icon iconPositionEnd>chevron_right</mat-icon></button> }
          </div>
          @if (editavel()) { <button mat-flat-button type="submit" [disabled]="salvando() || f.pristine"><mat-icon>save</mat-icon>Salvar anamnese</button> }
        </div>
      </form>
    }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    .partes { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 16px; @media (max-width: 760px) { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .parte { display: flex; align-items: center; gap: 8px; padding: 10px 12px; border-radius: var(--pv-radius); border: 1px solid var(--pv-border); background: #fff; cursor: pointer; font: inherit; text-align: left; color: var(--pv-text-muted);
      .letra { width: 26px; height: 26px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: var(--pv-neutral-bg); font-weight: 600; flex: none; }
      .txt { flex: 1; font-size: 13.5px; } mat-icon { font-size: 18px; width: 18px; height: 18px; color: var(--pv-text-subtle); }
      &.ok { border-color: var(--pv-success-bd); .letra { background: var(--pv-success-bg); color: var(--pv-success-fg); } mat-icon { color: var(--pv-success); } }
      &.atual { border-color: var(--pv-primary-500); box-shadow: 0 0 0 1px var(--pv-primary-500) inset; color: var(--pv-text); .letra { background: var(--pv-primary-600); color: #fff; } } }
    .caixa { border: 1px solid var(--pv-border); border-radius: var(--pv-radius); padding: 8px 16px 12px; margin: 0; legend { padding: 0 6px; font-weight: 600; font-size: 14px; } .sit { width: 260px; max-width: 100%; } }
    .itens { display: flex; flex-direction: column; gap: 4px; align-items: flex-start; }
    .item { display: flex; flex-wrap: wrap; gap: 8px; align-items: flex-start; }
    .acoes-sistemas { display: flex; flex-wrap: wrap; gap: 8px; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .sistemas { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 16px; @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .sistema { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; padding: 6px 10px; border-radius: var(--pv-radius-sm); border: 1px solid var(--pv-border);
      .nome { flex: 1 1 140px; font-size: 14px; } .desc { flex: 1 1 100%; }
      &.sim { border-color: var(--pv-warning-bd); background: var(--pv-warning-bg); } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoAnamneseComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly fb = inject(FormBuilder);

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
    this.form.set(f);
    this.valor.set(f.getRawValue());
  }

  private itemForm(i?: ItemDataProduto) { return this.fb.group({ produto: [i?.produto ?? ''], data: [i?.data ?? ''] }); }
  protected itens(f: FormGroup, chave: string): FormArray { return f.get(['manejo', chave, 'itens']) as FormArray; }
  protected semItens(f: FormGroup, chave: string): boolean { return SEM_ITENS.includes(f.get(['manejo', chave, 'situacao'])?.value); }
  protected adicionarItem(f: FormGroup, chave: string): void { this.itens(f, chave).push(this.itemForm()); f.markAsDirty(); }

  protected negarRestantes(f: FormGroup): void {
    for (const s of this.d().sistemasAnamnese) {
      const c = f.get(['sistemas', s, 'situacao']);
      if (c && !c.value) c.setValue('Nega');
    }
    f.markAsDirty();
  }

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

  protected salvar(): void {
    const f = this.form();
    if (!f) return;
    const { queixaPrincipal, ...anamnese } = f.getRawValue();
    this.salvando.set(true);
    this.store.salvar({ queixaPrincipal: String(queixaPrincipal ?? '').trim(), anamnese: anamnese as Anamnese }, 'Anamnese salva.').subscribe({
      next: () => { this.salvando.set(false); f.markAsPristine(); },
      error: () => this.salvando.set(false),
    });
  }
}
