import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { environment } from '../../../environments/environment';
import { AuthService, ConfigPublica } from '../../core/auth/auth.service';
import { mensagemDeErro } from '../../core/util/http-error';

const confirmacaoIgual = (g: AbstractControl): ValidationErrors | null =>
  g.get('novaSenha')?.value === g.get('confirmacao')?.value ? null : { diferentes: true };

@Component({
  selector: 'app-redefinir-senha',
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSnackBarModule],
  templateUrl: './redefinir-senha.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RedefinirSenhaComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  readonly nomeSistema = environment.appName;

  /** `/redefinir-senha?token=...` (vem do link de recuperação). */
  readonly token = input<string>();
  readonly config = toSignal(this.auth.configPublica().pipe(catchError(() => of<ConfigPublica | null>(null))));
  readonly senhaMinima = computed(() => this.config()?.seguranca.senhaMinima ?? 6);

  readonly form = inject(FormBuilder).nonNullable.group({
    novaSenha: ['', [Validators.required]],
    confirmacao: ['', [Validators.required]],
  }, { validators: confirmacaoIgual });

  readonly mostrar = signal(false);
  readonly enviando = signal(false);
  readonly erro = signal('');

  salvar(): void {
    const { novaSenha } = this.form.getRawValue();
    if (this.form.invalid || novaSenha.length < this.senhaMinima()) { this.form.markAllAsTouched(); return; }
    this.enviando.set(true);
    this.erro.set('');
    this.auth.redefinirSenha(this.token() ?? '', novaSenha).subscribe({
      next: r => { this.snack.open(r.message, 'Fechar', { duration: 5000 }); this.router.navigate(['/login']); },
      error: e => { this.enviando.set(false); this.erro.set(mensagemDeErro(e)); },
    });
  }
}
