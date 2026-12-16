// RF-16 (prescrição item a item), RF-17 (preenchimento pelo catálogo), RF-18 (volume pelo peso), RF-19 e RF-20 (receituários).
// O aluno redige o rascunho; o professor ou médico-veterinário assina, dando ciência do que o aluno prescreveu, e emite a receita.
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTableModule } from '@angular/material/table';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, Subject, catchError, debounceTime, filter, of, switchMap } from 'rxjs';
import { AtendimentoClinicoService } from '../../../core/api/atendimento-clinico.service';
import { CatalogoService } from '../../../core/api/catalogo.service';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { EventoPrescricao } from '../../../core/models/requisitos.models';
import { ItemPrescricao, Medicamento, NovoItemPrescricao } from '../../../core/models/atendimento.models';
import { DialogosService } from '../../../shared/dialogs/dialogos.service';
import { StatusBadgeComponent } from '../../../shared/status-badge.component';
import { AtendimentoStore } from '../atendimento.store';
import { NotasSecaoComponent } from './notas-secao.component';

/** RF-18: volume = dose × peso ÷ concentração, com conversão das unidades usuais. */
export function calcularVolume(doseValor: number, doseUnidade: string, pesoKg: number | null, concentracao: number, unidadeConcentracao: string): { valor: number; unidade: string } | null {
  if (!(doseValor > 0) || !(concentracao > 0) || !pesoKg) return null;
  const numerador: Record<string, [string, number]> = { 'mg/kg': ['mg', 1], 'mcg/kg': ['mg', 0.001], 'UI/kg': ['UI', 1] };
  const n = numerador[doseUnidade];
  if (!n) return null;
  const [massa, fator] = n;
  const porUnidade: Record<string, [string, string, number]> = {
    'mg/mL': ['mg', 'mL', 1], 'mg/comprimido': ['mg', 'comprimido(s)', 1], 'mg/cápsula': ['mg', 'cápsula(s)', 1], 'mg/g': ['mg', 'g', 1],
    'UI/mL': ['UI', 'mL', 1], '%': ['mg', 'mL', 10], // 1% = 10 mg/mL
  };
  const c = porUnidade[unidadeConcentracao];
  if (!c || c[0] !== massa) return null;
  const valor = (doseValor * fator * pesoKg) / (concentracao * c[2]);
  return { valor: Math.round(valor * 100) / 100, unidade: c[1] };
}

/** Unidade do volume por administração, a partir da unidade da concentração. */
export function unidadeVolume(unidadeConcentracao: string): string {
  return ({ 'mg/mL': 'mL', 'UI/mL': 'mL', '%': 'mL', 'mg/comprimido': 'comprimido(s)', 'mg/cápsula': 'cápsula(s)', 'mg/g': 'g' } as Record<string, string>)[unidadeConcentracao] ?? '';
}

@Component({
  selector: 'app-secao-prescricao',
  imports: [
    DatePipe, DecimalPipe, ReactiveFormsModule, RouterLink, MatAutocompleteModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatSelectModule, MatTableModule, MatTooltipModule, StatusBadgeComponent, NotasSecaoComponent,
  ],
  template: `
    <app-notas-secao secao="prescricao" />
    @let d = store.dominios();
    <div class="bloco-titulo">
      <span class="muted">Peso usado no cálculo: <b>{{ store.pesoAtual() !== null ? (store.pesoAtual() | number: '1.2-2' : 'pt-BR') + ' kg' : 'registre o peso' }}</b>
        @if (store.ehVeterinario()) { · você assina a prescrição } @else { · seus itens ficam em rascunho até o professor assinar }</span>
      <div class="acoes">
        @if (podeEditar() && !editando()) { <button mat-stroked-button (click)="novo()"><mat-icon>add</mat-icon>Adicionar item</button> }
        @if (store.ehVeterinario() && rascunhos().length && podeEditar()) { <button mat-flat-button (click)="assinarTodos()"><mat-icon>draw</mat-icon>Assinar {{ rascunhos().length }} em rascunho</button> }
        @if (store.ehVeterinario() && itens().length) {
          <button mat-flat-button (click)="emitir()" [disabled]="rascunhos().length > 0" [matTooltip]="rascunhos().length ? 'Assine todos os itens antes' : ''"><mat-icon>receipt_long</mat-icon>Emitir receituário</button>
        }
      </div>
    </div>

    @if (editando()) {
      <form class="editor" [formGroup]="form" (ngSubmit)="salvarItem(false)" novalidate>
        <h3>{{ form.controls.id.value ? 'Alterar item' : 'Novo item' }}</h3>
        <div class="campos">
          <mat-form-field class="dois"><mat-label>Medicamento (busque por nome ou princípio ativo)</mat-label>
            <input #q matInput formControlName="medicamento" [matAutocomplete]="auto" (input)="busca$.next(q.value)" required>
            <mat-autocomplete #auto (optionSelected)="escolher($event)">
              @for (m of sugestoes(); track m.id) {
                <mat-option [value]="m"><b>{{ m.nomeComercial }}</b> · {{ m.principioAtivo }} · {{ m.apresentacao }}@if (m.controleEspecial) { · <span class="ctrl">controle especial</span> }</mat-option>
              }
            </mat-autocomplete>
            @if (form.controls.controleEspecial.value) { <mat-hint class="ctrl">Controle especial: gera receita em 2 vias</mat-hint> }
          </mat-form-field>
          <mat-form-field><mat-label>Princípio ativo</mat-label><input matInput formControlName="principioAtivo" required></mat-form-field>
          <mat-form-field><mat-label>Apresentação farmacêutica</mat-label>
            <mat-select formControlName="apresentacao" required>@for (o of d?.apresentacoes ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>Concentração</mat-label><input matInput type="number" formControlName="concentracao" min="0" step="any" required></mat-form-field>
          <mat-form-field><mat-label>Unidade da concentração</mat-label>
            <mat-select formControlName="unidadeConcentracao" required>@for (o of d?.unidadesConcentracao ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>Dose</mat-label><input matInput type="number" formControlName="doseValor" min="0" step="any" required></mat-form-field>
          <mat-form-field><mat-label>Unidade de medida</mat-label>
            <mat-select formControlName="doseUnidade" required>@for (o of d?.unidadesDose ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>Via de administração</mat-label>
            <mat-select formControlName="via" required>@for (o of d?.vias ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>Frequência</mat-label>
            <mat-select formControlName="frequencia" required>@for (o of d?.frequencias ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field><mat-label>Duração do tratamento</mat-label><input matInput formControlName="duracao" placeholder="Ex.: 7 dias" required></mat-form-field>
          <mat-form-field><mat-label>Quantidade total necessária</mat-label><input matInput formControlName="quantidadeTotal" placeholder="Ex.: 14 comprimidos" required></mat-form-field>
        </div>

        <div class="calculo" [class.diferente]="volumeDiferente()">
          <mat-icon>calculate</mat-icon>
          <div class="txt">
            @if (calculado(); as c) {
              <span>Volume por administração = dose × peso ÷ concentração = {{ valores().doseValor }} × {{ store.pesoAtual() | number: '1.2-2' : 'pt-BR' }} ÷ {{ valores().concentracao }} = <b>{{ c.valor | number: '1.0-2' : 'pt-BR' }} {{ c.unidade }}</b></span>
            } @else { <span>O volume é calculado quando há peso, dose por kg (mg, mcg ou UI) e concentração compatível.</span> }
            @if (volumeDiferente()) { <span class="alerta"><mat-icon>warning</mat-icon>O volume informado é diferente do calculado. Confira antes de salvar.</span> }
          </div>
          <mat-form-field class="vol" subscriptSizing="dynamic"><mat-label>Volume por administração</mat-label>
            <input matInput type="number" formControlName="volume" min="0" step="any"><span matTextSuffix>{{ calculado()?.unidade ?? '' }}</span></mat-form-field>
          @if (calculado()) { <button mat-button type="button" (click)="usarCalculado()">Usar o calculado</button> }
        </div>

        <mat-form-field class="inteira"><mat-label>Orientações para o responsável (opcional)</mat-label><input matInput formControlName="observacao"></mat-form-field>
        @if (erro()) { <div class="pv-erro-form" role="alert">{{ erro() }}</div> }
        <div class="rodape-secao">
          <button mat-button type="button" (click)="cancelar()">Cancelar</button>
          <span class="fim">
            <button mat-stroked-button type="submit" [disabled]="salvando()">{{ store.ehVeterinario() ? 'Salvar como rascunho' : 'Salvar rascunho' }}</button>
            @if (store.ehVeterinario()) { <button mat-flat-button type="button" (click)="salvarItem(true)" [disabled]="salvando()"><mat-icon>draw</mat-icon>Salvar e assinar</button> }
          </span>
        </div>
      </form>
    }

    @if (itens().length) {
      <div class="pv-table-wrap">
        <table mat-table [dataSource]="itens()">
          <ng-container matColumnDef="medicamento"><th mat-header-cell *matHeaderCellDef>Medicamento</th>
            <td mat-cell *matCellDef="let p"><b>{{ p.medicamento }}</b><span class="cell-sub">{{ p.principioAtivo }} · {{ p.apresentacao }} {{ p.concentracao }} {{ p.unidadeConcentracao }}</span></td></ng-container>
          <ng-container matColumnDef="posologia"><th mat-header-cell *matHeaderCellDef>Posologia</th>
            <td mat-cell *matCellDef="let p">{{ p.dose }} · {{ p.via }} · {{ p.frequencia }}<span class="cell-sub">{{ p.duracao }} · total {{ p.quantidadeTotal }}</span></td></ng-container>
          <ng-container matColumnDef="volume"><th mat-header-cell *matHeaderCellDef>Volume</th>
            <td mat-cell *matCellDef="let p" class="num">{{ p.volume !== null ? (p.volume | number: '1.0-2' : 'pt-BR') + ' ' + unidade(p.unidadeConcentracao) : '—' }}@if (p.volumeEditado) { <mat-icon class="mini" matTooltip="Alterado em relação ao cálculo">edit</mat-icon> }</td></ng-container>
          <ng-container matColumnDef="situacao"><th mat-header-cell *matHeaderCellDef>Situação</th>
            <td mat-cell *matCellDef="let p">
              <app-status-badge [texto]="p.situacao" [tom]="p.situacao === 'Assinada' ? 'success' : 'warning'" />
              @if (p.controleEspecial) { <app-status-badge texto="Receita controlada" /> }
              <span class="cell-sub">@if (p.assinadoPor) { por {{ p.assinadoPor.nome }} } @else { redigido por {{ p.redigidoPor.nome }} }</span></td></ng-container>
          <ng-container matColumnDef="acoes"><th mat-header-cell *matHeaderCellDef><span class="sr-only">Ações</span></th>
            <td mat-cell *matCellDef="let p">@if (podeEditar()) {
              <button mat-icon-button (click)="editar(p)" matTooltip="Alterar" [attr.aria-label]="'Alterar ' + p.medicamento"><mat-icon>edit</mat-icon></button>
              <button mat-icon-button (click)="excluir(p)" matTooltip="Excluir" [attr.aria-label]="'Excluir ' + p.medicamento"><mat-icon>delete_outline</mat-icon></button> }</td></ng-container>
          <tr mat-header-row *matHeaderRowDef="colunas"></tr>
          <tr mat-row *matRowDef="let row; columns: colunas"></tr>
        </table>
      </div>
    } @else if (!editando()) { <p class="vazio">Nenhum item prescrito neste atendimento.</p> }

    @if (receituarios().length) {
      <h3>Receituários emitidos</h3>
      <ul class="receitas">
        @for (r of receituarios(); track r.id) {
          <li><mat-icon>{{ r.tipo === 'Controle especial' ? 'local_pharmacy' : 'description' }}</mat-icon>
            <span><b>{{ r.tipo === 'Controle especial' ? 'Controle especial (2 vias)' : 'Receituário simples' }}</b> · {{ r.emitidoEm | date: 'dd/MM/yyyy HH:mm' }} · {{ r.prescritor.nome }}</span>
            <a mat-button [routerLink]="['/receituarios', r.id]" target="_blank"><mat-icon>print</mat-icon>Abrir / imprimir</a></li>
        }
      </ul>
    }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    .acoes { display: flex; flex-wrap: wrap; gap: 8px; }
    .editor { border: 1px solid var(--pv-primary-200); border-radius: var(--pv-radius); padding: 12px 16px 4px; background: var(--pv-primary-50); h3 { margin: 0 0 8px; } }
    .campos { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; .dois { grid-column: span 2; } @media (max-width: 900px) { grid-template-columns: 1fr 1fr; .dois { grid-column: 1 / -1; } } }
    .calculo { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; padding: 10px 12px; border-radius: var(--pv-radius-sm); border: 1px solid var(--pv-info-bd); background: #fff;
      > mat-icon { color: var(--pv-info); } .txt { flex: 1 1 320px; display: flex; flex-direction: column; gap: 4px; font-size: 13.5px; } .vol { width: 220px; }
      &.diferente { border-color: var(--pv-warning-bd); background: var(--pv-warning-bg); } }
    .alerta { display: inline-flex; gap: 6px; align-items: center; color: var(--pv-warning-fg); mat-icon { font-size: 18px; width: 18px; height: 18px; } }
    .ctrl { color: var(--pv-primary-700); font-weight: 600; }
    .fim { display: inline-flex; gap: 8px; flex-wrap: wrap; }
    .mini { font-size: 14px; width: 14px; height: 14px; vertical-align: middle; color: var(--pv-warning); }
    td app-status-badge { margin-right: 4px; }
    .receitas { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px;
      li { display: flex; align-items: center; gap: 10px; padding: 6px 10px; border: 1px solid var(--pv-border); border-radius: var(--pv-radius-sm); span { flex: 1; font-size: 13.5px; } mat-icon { color: var(--pv-primary-600); } } }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoPrescricaoComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly service = inject(AtendimentoClinicoService);
  private readonly requisitos = inject(RequisitosService);
  protected readonly eventos = toSignal(toObservable(computed(() => ({ id: this.store.atendimento()?.id, n: this.store.dados()?.prescricoes.length, t: this.store.dados()?.prescricoes.map(p => p.situacao + p.id).join() })))
    .pipe(switchMap(({ id }) => (id ? this.requisitos.eventosPrescricao(id).pipe(catchError(() => of([] as EventoPrescricao[]))) : of([] as EventoPrescricao[])))), { initialValue: [] as EventoPrescricao[] });
  protected resumo(e: EventoPrescricao): string {
    const m = e.mudancas as Record<string, unknown> | null;
    if (!m) return '';
    if ('medicamento' in m && typeof m['medicamento'] === 'string') return String(m['medicamento']);
    return Object.entries(m).map(([k, v]) => { const x = v as { antes?: unknown; depois?: unknown }; return `${k}: ${x?.antes ?? '—'} → ${x?.depois ?? '—'}`; }).join('; ');
  }
  private readonly catalogo = inject(CatalogoService);
  private readonly dialogos = inject(DialogosService);
  private readonly fb = inject(FormBuilder);

  protected readonly unidade = unidadeVolume;
  protected readonly colunas = ['medicamento', 'posologia', 'volume', 'situacao', 'acoes'];
  protected readonly itens = computed(() => this.store.dados()?.prescricoes ?? []);
  protected readonly rascunhos = computed(() => this.itens().filter(p => p.situacao === 'Rascunho'));
  protected readonly receituarios = computed(() => this.store.dados()?.receituarios ?? []);
  protected readonly podeEditar = computed(() => this.store.podeEditar('prescricao') && this.store.ehClinico());
  protected readonly editando = signal(false);
  protected readonly salvando = signal(false);
  protected readonly erro = signal('');

  protected readonly busca$ = new Subject<string>();
  protected readonly sugestoes = toSignal(this.busca$.pipe(debounceTime(200), switchMap(q => this.catalogo.buscarMedicamentos(q).pipe(catchError(() => of([] as Medicamento[]))))), { initialValue: [] as Medicamento[] });

  protected readonly form = this.fb.group({
    id: this.fb.control<number | null>(null), medicamentoId: this.fb.control<number | null>(null),
    medicamento: ['', Validators.required], principioAtivo: ['', Validators.required], apresentacao: ['', Validators.required],
    concentracao: this.fb.control<number | null>(null, [Validators.required, Validators.min(0.0001)]), unidadeConcentracao: ['', Validators.required],
    doseValor: this.fb.control<number | null>(null, [Validators.required, Validators.min(0.0001)]), doseUnidade: ['mg/kg', Validators.required],
    via: ['', Validators.required], frequencia: ['', Validators.required], duracao: ['', Validators.required], quantidadeTotal: ['', Validators.required],
    volume: this.fb.control<number | null>(null), observacao: [''], controleEspecial: [false],
  });
  protected readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });
  protected readonly calculado = computed(() => {
    const v = this.valores();
    return calcularVolume(Number(v.doseValor), v.doseUnidade ?? '', this.store.pesoAtual(), Number(v.concentracao), v.unidadeConcentracao ?? '');
  });
  protected readonly volumeDiferente = computed(() => {
    const c = this.calculado(), v = this.valores().volume;
    return !!c && v !== null && v !== undefined && String(v) !== '' && Math.abs(Number(v) - c.valor) > Math.max(0.01, c.valor * 0.01);
  });

  protected novo(): void {
    this.form.reset({ doseUnidade: 'mg/kg', controleEspecial: false });
    this.erro.set('');
    this.editando.set(true);
  }
  protected editar(p: ItemPrescricao): void {
    this.form.reset({
      id: p.id, medicamentoId: p.medicamentoId, medicamento: p.medicamento, principioAtivo: p.principioAtivo, apresentacao: p.apresentacao,
      concentracao: p.concentracao, unidadeConcentracao: p.unidadeConcentracao, doseValor: p.doseValor, doseUnidade: p.doseUnidade, via: p.via,
      frequencia: p.frequencia, duracao: p.duracao, quantidadeTotal: p.quantidadeTotal, volume: p.volume, observacao: p.observacao ?? '', controleEspecial: p.controleEspecial,
    });
    this.erro.set('');
    this.editando.set(true);
  }
  protected cancelar(): void { this.editando.set(false); }

  protected escolher(e: MatAutocompleteSelectedEvent): void {
    const m = e.option.value as Medicamento;
    this.form.patchValue({
      medicamentoId: m.id, medicamento: m.nomeComercial, principioAtivo: m.principioAtivo, apresentacao: m.apresentacao,
      concentracao: m.concentracao, unidadeConcentracao: m.unidadeConcentracao, controleEspecial: m.controleEspecial,
    });
  }
  protected usarCalculado(): void { const c = this.calculado(); if (c) this.form.controls.volume.setValue(c.valor); }

  protected salvarItem(assinar: boolean, ciente = false): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    const v = this.form.getRawValue();
    // nome digitado à mão (sem escolher do catálogo) não fica ligado ao item do catálogo
    const item: NovoItemPrescricao = {
      ...v, id: v.id ?? undefined, atendimentoId: this.store.atendimento()!.id, medicamentoId: v.medicamentoId,
      concentracao: Number(v.concentracao), doseValor: Number(v.doseValor), volume: v.volume === null || String(v.volume) === '' ? (this.calculado()?.valor ?? null) : Number(v.volume),
      volumeEditado: this.volumeDiferente(), assinar, ciente,
    } as NovoItemPrescricao;
    this.salvando.set(true);
    this.erro.set('');
    this.service.salvarItem(item).subscribe({
      next: () => { this.salvando.set(false); this.editando.set(false); this.store.aviso(assinar ? 'Item salvo e assinado.' : 'Item salvo em rascunho.'); this.store.recarregar(); },
      error: e => {
        this.salvando.set(false);
        if (this.exigeCiencia(e)) { this.confirmarCiencia([v.medicamento ?? '']).subscribe(() => this.salvarItem(assinar, true)); return; }
        this.erro.set((e as HttpErrorResponse)?.error?.message ?? 'Não foi possível salvar o item.');
      },
    });
  }

  protected excluir(p: ItemPrescricao): void {
    this.dialogos.confirmar({ titulo: 'Excluir item', mensagem: `Excluir ${p.medicamento} da prescrição?`, confirmar: 'Excluir', perigo: true })
      .pipe(filter(Boolean), switchMap(() => this.service.excluirItem(p.id)))
      .subscribe({ next: () => { this.store.aviso('Item excluído.'); this.store.recarregar(); }, error: e => this.store.erro(e) });
  }

  protected assinarTodos(): void {
    const doAluno = this.rascunhos().filter(p => p.redigidoPorAluno);
    const confirmar$: Observable<boolean> = doAluno.length ? this.confirmarCiencia(doAluno.map(p => p.medicamento)) : this.dialogos.confirmar({
      titulo: 'Assinar prescrição', mensagem: `Assinar ${this.rascunhos().length} item(ns) em rascunho?`, confirmar: 'Assinar',
    }).pipe(filter(Boolean));
    confirmar$.pipe(switchMap(() => this.service.assinarPrescricao(this.store.atendimento()!.id, true))).subscribe({
      next: r => { this.store.aviso(`${r.assinados} item(ns) assinado(s).`); this.store.recarregar(); },
      error: e => this.store.erro(e),
    });
  }

  /** Observação do RF-16: antes de assinar o que o aluno redigiu, o professor declara ciência. */
  private confirmarCiencia(medicamentos: string[]): Observable<boolean> {
    return this.dialogos.confirmar({
      titulo: 'Prescrição redigida por aluno',
      mensagem: `Os itens abaixo foram redigidos por aluno. Ao assinar, você declara que conferiu e está ciente do que foi prescrito: ${medicamentos.join(', ')}.`,
      confirmar: 'Estou ciente e assino',
    }).pipe(filter(Boolean));
  }
  private exigeCiencia(e: unknown): boolean { return e instanceof HttpErrorResponse && e.status === 409 && !!e.error?.exigeCiencia; }

  /** RF-19 e RF-20: gera o simples e, se houver item controlado, o de controle especial em 2 vias. */
  protected emitir(): void {
    const ctrl = this.itens().some(p => p.controleEspecial), simples = this.itens().some(p => !p.controleEspecial);
    const tipos = [simples && 'receituário simples', ctrl && 'receituário de controle especial (via farmácia e via responsável)'].filter(Boolean).join(' e ');
    this.dialogos.confirmar({
      titulo: 'Emitir receituário', confirmar: 'Emitir',
      mensagem: `Será emitido: ${tipos}. O registro fica salvo com seus dados (nome e CRMV), a clínica, a data e a hora, e não pode ser alterado.`,
    }).pipe(filter(Boolean), switchMap(() => this.service.emitirReceituarios(this.store.atendimento()!.id))).subscribe({
      next: lista => {
        this.store.aviso('Receituário emitido.');
        this.store.recarregar();
        for (const r of lista) window.open(`/receituarios/${r.id}`, '_blank');
      },
      error: e => this.store.erro(e),
    });
  }
}
