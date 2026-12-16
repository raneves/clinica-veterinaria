// RF-53: como o retorno é programado. Três opções: data definida, previsão em X dias (a recepção agenda depois) ou
// dispensa do retorno (só professor / médico-veterinário, com justificativa).
import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { RequisitosService } from '../../core/api/requisitos.service';
import { mensagemDeErro } from '../../core/util/http-error';
import { AtendimentoStore } from './atendimento.store';

@Component({
  selector: 'app-retorno-programado',
  imports: [DatePipe, ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule],
  template: `
    @if (atual(); as p) {
      <p class="atual" [class.dispensa]="p.tipo === 'dispensa'">
        <mat-icon>{{ p.tipo === 'dispensa' ? 'event_busy' : 'event_available' }}</mat-icon>
        <span>
          @switch (p.tipo) {
            @case ('data') { Retorno com data definida: <b>{{ store.atendimento()?.retornoPrevisto | date: 'dd/MM/yyyy' }}</b> }
            @case ('previsao') { Retorno previsto em <b>{{ p.dias }} dias</b> ({{ store.atendimento()?.retornoPrevisto | date: 'dd/MM/yyyy' }}); a recepção agenda o horário na fila "a agendar". }
            @case ('dispensa') { Retorno dispensado por {{ p.definidoPor.nome }}: “{{ p.justificativa }}” }
          }
        </span>
      </p>
    } @else { <p class="muted">Nenhuma decisão registrada sobre o retorno deste caso.</p> }

    @if (podeAlterar()) {
      <form [formGroup]="form" (ngSubmit)="salvar()" novalidate class="form">
        <mat-button-toggle-group formControlName="tipo" aria-label="Como será o retorno" hideSingleSelectionIndicator>
          <mat-button-toggle value="data">Data definida</mat-button-toggle>
          <mat-button-toggle value="previsao">Previsão em X dias</mat-button-toggle>
          @if (store.ehVeterinario()) { <mat-button-toggle value="dispensa">Dispensa retorno</mat-button-toggle> }
        </mat-button-toggle-group>
        @switch (form.controls.tipo.value) {
          @case ('data') {
            <div class="campos">
              <mat-form-field><mat-label>Data do retorno</mat-label><input matInput type="date" formControlName="data" [min]="store.atendimento()?.data" required></mat-form-field>
              <mat-form-field><mat-label>Hora (opcional)</mat-label><input matInput type="time" formControlName="hora"><mat-hint>Sem hora, entra na fila "a agendar".</mat-hint></mat-form-field>
              @if (conflito()) { <mat-checkbox formControlName="encaixe">Marcar como encaixe (o professor já tem horário)</mat-checkbox> }
            </div>
          }
          @case ('previsao') {
            <div class="campos">
              <mat-form-field><mat-label>Voltar em quantos dias?</mat-label><input matInput type="number" min="1" max="365" formControlName="dias" required>
                <mat-hint>Prazo de retorno da clínica: {{ prazo() }} dias. Depois disso, abre como nova consulta.</mat-hint></mat-form-field>
            </div>
          }
          @case ('dispensa') {
            <mat-form-field class="inteira"><mat-label>Justificativa da dispensa</mat-label><textarea matInput rows="2" formControlName="justificativa" required></textarea></mat-form-field>
          }
        }
        @if (aviso()) { <p class="aviso"><mat-icon>info</mat-icon>{{ aviso() }}</p> }
        @if (erro()) { <p class="erro" role="alert"><mat-icon>error</mat-icon>{{ erro() }}</p> }
        <div><button mat-flat-button type="submit" [disabled]="salvando() || !form.controls.tipo.value"><mat-icon>event</mat-icon>Registrar decisão sobre o retorno</button></div>
      </form>
    }
  `,
  styles: [`
    :host { display: flex; flex-direction: column; gap: 10px; }
    .atual { display: flex; gap: 8px; align-items: center; margin: 0; padding: 10px 12px; border: 1px solid var(--pv-success-bd); background: var(--pv-success-bg); border-radius: var(--pv-radius-sm);
      &.dispensa { border-color: var(--pv-border); background: var(--pv-surface-alt); } mat-icon { flex: none; } }
    .form { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
    .campos { display: flex; flex-wrap: wrap; gap: 12px; align-items: flex-start; }
    .inteira { width: 100%; max-width: 560px; }
    .aviso, .erro { display: flex; gap: 6px; align-items: center; margin: 0; font-size: 13.5px; mat-icon { font-size: 18px; width: 18px; height: 18px; } }
    .aviso { color: var(--pv-warning-fg, #8a5300); } .erro { color: var(--pv-danger); }
    .muted { margin: 0; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RetornoProgramadoComponent {
  protected readonly store = inject(AtendimentoStore);
  private readonly req = inject(RequisitosService);
  private readonly fb = inject(FormBuilder);
  protected readonly salvando = signal(false);
  protected readonly aviso = signal('');
  protected readonly erro = signal('');
  protected readonly conflito = signal(false);
  protected readonly atual = computed(() => this.store.atendimento()?.retornoProgramado ?? null);
  protected readonly prazo = signal(30);
  /** Recepção, aluno e professor ajustam o retorno mesmo depois da validação (é decisão de agenda, não do registro clínico). */
  protected readonly podeAlterar = computed(() => ['recepcao', 'aluno', 'professor', 'rt'].includes(this.store.perfil() ?? ''));
  protected readonly form = this.fb.nonNullable.group({ tipo: '' as '' | 'data' | 'previsao' | 'dispensa', data: '', hora: '', dias: 15, justificativa: '', encaixe: false });

  constructor() {
    effect(() => {
      const c = this.store.dados()?.clinica as { retornoDiasMaximo?: number } | null;
      untracked(() => this.prazo.set(c?.retornoDiasMaximo ?? 30));
    });
  }

  protected salvar(): void {
    const a = this.store.atendimento();
    const v = this.form.getRawValue();
    if (!a || !v.tipo) return;
    this.erro.set(''); this.aviso.set(''); this.conflito.set(false);
    this.salvando.set(true);
    this.req.programarRetorno(a.id, { tipo: v.tipo, data: v.data || undefined, hora: v.hora || undefined, dias: v.tipo === 'previsao' ? Number(v.dias) : undefined, justificativa: v.justificativa, encaixe: v.encaixe }).subscribe({
      next: r => {
        this.salvando.set(false);
        this.store.dados.update(d => (d ? { ...d, atendimento: { ...d.atendimento, retornoPrevisto: r.atendimento.retornoPrevisto, retornoProgramado: r.atendimento.retornoProgramado, historico: r.atendimento.historico } } : d));
        this.aviso.set(r.aviso ?? '');
        this.store.aviso(v.tipo === 'dispensa' ? 'Retorno dispensado.' : 'Retorno programado.');
      },
      error: e => {
        this.salvando.set(false);
        this.conflito.set(e?.error?.conflito === true);
        this.erro.set(mensagemDeErro(e));
      },
    });
  }
}
