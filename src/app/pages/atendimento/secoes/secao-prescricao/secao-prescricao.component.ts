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
import { AtendimentoClinicoService } from '../../../../core/api/atendimento-clinico.service';
import { CatalogoService } from '../../../../core/api/catalogo.service';
import { RequisitosService } from '../../../../core/api/requisitos.service';
import { EventoPrescricao } from '../../../../core/models/requisitos.models';
import { ItemPrescricao, Medicamento, NovoItemPrescricao } from '../../../../core/models/atendimento.models';
import { DialogosService } from '../../../../shared/dialogs/dialogos.service';
import { StatusBadgeComponent } from '../../../../shared/status-badge/status-badge.component';
import { AtendimentoStore } from '../../atendimento.store';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';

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
  templateUrl: './secao-prescricao.component.html',
  styleUrls: ['../secoes.css', './secao-prescricao.component.css'],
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
