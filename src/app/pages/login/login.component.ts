// T01 · Login (RNF-04, RNF-05, RF-41) — autenticação, bloqueio por tentativas e sessão tratados pela API.
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, of } from 'rxjs';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDividerModule } from '@angular/material/divider';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AuthService, Clinica, ConfigPublica, LoginResposta } from '../../core/auth/auth.service';
import { MarcaInstituicaoComponent } from '../../shared/marca-instituicao/marca-instituicao.component';

type ErroLogin =
  | { tipo: 'credenciais'; restantes: number | null }
  | { tipo: 'bloqueado'; minutos: number }
  | { tipo: 'rede' }
  | { tipo: 'sem-clinica' };

@Component({
  selector: 'app-login',
  imports: [
    ReactiveFormsModule, RouterLink, MatCardModule, MatFormFieldModule, MatInputModule, MatIconModule, MatButtonModule,
    MatCheckboxModule, MatDividerModule, MatListModule, MatProgressBarModule, MatSnackBarModule, MarcaInstituicaoComponent,
  ],
  templateUrl: './login.component.html',
  styleUrl: './login.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly auth = inject(AuthService);

  /** `/login?motivo=expirada` (definido pelo interceptor). */
  readonly motivo = input<string>();
  readonly sessaoExpirada = computed(() => this.motivo() === 'expirada');

  /** Textos e limites de segurança vêm da API; `undefined` = carregando, `null` = API indisponível. */
  readonly config = toSignal(this.auth.configPublica().pipe(catchError(() => of<ConfigPublica | null>(null))));

  readonly passo = signal<'entrar' | 'clinica'>('entrar');
  readonly carregando = signal(false);
  readonly erro = signal<ErroLogin | null>(null);
  readonly mostrarSenha = signal(false);

  readonly form = this.fb.group({
    usuario: ['', Validators.required],
    senha: ['', Validators.required],
    aparelhoCompartilhado: [true],
  });

  readonly clinicas = signal<Clinica[]>([]);
  readonly clinicaForm = this.fb.group({ clinica: [[] as string[]], lembrar: [false] });
  readonly nomeUsuario = signal('');
  private resposta: LoginResposta | null = null;

  constructor() {
    if (this.auth.logado()) this.router.navigate(['/inicio']);
  }

  entrarComSso(): void {
    const url = this.config()?.sso.url;
    if (url) { window.location.href = url; return; }
    this.snack.open('O login institucional ainda não foi configurado pela TI.', 'Fechar', { duration: 4000 });
  }

  entrar(): void {
    if (this.form.invalid) { this.form.markAllAsTouched(); return; }
    this.carregando.set(true);
    this.erro.set(null);
    const { usuario, senha } = this.form.getRawValue();
    this.auth.autenticar(usuario.trim(), senha).subscribe({
      next: resp => {
        this.carregando.set(false);
        this.resposta = resp;
        this.escolherClinica(resp);
      },
      error: (e: HttpErrorResponse) => {
        this.carregando.set(false);
        if (e.status === 423) this.erro.set({ tipo: 'bloqueado', minutos: e.error?.bloqueadoAteMin ?? this.config()?.seguranca.bloqueioMinutos ?? 0 });
        else if (e.status === 401) this.erro.set({ tipo: 'credenciais', restantes: e.error?.tentativasRestantes ?? null });
        else this.erro.set({ tipo: 'rede' });
        if (e.status === 401 || e.status === 423) this.form.controls.senha.reset('');
      },
    });
  }

  private escolherClinica(resp: LoginResposta): void {
    this.nomeUsuario.set(resp.usuario.nome.split(' ')[0]);
    if (!resp.clinicas.length) { this.erro.set({ tipo: 'sem-clinica' }); return; }
    const lembrada = resp.clinicas.find(c => c.id === this.auth.clinicaLembrada(resp.usuario.id));
    if (resp.clinicas.length === 1) return this.irParaInicio(resp.clinicas[0]);
    if (lembrada) return this.irParaInicio(lembrada);
    this.clinicas.set(resp.clinicas);
    this.clinicaForm.patchValue({ clinica: [resp.clinicas[0].id] });
    this.passo.set('clinica');
  }

  continuar(): void {
    const id = this.clinicaForm.controls.clinica.value[0];
    const c = this.clinicas().find(x => x.id === id);
    if (!c || !this.resposta) return;
    this.auth.lembrarClinica(this.resposta.usuario.id, this.clinicaForm.controls.lembrar.value ? c.id : null);
    this.irParaInicio(c);
  }

  voltar(): void { this.resposta = null; this.passo.set('entrar'); }

  private irParaInicio(c: Clinica): void {
    if (!this.resposta) return;
    this.auth.iniciarSessao(this.resposta, c.id, this.form.controls.aparelhoCompartilhado.value);
    this.snack.open(`Entrando na ${c.nome}…`, undefined, { duration: 3000 });
    this.router.navigate(['/inicio']);
  }
}
