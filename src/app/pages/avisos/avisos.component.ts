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
import { PageHeaderComponent } from '../../shared/page-header.component';

@Component({
  selector: 'app-avisos',
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, MatCheckboxModule, MatFormFieldModule, MatIconModule, MatInputModule, PageHeaderComponent],
  template: `
    <div class="pv-page">
      <app-page-header titulo="Avisos e agenda" subtitulo="Antecedência e horário dos avisos, prazo de retorno e modelos das mensagens enviadas por WhatsApp."
                       [trilha]="[{ rotulo: 'Início', rota: '/inicio' }, { rotulo: 'Avisos e agenda' }]" />
      @if (config(); as c) {
        <p class="provedor"><mat-icon>info</mat-icon><span>Provedor de WhatsApp: <b>{{ c.provedor }}</b>. Em "simulado" nada sai de verdade; sem contrato com o provedor oficial, a recepção usa "Abrir conversa e registrar envio" na agenda. O responsável só recebe aviso se aceitou no cadastro.</span></p>
        <h2>Regras por clínica</h2>
        <div class="clinicas">
          @for (cl of c.clinicas; track cl.id) {
            <mat-card class="cartao">
              <h3>{{ cl.nome }}</h3>
              <form [formGroup]="form(cl)" (ngSubmit)="salvarClinica(cl)" novalidate class="form">
                <mat-form-field subscriptSizing="dynamic"><mat-label>Avisar quantos dias antes</mat-label><input matInput type="number" min="0" max="30" formControlName="antecedenciaDias"></mat-form-field>
                <mat-form-field subscriptSizing="dynamic"><mat-label>Novas tentativas (depois, telefone)</mat-label><input matInput type="number" min="0" max="3" formControlName="tentativas"></mat-form-field>
                <mat-form-field subscriptSizing="dynamic"><mat-label>Enviar a partir de</mat-label><input matInput type="time" formControlName="horaInicio"></mat-form-field>
                <mat-form-field subscriptSizing="dynamic"><mat-label>Enviar até</mat-label><input matInput type="time" formControlName="horaFim"></mat-form-field>
                <mat-form-field subscriptSizing="dynamic"><mat-label>Duração da consulta (min)</mat-label><input matInput type="number" min="10" max="240" formControlName="duracaoMin"></mat-form-field>
                <mat-form-field subscriptSizing="dynamic"><mat-label>Prazo de retorno (dias)</mat-label><input matInput type="number" min="1" max="365" formControlName="retornoDiasMaximo"></mat-form-field>
                <mat-checkbox formControlName="automatico" class="inteira">Disparar os avisos automaticamente</mat-checkbox>
                <div class="inteira"><button mat-flat-button type="submit" [disabled]="form(cl).pristine"><mat-icon>save</mat-icon>Salvar regras</button></div>
              </form>
            </mat-card>
          }
        </div>
      }

      <h2>Modelos de mensagem</h2>
      <p class="muted">Campos que o sistema preenche: @for (c of campos(); track c) { <code>{{ '{' + c + '}' }}</code> }. A mensagem não leva dados clínicos.</p>
      @for (m of modelos(); track m.id) {
        <mat-card class="cartao">
          <form [formGroup]="formModelo(m)" (ngSubmit)="salvarModelo(m)" novalidate class="col">
            <mat-form-field subscriptSizing="dynamic"><mat-label>Nome do modelo</mat-label><input matInput formControlName="nome" required></mat-form-field>
            <mat-form-field subscriptSizing="dynamic"><mat-label>Texto da mensagem</mat-label><textarea matInput rows="3" formControlName="texto" required></textarea></mat-form-field>
            <mat-checkbox formControlName="ativo">Modelo ativo</mat-checkbox>
            <div><button mat-flat-button type="submit" [disabled]="formModelo(m).pristine"><mat-icon>save</mat-icon>Salvar modelo</button></div>
          </form>
        </mat-card>
      }
      @if (erro()) { <p class="erro" role="alert"><mat-icon>error</mat-icon>{{ erro() }}</p> }
    </div>
  `,
  styles: [`
    h2 { margin: 16px 0 4px; font-size: 17px; } h3 { margin: 0 0 8px; font-size: 15px; }
    .provedor { display: flex; gap: 8px; align-items: flex-start; margin: 0; color: var(--pv-info-fg); }
    .clinicas { display: grid; grid-template-columns: repeat(auto-fill, minmax(380px, 1fr)); gap: 12px; }
    .cartao { padding: 20px; } h2 { margin-top: 28px; } .form { display: grid; grid-template-columns: 1fr 1fr; gap: 16px 14px; align-items: start; mat-form-field { width: 100%; } } .inteira { grid-column: 1 / -1; } .col { display: flex; flex-direction: column; gap: 14px; align-items: flex-start; mat-form-field { width: 100%; } }
    .muted { color: var(--pv-text-muted); margin: 0 0 8px; } code { background: var(--pv-surface-alt); padding: 1px 6px; border-radius: 4px; margin-right: 4px; }
    .erro { display: flex; gap: 6px; align-items: center; color: var(--pv-danger); }
  `],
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
