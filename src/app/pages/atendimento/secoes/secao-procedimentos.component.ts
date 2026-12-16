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
import { CatalogoService } from '../../../core/api/catalogo.service';
import { AtendimentoClinico, Medicamento, Procedimento } from '../../../core/models/atendimento.models';
import { AtendimentoStore } from '../atendimento.store';
import { criarAutosave } from '../autosave';
import { NotasSecaoComponent } from './notas-secao.component';

@Component({
  selector: 'app-secao-procedimentos',
  imports: [ReactiveFormsModule, MatAutocompleteModule, MatButtonModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, NotasSecaoComponent],
  template: `
    <app-notas-secao secao="procedimentos" />
    @if (form(); as f) {
      @let d = store.dominios();
      <form [formGroup]="f" (ngSubmit)="salvar()" novalidate>
        <div formArrayName="procedimentos" class="lista">
          @for (g of lista(f).controls; track $index; let i = $index) {
            <div [formGroupName]="i" class="proc">
              <div class="topo">
                <mat-form-field class="tipo"><mat-label>Tipo</mat-label>
                  <mat-select formControlName="tipo" required>@for (t of d?.tiposProcedimento ?? []; track t.valor) { <mat-option [value]="t.valor">{{ t.rotulo }}</mat-option> }</mat-select></mat-form-field>
                @if (editavel()) { <button mat-icon-button type="button" (click)="lista(f).removeAt(i); f.markAsDirty()" aria-label="Remover procedimento"><mat-icon>delete_outline</mat-icon></button> }
              </div>
              @switch (g.get('tipo')?.value) {
                @case ('medicamento') {
                  <div class="campos">
                    <mat-form-field><mat-label>Medicamento</mat-label>
                      <input #q matInput formControlName="medicamento" [matAutocomplete]="auto" (input)="busca$.next(q.value)">
                      <mat-autocomplete #auto (optionSelected)="escolher(g, $event)">
                        @for (m of sugestoes(); track m.id) { <mat-option [value]="m">{{ m.nomeComercial }} · {{ m.apresentacao }}</mat-option> }
                      </mat-autocomplete></mat-form-field>
                    <mat-form-field><mat-label>Princípio ativo</mat-label><input matInput formControlName="principioAtivo"></mat-form-field>
                    <mat-form-field><mat-label>Dose</mat-label><input matInput formControlName="dose" placeholder="Ex.: 0,2 mg/kg"></mat-form-field>
                    <mat-form-field><mat-label>Volume</mat-label><input matInput formControlName="volume" placeholder="Ex.: 0,5 mL"></mat-form-field>
                    <mat-form-field><mat-label>Via</mat-label>
                      <mat-select formControlName="via">@for (v of d?.vias ?? []; track v) { <mat-option [value]="v">{{ v }}</mat-option> }</mat-select></mat-form-field>
                  </div>
                }
                @case ('coleta') {
                  <div class="campos">
                    <mat-form-field><mat-label>Material coletado</mat-label>
                      <mat-select formControlName="material">@for (m of d?.materiaisColeta ?? []; track m) { <mat-option [value]="m">{{ m }}</mat-option> }</mat-select></mat-form-field>
                    <mat-form-field><mat-label>Forma de coleta</mat-label>
                      <mat-select formControlName="forma">@for (m of d?.formasColeta ?? []; track m) { <mat-option [value]="m">{{ m }}</mat-option> }</mat-select></mat-form-field>
                    <mat-form-field><mat-label>Local</mat-label><input matInput formControlName="local" placeholder="Ex.: veia cefálica esquerda"></mat-form-field>
                  </div>
                }
                @case ('ferida') {
                  <div class="campos">
                    <mat-form-field><mat-label>Localização da ferida</mat-label><input matInput formControlName="localizacao"></mat-form-field>
                    <mat-form-field><mat-label>Como foi o manejo</mat-label><input matInput formControlName="manejo" placeholder="Ex.: limpeza, desbridamento, curativo"></mat-form-field>
                    <mat-form-field><mat-label>Materiais utilizados</mat-label><input matInput formControlName="materiais"></mat-form-field>
                  </div>
                }
              }
              <mat-form-field class="inteira"><mat-label>Observação</mat-label><input matInput formControlName="descricao"></mat-form-field>
            </div>
          } @empty { <p class="vazio">Nenhum procedimento registrado nesta consulta.</p> }
        </div>
        @if (editavel()) {
          <div class="rodape-secao">
            <button mat-stroked-button type="button" (click)="adicionar(f)"><mat-icon>add</mat-icon>Adicionar procedimento</button>
            <button mat-flat-button type="submit" [disabled]="salvando() || f.pristine"><mat-icon>save</mat-icon>Salvar procedimentos</button>
          </div>
        }
      </form>
    }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    .lista { display: flex; flex-direction: column; gap: 12px; }
    .proc { border: 1px solid var(--pv-border); border-radius: var(--pv-radius); padding: 12px 12px 4px; background: var(--pv-surface-alt); }
    .topo { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; .tipo { width: 300px; max-width: 100%; } }
    .campos { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; @media (max-width: 900px) { grid-template-columns: 1fr; } }
  `],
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
