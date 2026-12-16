// RF-52: registra a resposta do responsável ao aviso (confirma, pede outro horário, cancela ou texto livre).
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { RequisitosService } from '../../core/api/requisitos.service';
import { Mensagem } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';

@Component({
  selector: 'app-resposta-aviso-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatRadioModule],
  template: `
    <h2 mat-dialog-title>Resposta do responsável</h2>
    <mat-dialog-content>
      <form [formGroup]="form" class="form">
        <mat-radio-group formControlName="tipo" aria-label="Resposta" class="opcoes">
          <mat-radio-button value="confirma">Confirma o horário</mat-radio-button>
          <mat-radio-button value="outro-horario">Pede outro horário</mat-radio-button>
          <mat-radio-button value="cancela">Cancela</mat-radio-button>
          <mat-radio-button value="texto">Outra resposta (texto livre)</mat-radio-button>
        </mat-radio-group>
        @if (form.controls.tipo.value === 'outro-horario') {
          <div class="linha"><mat-form-field><mat-label>Data sugerida</mat-label><input matInput type="date" formControlName="novaData"></mat-form-field>
            <mat-form-field><mat-label>Hora sugerida</mat-label><input matInput type="time" formControlName="novaHora"></mat-form-field></div>
          <p class="muted">A nova data só vale depois de a recepção aceitar na agenda.</p>
        }
        @if (['texto', 'outro-horario', 'cancela'].includes(form.controls.tipo.value)) {
          <mat-form-field class="inteira"><mat-label>Texto da resposta{{ form.controls.tipo.value === 'texto' ? '' : ' (opcional)' }}</mat-label><textarea matInput rows="2" formControlName="texto"></textarea></mat-form-field>
        }
        @if (erro()) { <p class="erro" role="alert">{{ erro() }}</p> }
      </form>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button type="button" mat-dialog-close>Cancelar</button>
      <button mat-flat-button type="button" (click)="salvar()" [disabled]="salvando()">Registrar</button>
    </mat-dialog-actions>
  `,
  styles: ['.form { display: flex; flex-direction: column; gap: 8px; min-width: min(460px, 80vw); } .opcoes { display: flex; flex-direction: column; } .linha { display: flex; gap: 12px; flex-wrap: wrap; } .inteira { width: 100%; } .muted { margin: 0; color: var(--pv-text-muted); font-size: 13px; } .erro { color: var(--pv-danger); margin: 0; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RespostaAvisoDialogComponent {
  private readonly mensagem = inject<Mensagem>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<RespostaAvisoDialogComponent, boolean>>(MatDialogRef);
  private readonly req = inject(RequisitosService);
  protected readonly salvando = signal(false);
  protected readonly erro = signal('');
  protected readonly form = inject(FormBuilder).nonNullable.group({ tipo: 'confirma' as 'confirma' | 'outro-horario' | 'cancela' | 'texto', texto: '', novaData: '', novaHora: '' });

  protected salvar(): void {
    const v = this.form.getRawValue();
    if (v.tipo === 'texto' && !v.texto.trim()) { this.erro.set('Escreva a resposta do responsável.'); return; }
    this.salvando.set(true);
    this.req.responderMensagem(this.mensagem.id, { tipo: v.tipo, texto: v.texto, novaData: v.novaData || undefined, novaHora: v.novaHora || undefined }).subscribe({
      next: () => this.ref.close(true),
      error: e => { this.salvando.set(false); this.erro.set(mensagemDeErro(e)); },
    });
  }
}
