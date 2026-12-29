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
import { BuscaPacienteService } from '../../../core/api/busca-paciente.service';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { ItemAgenda, OpcoesAgenda } from '../../../core/models/requisitos.models';
import { mensagemDeErro } from '../../../core/util/http-error';

export interface DadosItemAgenda { opcoes: OpcoesAgenda; dataInicial: string; item?: ItemAgenda; }
interface Opcao { animalId: number; rotulo: string; }

@Component({
  selector: 'app-item-agenda-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatAutocompleteModule, MatButtonModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule],
  templateUrl: './item-agenda.dialog.html',
  styleUrl: './item-agenda.dialog.css',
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
    switchMap(r => of(r.flatMap(x => x.animais.filter(a => !a.vinculo || !r.some(y => y.animais.some(b => b.id === a.id && !b.vinculo))).map(a => ({ animalId: a.id, rotulo: `${a.nome} · ${a.especieDescricao || a.especie} · ${x.responsavel.nome}` } as Opcao))).slice(0, 15))),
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
