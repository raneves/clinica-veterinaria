// RF-23 a RF-26: retorno ligado ao atendimento de origem (último peso e prescrição anterior), adesão ao tratamento,
// efeitos do tratamento (inclusive adversos) e evolução clínica com desfecho do caso.
import { ChangeDetectionStrategy, Component, computed, effect, inject, output, signal, untracked } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AtendimentoClinico, EfeitoTratamento, RegistroRetorno } from '../../../../core/models/atendimento.models';
import { StatusBadgeComponent } from '../../../../shared/status-badge/status-badge.component';
import { AtendimentoStore } from '../../atendimento.store';
import { NotasSecaoComponent } from '../notas-secao/notas-secao.component';

@Component({
  selector: 'app-secao-retorno',
  imports: [DatePipe, DecimalPipe, RouterLink, ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, StatusBadgeComponent, NotasSecaoComponent],
  templateUrl: './secao-retorno.component.html',
  styleUrls: ['../secoes.css', './secao-retorno.component.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SecaoRetornoComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly fb = inject(FormBuilder);
  readonly irParaPrescricao = output<void>();
  protected readonly origem = computed(() => this.store.dados()?.origem ?? null);
  protected readonly form = signal<FormGroup | null>(null);
  protected readonly salvando = signal(false);
  protected readonly editavel = signal(false);

  constructor() {
    effect(() => {
      const a = this.store.atendimento();
      if (!a) return;
      untracked(() => {
        this.editavel.set(this.store.podeEditar('retorno'));
        const atual = this.form();
        if (!atual || atual.pristine) this.montar(a);
      });
    });
  }

  private efeitoForm(e?: EfeitoTratamento) { return this.fb.group({ medicamento: [e?.medicamento ?? ''], descricao: [e?.descricao ?? ''], gravidade: [e?.gravidade ?? ''] }); }
  private montar(a: AtendimentoClinico): void {
    const r: RegistroRetorno = a.retorno ?? {};
    const f = this.fb.group({
      realizado: [r.realizado ?? true], adesao: [r.adesao ?? ''], motivoAdesao: [r.motivoAdesao ?? ''],
      efeitos: this.fb.group({
        houve: this.fb.control<boolean | null>(r.efeitos?.houve ?? null),
        itens: this.fb.array((r.efeitos?.itens ?? []).map(e => this.efeitoForm(e))),
        ajustePrescricao: [r.efeitos?.ajustePrescricao ?? false],
      }),
      evolucao: [r.evolucao ?? ''], desfecho: [r.desfecho ?? ''],
    });
    if (!this.editavel()) f.disable({ emitEvent: false });
    this.form.set(f);
  }
  protected efeitos(f: FormGroup): FormArray<FormGroup> { return f.get(['efeitos', 'itens']) as FormArray<FormGroup>; }
  protected adicionarEfeito(f: FormGroup): void { this.efeitos(f).push(this.efeitoForm()); f.markAsDirty(); }

  protected salvar(): void {
    const f = this.form();
    if (!f) return;
    const v = f.getRawValue() as RegistroRetorno;
    if (v.efeitos?.houve === true && !(v.efeitos.itens ?? []).length) { this.store.aviso('Informe ao menos um efeito, ou marque "Não".'); return; }
    if (v.efeitos && v.efeitos.houve !== true) v.efeitos = { houve: v.efeitos.houve, itens: [], ajustePrescricao: false };
    if (v.adesao === 'Total') v.motivoAdesao = '';
    this.salvando.set(true);
    this.store.salvar({ retorno: v }, 'Retorno salvo.').subscribe({
      next: () => { this.salvando.set(false); f.markAsPristine(); },
      error: () => this.salvando.set(false),
    });
  }
}
