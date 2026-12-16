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
import { CatalogoService } from '../../../core/api/catalogo.service';
import { AtendimentoClinico, ItemLista, Problema } from '../../../core/models/atendimento.models';
import { DialogosService } from '../../../shared/dialogs/dialogos.service';
import { AtendimentoStore } from '../atendimento.store';
import { criarAutosave } from '../autosave';
import { RetornoProgramadoComponent } from '../retorno-programado.component';
import { NotasSecaoComponent } from './notas-secao.component';
import { semAcento } from '../../../core/util/texto';


@Component({
  selector: 'app-secao-raciocinio',
  imports: [RetornoProgramadoComponent, ReactiveFormsModule, MatAutocompleteModule, MatButtonModule, MatChipsModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatTooltipModule, NotasSecaoComponent],
  template: `
    <app-notas-secao secao="raciocinio" />
    @if (form(); as f) {
      <form [formGroup]="f" (ngSubmit)="salvar()" novalidate>
        <div class="bloco-titulo">
          <h3>Lista de problemas</h3>
          @if (podeIncluirExame()) { <button mat-stroked-button type="button" (click)="incluirExame()"><mat-icon>playlist_add</mat-icon>Incluir exame na lista</button> }
        </div>
        <div class="quadros-cab" aria-hidden="true"><span>Problema</span><span>Diagnósticos diferenciais</span><span>Conduta: plano diagnóstico e terapêutico</span></div>
        <div formArrayName="problemas" class="problemas">
          @for (g of problemas(f).controls; track $index; let i = $index) {
            <div [formGroupName]="i" class="quadros">
              <div class="quadro">
                <span class="n">{{ i + 1 }}</span>
                <mat-form-field class="inteira"><mat-label>Problema</mat-label><textarea matInput rows="3" formControlName="descricao" required placeholder="Ex.: vômito agudo"></textarea></mat-form-field>
                @if (editavel()) { <button mat-button type="button" class="remover" (click)="remover(f, i)"><mat-icon>delete_outline</mat-icon>Remover problema</button> }
              </div>
              <div class="quadro">
                <mat-form-field class="inteira">
                  <mat-label>Diferenciais</mat-label>
                  <mat-chip-grid #grade [disabled]="!editavel()" aria-label="Diagnósticos diferenciais">
                    @for (dif of diferenciais(g); track dif) {
                      <mat-chip-row (removed)="removerDiferencial(g, dif)">{{ dif }}<button matChipRemove [attr.aria-label]="'Remover ' + dif"><mat-icon>cancel</mat-icon></button></mat-chip-row>
                    }
                    <input placeholder="Digite e tecle Enter" [matChipInputFor]="grade" (matChipInputTokenEnd)="adicionarDiferencial(g, $event)">
                  </mat-chip-grid>
                </mat-form-field>
              </div>
              <div class="quadro">
                <mat-form-field class="inteira"><mat-label>Exames solicitados</mat-label>
                  <mat-select formControlName="exames" multiple>
                    @for (grupo of examesPorCategoria(); track grupo.categoria) {
                      <mat-optgroup [label]="grupo.categoria">@for (e of grupo.itens; track e.id) { <mat-option [value]="e.nome">{{ e.nome }}</mat-option> }</mat-optgroup>
                    }
                  </mat-select></mat-form-field>
                <mat-form-field class="inteira"><mat-label>Plano diagnóstico</mat-label><textarea matInput rows="2" formControlName="planoDiagnostico"></textarea></mat-form-field>
                <mat-form-field class="inteira"><mat-label>Plano terapêutico</mat-label><textarea matInput rows="2" formControlName="planoTerapeutico"></textarea></mat-form-field>
              </div>
            </div>
          } @empty { <p class="vazio">Nenhum problema listado. Inclua ao menos um.</p> }
        </div>
        @if (editavel()) { <button mat-stroked-button type="button" class="add" (click)="adicionar(f)"><mat-icon>add</mat-icon>Adicionar problema</button> }

        <h3>Diagnóstico principal</h3>
        <div formGroupName="diagnosticoPrincipal" class="pv-grid">
          <mat-form-field>
            <mat-label>Diagnóstico (lista padronizada)</mat-label>
            <input #q matInput formControlName="nome" [matAutocomplete]="auto" (input)="filtroDiag.set(q.value)">
            <mat-autocomplete #auto (optionSelected)="escolherDiagnostico(f, $event)">
              @for (x of diagnosticosFiltrados(); track x.id) { <mat-option [value]="x.nome">{{ x.nome }}</mat-option> }
            </mat-autocomplete>
            <mat-hint>Obrigatório para validar (ou a suspeita clínica).</mat-hint>
          </mat-form-field>
          <mat-form-field><mat-label>Prognóstico</mat-label>
            <mat-select formControlName="prognostico"><mat-option value="">—</mat-option>@for (p of store.dominios()?.prognosticos ?? []; track p) { <mat-option [value]="p">{{ p }}</mat-option> }</mat-select></mat-form-field>
          <mat-form-field class="span-all"><mat-label>Suspeita clínica (texto livre)</mat-label><input matInput formControlName="suspeita" placeholder="Quando o diagnóstico ainda depende dos exames"></mat-form-field>
        </div>


        <h3>Retorno</h3>
        <app-retorno-programado />

        @if (editavel()) {
          <div class="rodape-secao"><span></span><button mat-flat-button type="submit" [disabled]="salvando() || f.pristine"><mat-icon>save</mat-icon>Salvar raciocínio clínico</button></div>
        }
      </form>
    }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    .quadros-cab, .quadros { display: grid; grid-template-columns: 1fr 1fr 1.3fr; gap: 12px; }
    .quadros-cab { font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; color: var(--pv-text-muted); padding: 0 12px; }
    .problemas { display: flex; flex-direction: column; gap: 12px; }
    .quadros { padding: 12px; border: 1px solid var(--pv-border); border-radius: var(--pv-radius); background: var(--pv-surface-alt); }
    .quadro { display: flex; flex-direction: column; gap: 4px; position: relative; }
    .n { width: 24px; height: 24px; border-radius: 50%; background: var(--pv-primary-600); color: #fff; font-size: 12.5px; font-weight: 600; display: inline-flex; align-items: center; justify-content: center; margin-bottom: 6px; }
    .remover { align-self: flex-start; }
    .add { align-self: flex-start; }
    .retorno { width: 260px; }
    @media (max-width: 900px) { .quadros-cab { display: none; } .quadros { grid-template-columns: 1fr; } }
  `],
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
