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
import { RequisitosService } from '../../../core/api/requisitos.service';
import { mensagemDeErro } from '../../../core/util/http-error';
import { AtendimentoStore } from '../atendimento.store';

@Component({
  selector: 'app-retorno-programado',
  imports: [DatePipe, ReactiveFormsModule, MatButtonModule, MatButtonToggleModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule],
  templateUrl: './retorno-programado.component.html',
  styleUrl: './retorno-programado.component.css',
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
