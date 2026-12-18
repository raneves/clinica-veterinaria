import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { Observable } from 'rxjs';
import { mensagemDeErro } from '../../../core/util/http-error';
import { TipoAvatar } from '../../avatar/avatar.component';
import { FotoCampoComponent } from '../../foto-campo/foto-campo.component';

/** `multiselect`: lista de valores (ex.: raças de uma pelagem) · `imagem`: envia a imagem e guarda o id (ex.: logomarca). */
export type TipoCampo = 'texto' | 'numero' | 'data' | 'select' | 'multiselect' | 'area' | 'checkbox' | 'imagem';
export interface OpcaoCampo { valor: string | number; rotulo: string; }
export interface CampoForm {
  nome: string; rotulo: string; tipo: TipoCampo; obrigatorio?: boolean;
  opcoes?: (string | OpcaoCampo)[]; min?: number; max?: number; passo?: number; dica?: string; inteira?: boolean;
  /** Campo `imagem`: tipo de imagem padrão e categoria do arquivo (logo = logomarca; pessoa/animal = foto). */
  imagem?: TipoAvatar;
}
export interface DadosFormulario {
  titulo: string; subtitulo?: string; campos: CampoForm[]; valor?: Record<string, unknown>; confirmar?: string;
  /** Persistência: se falhar, o erro aparece no próprio diálogo e ele continua aberto. */
  salvar: (valor: Record<string, unknown>) => Observable<unknown>;
}

/** Diálogo de formulário genérico, descrito por uma lista de campos. */
@Component({
  selector: 'app-form-dialog',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatCheckboxModule, MatFormFieldModule, MatInputModule, MatProgressBarModule, MatSelectModule, FotoCampoComponent],
  templateUrl: './form-dialog.component.html',
  styleUrl: './form-dialog.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormDialogComponent {
  protected readonly dados = inject<DadosFormulario>(MAT_DIALOG_DATA);
  /** Botão de confirmação que grava ("Salvar", "Salvar alterações"): leva o ícone de disquete. */
  protected ehSalvar(): boolean { return (this.dados.confirmar ?? 'Salvar').startsWith('Salvar'); }
  private readonly ref = inject<MatDialogRef<FormDialogComponent, boolean>>(MatDialogRef);
  private readonly fb = inject(FormBuilder);

  readonly salvando = signal(false);
  readonly erro = signal('');
  readonly form = this.fb.group(Object.fromEntries(this.dados.campos.map(c => {
    const validadores: ValidatorFn[] = [];
    if (c.obrigatorio && c.tipo !== 'checkbox') validadores.push(Validators.required);
    if (c.min !== undefined) validadores.push(Validators.min(c.min));
    if (c.max !== undefined) validadores.push(Validators.max(c.max));
    const vazio = c.tipo === 'checkbox' ? false : c.tipo === 'multiselect' ? [] : c.tipo === 'imagem' ? null : '';
    const inicial = this.dados.valor?.[c.nome] ?? vazio;
    return [c.nome, [inicial, validadores]];
  })));

  protected opcoes(c: CampoForm): OpcaoCampo[] {
    return (c.opcoes ?? []).map(o => (typeof o === 'string' ? { valor: o, rotulo: o } : o));
  }

  protected salvar(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.salvando.set(true);
    this.erro.set('');
    const valor = Object.fromEntries(this.dados.campos.map(c => {
      const v = this.form.get(c.nome)?.value;
      return [c.nome, c.tipo === 'numero' && v !== '' && v !== null ? Number(v) : v];
    }));
    this.dados.salvar(valor).subscribe({
      next: () => this.ref.close(true),
      error: e => { this.salvando.set(false); this.erro.set(mensagemDeErro(e)); },
    });
  }
}
