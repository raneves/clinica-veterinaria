// RF-13 (lista de problemas em três quadros: problema, diagnósticos diferenciais e conduta), RF-14 (diagnóstico principal,
// obrigatório para validar) e RF-28 (data prevista de retorno). Professor, médico-veterinário e RT podem incluir exames na lista (RF-04).
import { ChangeDetectionStrategy, Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatChipInputEvent, MatChipsModule } from '@angular/material/chips';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { BehaviorSubject, catchError, filter, of, switchMap } from 'rxjs';
import { CatalogoService } from '../../../../core/api/catalogo.service';
import { AtendimentoClinico, ItemLista, Problema } from '../../../../core/models/atendimento.models';
import { DialogosService } from '../../../../shared/dialogs/dialogos.service';
import { AtendimentoStore } from '../../atendimento.store';
import { criarAutosave } from '../../autosave';
import { RetornoProgramadoComponent } from '../../retorno-programado/retorno-programado.component';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';
import { semAcento } from '../../../../core/util/texto';


@Component({
  selector: 'app-secao-raciocinio',
  imports: [RetornoProgramadoComponent, ReactiveFormsModule, MatAutocompleteModule, MatButtonModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatTooltipModule, NotasSecaoComponent],
  templateUrl: './secao-raciocinio.component.html',
  styleUrls: ['../secoes.css', './secao-raciocinio.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoRaciocinioComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly catalogo = inject(CatalogoService);
  private readonly dialogos = inject(DialogosService);
  private readonly fb = inject(FormBuilder);
  private readonly ligarAutosave = criarAutosave(this.store, 'raciocinio', () => this.form(), () => this.parcial(), inject(DestroyRef));

  protected readonly form = signal<FormGroup | null>(null);
  protected readonly salvando = signal(false);
  protected readonly editavel = signal(false);
  protected readonly filtroDiag = signal('');
  protected readonly podeIncluirExame = computed(() => ['professor', 'rt', 'admin'].includes(this.store.perfil() ?? ''));

  private readonly recarregarExames = new BehaviorSubject<void>(undefined);
  private readonly exames = toSignal(this.recarregarExames.pipe(switchMap(() => this.catalogo.listar('examesCatalogo', true).pipe(catchError(() => of([] as ItemLista[]))))), { initialValue: [] as ItemLista[] });
  private readonly diagnosticos = toSignal(this.catalogo.listar('diagnosticos', true).pipe(catchError(() => of([] as ItemLista[]))), { initialValue: [] as ItemLista[] });
  protected readonly examesPorCategoria = computed(() => {
    const grupos = new Map<string, ItemLista[]>();
    for (const e of this.exames()) grupos.set(e.categoria ?? 'Outros', [...(grupos.get(e.categoria ?? 'Outros') ?? []), e]);
    return [...grupos.entries()].map(([categoria, itens]) => ({ categoria, itens }));
  });
  protected readonly diagnosticosFiltrados = computed(() => {
    const q = semAcento(this.filtroDiag());
    return this.diagnosticos().filter(d => !q || semAcento(d.nome).includes(q)).slice(0, 30);
  });

  constructor() {
    effect(() => {
      const a = this.store.atendimento();
      if (!a) return;
      untracked(() => {
        this.editavel.set(this.store.podeEditar('raciocinio'));
        const atual = this.form();
        if (!atual || atual.pristine) this.montar(a);
      });
    });
  }

  private problemaForm(p?: Problema) {
    return this.fb.group({
      descricao: [p?.descricao ?? ''], diferenciais: this.fb.nonNullable.control<string[]>(p?.diferenciais ?? []),
      planoDiagnostico: [p?.planoDiagnostico ?? ''], exames: this.fb.nonNullable.control<string[]>(p?.exames ?? []), planoTerapeutico: [p?.planoTerapeutico ?? ''],
    });
  }

  private montar(a: AtendimentoClinico): void {
    const d = a.diagnosticoPrincipal ?? {};
    const f = this.fb.group({
      problemas: this.fb.array((a.raciocinio?.problemas ?? []).map(p => this.problemaForm(p))),
      diagnosticoPrincipal: this.fb.group({ diagnosticoId: this.fb.control<number | null>(d.diagnosticoId ?? null), nome: [d.nome ?? ''], suspeita: [d.suspeita ?? ''], prognostico: [d.prognostico ?? ''] }),
    });
    if (!(a.raciocinio?.problemas ?? []).length && this.editavel()) (f.controls.problemas as FormArray).push(this.problemaForm(), { emitEvent: false });
    if (!this.editavel()) f.disable({ emitEvent: false });
    this.ligarAutosave(f);
    this.form.set(f);
  }

  protected problemas(f: FormGroup): FormArray<FormGroup> { return f.get('problemas') as FormArray<FormGroup>; }
  protected adicionar(f: FormGroup): void { this.problemas(f).push(this.problemaForm()); f.markAsDirty(); }
  protected remover(f: FormGroup, i: number): void { this.problemas(f).removeAt(i); f.markAsDirty(); }
  protected diferenciais(g: FormGroup): string[] { return g.get('diferenciais')?.value ?? []; }
  protected adicionarDiferencial(g: FormGroup, e: MatChipInputEvent): void {
    const v = (e.value ?? '').trim();
    if (v && !this.diferenciais(g).includes(v)) { g.get('diferenciais')!.setValue([...this.diferenciais(g), v]); g.markAsDirty(); }
    e.chipInput.clear();
  }
  protected removerDiferencial(g: FormGroup, v: string): void { g.get('diferenciais')!.setValue(this.diferenciais(g).filter(x => x !== v)); g.markAsDirty(); }

  protected escolherDiagnostico(f: FormGroup, e: MatAutocompleteSelectedEvent): void {
    const d = this.diagnosticos().find(x => x.nome === e.option.value);
    f.get(['diagnosticoPrincipal', 'diagnosticoId'])!.setValue(d?.id ?? null);
    f.markAsDirty();
  }

  protected incluirExame(): void {
    this.dialogos.formulario({
      titulo: 'Incluir exame na lista', subtitulo: 'O exame passa a aparecer para todos os atendimentos.',
      campos: [
        { nome: 'nome', rotulo: 'Exame', tipo: 'texto', obrigatorio: true, inteira: true },
        { nome: 'categoria', rotulo: 'Categoria', tipo: 'select', obrigatorio: true, opcoes: ['Laboratorial', 'Imagem', 'Cardiológico', 'Dermatológico', 'Oftalmológico', 'Outros'] },
      ],
      valor: { categoria: 'Laboratorial' }, confirmar: 'Incluir',
      salvar: v => this.catalogo.salvarItem('examesCatalogo', { nome: String(v['nome']), categoria: String(v['categoria']), ativo: true }),
    }).pipe(filter(Boolean)).subscribe(() => { this.store.aviso('Exame incluído na lista.'); this.recarregarExames.next(); });
  }

  private parcial(): Partial<AtendimentoClinico> | null {
    const f = this.form();
    if (!f) return null;
    const v = f.getRawValue();
    const diag = v.diagnosticoPrincipal;
    if (diag.diagnosticoId && this.diagnosticos().find(x => x.id === diag.diagnosticoId)?.nome !== diag.nome) diag.diagnosticoId = null;
    const problemas = (v.problemas as Problema[]).filter(p => p.descricao?.trim() || p.diferenciais.length || p.planoDiagnostico?.trim() || p.planoTerapeutico?.trim());
    return { raciocinio: { problemas }, diagnosticoPrincipal: diag };
  }

  protected salvar(): void {
    const f = this.form();
    if (!f) return;
    const v = f.getRawValue();
    const diag = v.diagnosticoPrincipal;
    // nome digitado que não está na lista não fica com id de outro diagnóstico
    if (diag.diagnosticoId && this.diagnosticos().find(x => x.id === diag.diagnosticoId)?.nome !== diag.nome) diag.diagnosticoId = null;
    const problemas = (v.problemas as Problema[]).filter(p => p.descricao?.trim() || p.diferenciais.length || p.planoDiagnostico?.trim() || p.planoTerapeutico?.trim());
    this.salvando.set(true);
    this.store.salvar({ raciocinio: { problemas }, diagnosticoPrincipal: diag }, 'Raciocínio clínico salvo.').subscribe({
      next: () => { this.salvando.set(false); f.markAsPristine(); },
      error: () => this.salvando.set(false),
    });
  }
}
