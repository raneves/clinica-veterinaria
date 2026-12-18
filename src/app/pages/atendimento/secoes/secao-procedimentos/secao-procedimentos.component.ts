// RF-15: tratamentos feitos durante a consulta. Os campos mudam conforme o tipo: medicamento aplicado (princípio ativo,
// dose, volume e via), coleta de material biológico (material, forma e local) ou manejo de ferida (localização e materiais).
import { ChangeDetectionStrategy, Component, DestroyRef, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule, MatAutocompleteSelectedEvent } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { Subject, catchError, debounceTime, of, switchMap } from 'rxjs';
import { CatalogoService } from '../../../../core/api/catalogo.service';
import { AtendimentoClinico, Medicamento, Procedimento } from '../../../../core/models/atendimento.models';
import { AtendimentoStore } from '../../atendimento.store';
import { criarAutosave } from '../../autosave';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';

@Component({
  selector: 'app-secao-procedimentos',
  imports: [ReactiveFormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, NotasSecaoComponent],
  templateUrl: './secao-procedimentos.component.html',
  styleUrls: ['../secoes.css', './secao-procedimentos.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoProcedimentosComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly catalogo = inject(CatalogoService);
  private readonly fb = inject(FormBuilder);
  private readonly ligarAutosave = criarAutosave(this.store, 'procedimentos', () => this.form(), () => this.parcial(), inject(DestroyRef));
  protected readonly form = signal<FormGroup | null>(null);
  protected readonly salvando = signal(false);
  protected readonly editavel = signal(false);
  protected readonly busca$ = new Subject<string>();
  protected readonly sugestoes = toSignal(this.busca$.pipe(debounceTime(200), switchMap(q => this.catalogo.buscarMedicamentos(q).pipe(catchError(() => of([] as Medicamento[]))))), { initialValue: [] as Medicamento[] });

  constructor() {
    effect(() => {
      const a = this.store.atendimento();
      if (!a) return;
      untracked(() => {
        this.editavel.set(this.store.podeEditar('procedimentos'));
        const atual = this.form();
        if (!atual || atual.pristine) this.montar(a);
      });
    });
  }

  private item(p?: Procedimento) {
    return this.fb.group({
      tipo: [p?.tipo ?? 'medicamento'], descricao: [p?.descricao ?? ''],
      medicamento: [p?.medicamento ?? ''], principioAtivo: [p?.principioAtivo ?? ''], dose: [p?.dose ?? ''], volume: [p?.volume ?? ''], via: [p?.via ?? ''],
      material: [p?.material ?? ''], forma: [p?.forma ?? ''], local: [p?.local ?? ''],
      localizacao: [p?.localizacao ?? ''], manejo: [p?.manejo ?? ''], materiais: [p?.materiais ?? ''],
    });
  }
  private montar(a: AtendimentoClinico): void {
    const f = this.fb.group({ procedimentos: this.fb.array((a.procedimentos ?? []).map(p => this.item(p))) });
    if (!this.editavel()) f.disable({ emitEvent: false });
    this.ligarAutosave(f);
    this.form.set(f);
  }
  protected lista(f: FormGroup): FormArray<FormGroup> { return f.get('procedimentos') as FormArray<FormGroup>; }
  protected adicionar(f: FormGroup): void { this.lista(f).push(this.item()); f.markAsDirty(); }
  protected escolher(g: FormGroup, e: MatAutocompleteSelectedEvent): void {
    const m = e.option.value as Medicamento;
    g.patchValue({ medicamento: m.nomeComercial, principioAtivo: m.principioAtivo });
  }

  /** Guarda só os campos do tipo escolhido. */
  private parcial(): Partial<AtendimentoClinico> | null {
    const f = this.form();
    if (!f) return null;
    const campos: Record<string, (keyof Procedimento)[]> = {
      medicamento: ['medicamento', 'principioAtivo', 'dose', 'volume', 'via'], coleta: ['material', 'forma', 'local'], ferida: ['localizacao', 'manejo', 'materiais'],
    };
    const procedimentos = (f.getRawValue().procedimentos as Procedimento[]).map(p => ({
      tipo: p.tipo, descricao: p.descricao?.trim() ?? '', ...Object.fromEntries(campos[p.tipo].map(c => [c, String(p[c] ?? '').trim()])),
    })) as Procedimento[];
    return { procedimentos };
  }

  protected salvar(): void {
    const f = this.form();
    const p = this.parcial();
    if (!f || !p) return;
    this.salvando.set(true);
    this.store.salvar(p, 'Procedimentos salvos.').subscribe({
      next: () => { this.salvando.set(false); f.markAsPristine(); },
      error: () => this.salvando.set(false),
    });
  }
}
