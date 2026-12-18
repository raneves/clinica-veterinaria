// RF-61 (mensagens e consentimento de contato), RF-23 (prazo de retorno por clínica) e RF-56 (duração da consulta):
// regras de aviso por clínica e modelos de mensagem. Só o administrador altera.
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSnackBar } from '@angular/material/snack-bar';
import { catchError, of } from 'rxjs';
import { RequisitosService } from '../../core/api/requisitos.service';
import { ConfigAvisos, ConfigAvisosClinica, ModeloMensagem } from '../../core/models/requisitos.models';
import { mensagemDeErro } from '../../core/util/http-error';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';

@Component({
  selector: 'app-avisos',
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, PageHeaderComponent],
  templateUrl: './avisos.component.html',
  styleUrl: './avisos.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AvisosComponent {
  private readonly req = inject(RequisitosService);
  private readonly fb = inject(FormBuilder);
  private readonly snack = inject(MatSnackBar);
  protected readonly config = signal<ConfigAvisos | null>(null);
  protected readonly modelos = signal<ModeloMensagem[]>([]);
  protected readonly erro = signal('');
  private readonly forms = new Map<string, ReturnType<AvisosComponent['criarForm']>>();
  private readonly formsModelo = new Map<number, ReturnType<AvisosComponent['criarFormModelo']>>();
  protected readonly campos = () => this.config()?.campos ?? [];

  constructor() {
    this.req.configAvisos().pipe(catchError(() => of(null))).subscribe(c => this.config.set(c));
    this.req.modelos().pipe(catchError(() => of([] as ModeloMensagem[]))).subscribe(l => this.modelos.set(l));
  }

  private criarForm(c: ConfigAvisosClinica) {
    return this.fb.nonNullable.group({
      antecedenciaDias: [c.mensagens.antecedenciaDias, [Validators.required, Validators.min(0), Validators.max(30)]], tentativas: [c.mensagens.tentativas, [Validators.min(0), Validators.max(3)]],
      horaInicio: [c.mensagens.horaInicio, Validators.required], horaFim: [c.mensagens.horaFim, Validators.required], duracaoMin: [c.agenda.duracaoMin, [Validators.required, Validators.min(10)]],
      retornoDiasMaximo: [c.retornoDiasMaximo, [Validators.required, Validators.min(1)]], automatico: [c.mensagens.automatico],
    });
  }
  protected form(c: ConfigAvisosClinica) { let f = this.forms.get(c.id); if (!f) { f = this.criarForm(c); this.forms.set(c.id, f); } return f; }
  private criarFormModelo(m: ModeloMensagem) { return this.fb.nonNullable.group({ nome: [m.nome, Validators.required], texto: [m.texto, Validators.required], ativo: [m.ativo] }); }
  protected formModelo(m: ModeloMensagem) { let f = this.formsModelo.get(m.id); if (!f) { f = this.criarFormModelo(m); this.formsModelo.set(m.id, f); } return f; }

  protected salvarClinica(c: ConfigAvisosClinica): void {
    const f = this.form(c);
    if (f.invalid) { f.markAllAsTouched(); return; }
    this.erro.set('');
    this.req.salvarAvisosClinica(c.id, f.getRawValue()).subscribe({ next: () => { f.markAsPristine(); this.snack.open('Regras salvas.', 'Fechar', { duration: 2500 }); }, error: e => this.erro.set(mensagemDeErro(e)) });
  }
  protected salvarModelo(m: ModeloMensagem): void {
    const f = this.formModelo(m);
    if (f.invalid) { f.markAllAsTouched(); return; }
    this.erro.set('');
    this.req.salvarModelo({ id: m.id, ...f.getRawValue() }).subscribe({ next: () => { f.markAsPristine(); this.snack.open('Modelo salvo.', 'Fechar', { duration: 2500 }); }, error: e => this.erro.set(mensagemDeErro(e)) });
  }
}
