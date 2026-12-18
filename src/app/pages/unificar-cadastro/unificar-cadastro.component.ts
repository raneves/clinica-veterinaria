// Pedido de unificação de cadastros duplicados (responsável ou paciente). A recepção não unifica sozinha:
// o pedido fica registrado (coleção `solicitacoesUnificacao`) para o administrador tratar.
import { ChangeDetectionStrategy, Component, effect, inject, input, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../core/auth/auth.service';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';

@Component({
  selector: 'app-unificar-cadastro',
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatSelectModule, MatSnackBarModule, PageHeaderComponent],
  templateUrl: './unificar-cadastro.component.html',
  styleUrl: './unificar-cadastro.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UnificarCadastroComponent {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly snack = inject(MatSnackBar);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder).nonNullable;

  /** `?q=` da busca de origem: já vem preenchido na descrição. */
  readonly q = input<string>();
  protected readonly enviando = signal(false);
  protected readonly form = this.fb.group({
    tipo: ['paciente' as 'paciente' | 'responsavel', Validators.required],
    descricao: ['', [Validators.required, Validators.minLength(10)]],
  });

  protected enviar(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.enviando.set(true);
    const u = this.auth.usuario();
    this.http.post(`${environment.apiUrl}/solicitacoesUnificacao`, {
      ...this.form.getRawValue(), clinicaId: this.auth.clinica()?.id ?? null,
      solicitanteId: u?.id ?? null, solicitante: u?.nome ?? '', criadoEm: new Date().toISOString(), situacao: 'Pendente',
    }).subscribe({
      next: () => { this.snack.open('Pedido enviado ao administrador.', 'Fechar', { duration: 4000 }); this.voltar(); },
      error: e => { this.enviando.set(false); this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }); },
    });
  }

  constructor() {
    // vindo da busca com telefone repetido: já cita o telefone no pedido
    effect(() => {
      const q = this.q();
      if (q && !this.form.controls.descricao.value) this.form.controls.descricao.setValue(`Telefone repetido: ${q}. `);
    });
  }

  protected voltar(): void { this.router.navigate(['/pacientes']); }
}
