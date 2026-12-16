// RF-56: incluir ou remarcar um horário da agenda. Impede dois horários do mesmo professor ao mesmo tempo, com opção de encaixe.
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { toSignal } from '@angular/core/rxjs-interop';
import { BuscaPacienteService } from '../../core/api/busca-paciente.service';
import { RequisitosService } from '../../core/api/requisitos.service';
import { ItemAgenda, OpcoesAgenda } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';

export interface DadosItemAgenda { opcoes: OpcoesAgenda; dataInicial: string; item?: ItemAgenda; }
interface Opcao { animalId: number; rotulo: string; }

@Component({
  selector: 'app-item-agenda-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatAutocompleteModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>{{ dados.item ? (dados.item.hora ? 'Remarcar horário' : 'Marcar horário') : 'Novo horário na agenda' }}</h2>
    <mat-dialog-content>
      <form [formGroup]="form" class="form" novalidate>
        @if (!dados.item) {
          <mat-form-field class="inteira" subscriptSizing="dynamic">
            <mat-label>Paciente (nome do animal, responsável ou telefone)</mat-label>
            <input matInput [formControl]="busca" [matAutocomplete]="auto" required autocomplete="off">
            <mat-autocomplete #auto="matAutocomplete" (optionSelected)="escolher($event.option.value)" [displayWith]="mostrar">
              @for (o of opcoes(); track o.animalId) { <mat-option [value]="o">{{ o.rotulo }}</mat-option> }
            </mat-autocomplete>
            @if (form.controls.animalId.touched && !form.controls.animalId.value) { <mat-error>Escolha o paciente na lista</mat-error> }
          </mat-form-field>
        } @else { <p class="inteira"><b>{{ dados.item.animal }}</b> · {{ dados.item.responsavel }}</p> }
        <mat-form-field subscriptSizing="dynamic"><mat-label>Tipo</mat-label><mat-select formControlName="tipo">@for (t of dados.opcoes.tipos; track t) { <mat-option [value]="t">{{ t }}</mat-option> }</mat-select></mat-form-field>
        <mat-form-field subscriptSizing="dynamic"><mat-label>Professor</mat-label><mat-select formControlName="professorId"><mat-option [value]="null">Sem professor definido</mat-option>
          @for (p of dados.opcoes.professores; track p.id) { <mat-option [value]="p.id">{{ p.nome }}</mat-option> }</mat-select></mat-form-field>
        <mat-form-field subscriptSizing="dynamic"><mat-label>Data</mat-label><input matInput type="date" formControlName="data" required></mat-form-field>
        <mat-form-field subscriptSizing="dynamic"><mat-label>Hora</mat-label><input matInput type="time" formControlName="hora"><mat-hint>Duração padrão: {{ dados.opcoes.config.duracaoMin }} min</mat-hint></mat-form-field>
        @if (dados.item?.hora) { <mat-form-field class="inteira" subscriptSizing="dynamic"><mat-label>Motivo da remarcação (opcional)</mat-label><input matInput formControlName="motivo"></mat-form-field> }
        <mat-form-field class="inteira" subscriptSizing="dynamic"><mat-label>Observação (opcional)</mat-label><input matInput formControlName="observacao"></mat-form-field>
        @if (conflito()) { <mat-checkbox formControlName="encaixe" class="inteira">Marcar como encaixe: manter os dois horários do professor</mat-checkbox> }
        @if (erro()) { <p class="erro inteira" role="alert"><mat-icon>error</mat-icon>{{ erro() }}</p> }
        @if (dados.item?.remarcacoes?.length) {
          <p class="inteira muted">Horário anterior guardado: {{ ultimaRemarcacao() }}</p>
        }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancelar</button>
      <button mat-flat-button type="button" (click)="salvar()" [disabled]="salvando()">Salvar</button>
    </mat-dialog-actions>
  `,
  styles: [`
    .form { display: grid; grid-template-columns: 1fr 1fr; gap: 18px 14px; align-items: start; padding-top: 8px; min-width: min(560px, 80vw); mat-form-field { width: 100%; } @media (max-width: 640px) { grid-template-columns: 1fr; min-width: 0; } }
    .inteira { grid-column: 1 / -1; } .erro { display: flex; gap: 6px; align-items: center; color: var(--pv-danger); margin: 0 0 8px; } .muted { color: var(--pv-text-muted); margin: 0; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ItemAgendaDialogComponent {
  protected readonly dados = inject<DadosItemAgenda>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<ItemAgendaDialogComponent, ItemAgenda>>(MatDialogRef);
  private readonly req = inject(RequisitosService);
  private readonly pacientes = inject(BuscaPacienteService);
  private readonly fb = inject(FormBuilder);
  protected readonly salvando = signal(false);
  protected readonly erro = signal('');
  protected readonly conflito = signal(false);
  protected readonly busca = this.fb.nonNullable.control<string | Opcao>('');
  protected readonly form = this.fb.group({
    animalId: [this.dados.item?.animalId ?? (null as number | null), Validators.required], tipo: [this.dados.item?.tipo ?? 'Consulta'], professorId: [this.dados.item?.professorId ?? (null as number | null)],
    data: [this.dados.item?.data ?? this.dados.dataInicial, Validators.required], hora: [this.dados.item?.hora ?? ''], observacao: [this.dados.item?.observacao ?? ''], motivo: [''], encaixe: [false],
  });
  protected readonly opcoes = toSignal(this.busca.valueChanges.pipe(
    debounceTime(250), distinctUntilChanged(),
    switchMap(v => (typeof v === 'string' && v.trim().length >= 2 ? this.pacientes.buscar(v.trim(), 'all') : of([]))),
    switchMap(r => of(r.flatMap(x => x.animais.map(a => ({ animalId: a.id, rotulo: `${a.nome} · ${a.especieDescricao || a.especie} · ${x.responsavel.nome}` } as Opcao))).slice(0, 15))),
  ), { initialValue: [] as Opcao[] });

  protected mostrar = (o: Opcao | string | null): string => (typeof o === 'string' ? o : (o?.rotulo ?? ''));
  protected escolher(o: Opcao): void { this.form.controls.animalId.setValue(o.animalId); }
  protected ultimaRemarcacao(): string { const r = this.dados.item!.remarcacoes.at(-1)!; return `${r.data.split('-').reverse().join('/')} às ${r.hora}`; }

  protected salvar(): void {
    this.erro.set('');
    if (this.form.invalid) { this.form.markAllAsTouched(); this.erro.set(this.form.controls.animalId.invalid ? 'Escolha o paciente na lista.' : 'Informe a data.'); return; }
    const v = this.form.getRawValue();
    const corpo = { animalId: v.animalId!, tipo: v.tipo as 'Consulta' | 'Retorno', data: v.data!, hora: v.hora || null, professorId: v.professorId, observacao: v.observacao ?? '', encaixe: v.encaixe ?? false };
    this.salvando.set(true);
    (this.dados.item ? this.req.alterarItem(this.dados.item.id, { ...corpo, motivo: v.motivo ?? '' }) : this.req.criarItem(corpo)).subscribe({
      next: i => this.ref.close(i),
      error: e => { this.salvando.set(false); this.conflito.set(e?.error?.conflito === true); this.erro.set(mensagemDeErro(e)); },
    });
  }
}
