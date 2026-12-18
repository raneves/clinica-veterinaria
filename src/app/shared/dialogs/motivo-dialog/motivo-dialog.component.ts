import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';

export interface DadosTexto { titulo: string; rotulo: string; mensagem?: string; confirmar?: string; obrigatorio?: boolean; perigo?: boolean; }

/** Pede um texto curto (motivo, justificativa) antes de uma ação. Fecha com o texto, ou `null` se cancelar. */
@Component({
  selector: 'app-motivo-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatFormFieldModule, MatInputModule],
  templateUrl: './motivo-dialog.component.html',
  styleUrl: './motivo-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MotivoDialogComponent {
  protected readonly dados = inject<DadosTexto>(MAT_DIALOG_DATA);
  protected readonly ref = inject<MatDialogRef<MotivoDialogComponent, string | null>>(MatDialogRef);
  protected readonly texto = new FormControl('', { nonNullable: true, validators: this.dados.obrigatorio === false ? [] : [Validators.required] });

  protected confirmar(): void {
    this.texto.markAsTouched();
    if (this.texto.invalid) return;
    this.ref.close(this.texto.value.trim());
  }
}
