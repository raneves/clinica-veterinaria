// RF-52: registra a resposta do responsável ao aviso (confirma, pede outro horário, cancela ou texto livre).
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { RequisitosService } from '../../../core/api/requisitos.service';
import { Mensagem } from '../../../core/models/requisitos.models';
import { mensagemDeErro } from '../../../core/util/http-error';

@Component({
  selector: 'app-resposta-aviso-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule, MatRadioModule],
  templateUrl: './resposta-aviso.dialog.html',
  styleUrl: './resposta-aviso.dialog.css',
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
