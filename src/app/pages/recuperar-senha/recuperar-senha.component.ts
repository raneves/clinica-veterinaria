import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { mensagemDeErro } from '../../core/util/http-error';

@Component({
  selector: 'app-recuperar-senha',
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule],
  templateUrl: './recuperar-senha.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RecuperarSenhaComponent {
  private readonly auth = inject(AuthService);
  readonly nomeSistema = environment.appName;

  readonly form = inject(FormBuilder).nonNullable.group({ usuario: ['', Validators.required] });
  readonly enviando = signal(false);
  readonly erro = signal('');
  readonly resultado = signal<{ mensagem: string; token: string | null } | null>(null);

  enviar(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.enviando.set(true);
    this.erro.set('');
    this.auth.recuperarSenha(this.form.controls.usuario.value.trim()).subscribe({
      next: r => {
        this.enviando.set(false);
        const token = r.linkDev ? new URLSearchParams(r.linkDev.split('?')[1]).get('token') : null;
        this.resultado.set({ mensagem: r.message, token });
      },
      error: e => { this.enviando.set(false); this.erro.set(mensagemDeErro(e)); },
    });
  }
}
