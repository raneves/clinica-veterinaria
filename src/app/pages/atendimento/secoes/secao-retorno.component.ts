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
import { AtendimentoClinico, EfeitoTratamento, RegistroRetorno } from '../../../core/models/atendimento.models';
import { StatusBadgeComponent } from '../../../shared/status-badge.component';
import { AtendimentoStore } from '../atendimento.store';
import { NotasSecaoComponent } from './notas-secao.component';

@Component({
  selector: 'app-secao-retorno',
  imports: [DatePipe, DecimalPipe, RouterLink, ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, StatusBadgeComponent, NotasSecaoComponent],
  template: `
    <app-notas-secao secao="retorno" />
    @if (origem(); as o) {
      <div class="origem">
        <div class="cab"><mat-icon>history</mat-icon>
          <span>Atendimento de origem <a [routerLink]="['/atendimentos', o.atendimento.numero]"><b>{{ o.atendimento.numero }}</b></a> · {{ o.atendimento.data | date: 'dd/MM/yyyy' }} · {{ o.atendimento.diagnostico || o.atendimento.tipo }}</span>
          <span class="peso">Último peso: <b>{{ o.ultimoPeso ? (o.ultimoPeso.pesoKg | number: '1.2-2' : 'pt-BR') + ' kg' : '—' }}</b></span>
        </div>
        @if (o.prescricoes.length) {
          <ul class="presc">
            @for (p of o.prescricoes; track p.id) {
              <li><b>{{ p.medicamento }}</b> · {{ p.dose }} · {{ p.via }} · {{ p.frequencia }} · {{ p.duracao }}
                @if (p.controleEspecial) { <app-status-badge texto="Receita controlada" /> }</li>
            }
          </ul>
        } @else { <p class="muted">Sem prescrição no atendimento de origem.</p> }
      </div>
    }

    @if (form(); as f) {
      @let d = store.dominios();
      <form [formGroup]="f" (ngSubmit)="salvar()" novalidate>
        <mat-checkbox formControlName="realizado">Retorno realizado (o animal foi reapresentado)</mat-checkbox>

        <h3>Adesão ao tratamento</h3>
        <div class="pv-grid">
          <mat-form-field><mat-label>O responsável seguiu o tratamento?</mat-label>
            <mat-select formControlName="adesao" required>@for (o of d?.adesoes ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
          @if (f.get('adesao')?.value && f.get('adesao')?.value !== 'Total') {
            <mat-form-field><mat-label>Motivo</mat-label><input matInput formControlName="motivoAdesao" required placeholder="Ex.: dificuldade de administrar, custo"></mat-form-field>
          }
        </div>

        <h3>Efeitos do tratamento</h3>
        <div formGroupName="efeitos" class="col">
          <div class="linha"><span>Houve efeito adverso ou indesejado?</span>
            <mat-button-toggle-group formControlName="houve" aria-label="Houve efeito adverso" hideSingleSelectionIndicator>
              <mat-button-toggle [value]="false">Não</mat-button-toggle><mat-button-toggle [value]="true">Sim</mat-button-toggle>
            </mat-button-toggle-group></div>
          @if (f.get(['efeitos', 'houve'])?.value === true) {
            <div formArrayName="itens" class="col">
              @for (g of efeitos(f).controls; track $index; let i = $index) {
                <div [formGroupName]="i" class="efeito">
                  <mat-form-field><mat-label>Medicamento (da prescrição de origem)</mat-label>
                    <mat-select formControlName="medicamento" required>
                      @for (p of origem()?.prescricoes ?? []; track p.id) { <mat-option [value]="p.medicamento">{{ p.medicamento }}</mat-option> }
                      <mat-option value="Outro / não identificado">Outro / não identificado</mat-option>
                    </mat-select></mat-form-field>
                  <mat-form-field class="desc"><mat-label>Descrição</mat-label><input matInput formControlName="descricao" required></mat-form-field>
                  <mat-form-field><mat-label>Gravidade</mat-label>
                    <mat-select formControlName="gravidade" required>@for (o of d?.gravidades ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select></mat-form-field>
                  @if (editavel()) { <button mat-icon-button type="button" (click)="efeitos(f).removeAt(i); f.markAsDirty()" aria-label="Remover efeito"><mat-icon>close</mat-icon></button> }
                </div>
              }
              @if (editavel()) { <button mat-stroked-button type="button" class="add" (click)="adicionarEfeito(f)"><mat-icon>add</mat-icon>Adicionar efeito</button> }
            </div>
            <mat-checkbox formControlName="ajustePrescricao">É preciso ajustar a prescrição</mat-checkbox>
            @if (f.get(['efeitos', 'ajustePrescricao'])?.value) {
              <p class="dica"><mat-icon>info</mat-icon>Faça a nova prescrição na aba Prescrição deste retorno e emita o receituário de novo.
                <button mat-button type="button" (click)="irParaPrescricao.emit()">Ir para a prescrição</button></p>
            }
          }
        </div>

        <h3>Evolução clínica e desfecho</h3>
        <mat-form-field class="inteira"><mat-label>Evolução clínica</mat-label><textarea matInput rows="3" formControlName="evolucao" placeholder="Como o paciente evoluiu desde a consulta de origem"></textarea></mat-form-field>
        <mat-form-field class="desfecho"><mat-label>Desfecho do caso</mat-label>
          <mat-select formControlName="desfecho"><mat-option value="">Caso em acompanhamento</mat-option>@for (o of d?.desfechosCaso ?? []; track o) { <mat-option [value]="o">{{ o }}</mat-option> }</mat-select>
          <mat-hint>Obrigatório para encerrar o caso (validar o retorno).</mat-hint></mat-form-field>

        @if (editavel()) {
          <div class="rodape-secao"><span class="muted">No retorno, repita também peso, anamnese e exame físico nas abas anteriores.</span>
            <button mat-flat-button type="submit" [disabled]="salvando() || f.pristine"><mat-icon>save</mat-icon>Salvar retorno</button></div>
        }
      </form>
    }
  `,
  styleUrl: './secoes.scss',
  styles: [`
    .origem { border: 1px solid var(--pv-info-bd); background: var(--pv-info-bg); border-radius: var(--pv-radius); padding: 12px 14px; display: flex; flex-direction: column; gap: 8px;
      .cab { display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; font-size: 14px; mat-icon { color: var(--pv-info); } a { color: inherit; } .peso { margin-left: auto; } }
      .presc { margin: 0; padding-left: 22px; font-size: 13.5px; display: flex; flex-direction: column; gap: 4px; } }
    .linha { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; font-size: 14px; }
    .efeito { display: grid; grid-template-columns: 1fr 1.4fr .8fr auto; gap: 8px; align-items: flex-start; @media (max-width: 900px) { grid-template-columns: 1fr; } }
    .add { align-self: flex-start; }
    .desfecho { width: 320px; max-width: 100%; }
    .dica { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin: 0; color: var(--pv-info-fg); font-size: 13.5px; mat-icon { font-size: 18px; width: 18px; height: 18px; } }
  `],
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
