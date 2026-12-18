// Minha conta: cada usuário altera os próprios dados de contato (nome, e-mail, telefone, endereço) e a própria senha.
// Login, CPF, perfis, clínicas, CRMV e turma só o administrador altera (tela Usuários) e aparecem aqui somente para consulta.
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, FormControl, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { catchError, debounceTime, distinctUntilChanged, filter, map, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { CepService } from '../../core/api/cep.service';
import { MinhaContaService } from '../../core/api/minha-conta.service';
import { UsuarioService } from '../../core/api/usuario.service';
import { AuthService } from '../../core/auth/auth.service';
import { MinhaConta } from '../../core/models/usuario.models';
import { mascara } from '../../core/util/mascaras';
import { CpfPipe } from '../../shared/pipes/formato.pipes';
import { mensagemDeErro } from '../../core/util/http-error';
import { soDigitos } from '../../core/util/validadores';
import { PageHeaderComponent } from '../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { FotoCampoComponent } from '../../shared/foto-campo/foto-campo.component';

const iguais = (a: string, b: string) => (g: AbstractControl): ValidationErrors | null =>
  g.get(a)?.value && g.get(a)?.value !== g.get(b)?.value ? { naoConfere: true } : null;

@Component({
  selector: 'app-minha-conta',
  imports: [ReactiveFormsModule, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule, MatProgressBarModule, MatSnackBarModule, PageHeaderComponent, StatusBadgeComponent, CpfPipe, FotoCampoComponent],
  templateUrl: './minha-conta.component.html',
  styleUrl: './minha-conta.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MinhaContaComponent {
  private readonly service = inject(MinhaContaService);
  private readonly auth = inject(AuthService);
  private readonly cep = inject(CepService);
  private readonly snack = inject(MatSnackBar);
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly destroyRef = inject(DestroyRef);

  protected readonly conta = signal<MinhaConta | null>(null);
  protected readonly carregando = signal(true);
  protected readonly erroCarga = signal(false);
  protected readonly salvando = signal(false);
  protected readonly salvandoSenha = signal(false);
  protected readonly cepStatus = signal<'ok' | 'nao-encontrado' | null>(null);
  protected readonly verSenha = signal(false);
  protected readonly senhaMinima = toSignal(this.auth.configPublica().pipe(map(c => c.seguranca.senhaMinima), catchError(() => of(6))), { initialValue: 6 });

  protected readonly clinicasNomes = new Map(this.auth.clinicas().map(c => [c.id, c.nome]));
  private readonly turmas = toSignal(inject(UsuarioService).turmas().pipe(catchError(() => of([]))), { initialValue: [] });

  protected readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.minLength(3)]],
    email: ['', [Validators.required, Validators.email]],
    telefone: ['', [Validators.pattern(/^\(\d{2}\) \d{4,5}-\d{4}$/)]],
    cep: ['', [Validators.pattern(/^\d{5}-\d{3}$/)]],
    logradouro: [''], numero: [''], complemento: [''], bairro: [''], municipio: [''],
    uf: ['', [Validators.pattern(/^[A-Za-z]{2}$/)]],
  });

  /** Foto do usuário: salva assim que muda (independe do botão de salvar os dados). */
  protected readonly foto = new FormControl<string | null>(null);

  protected readonly formSenha = this.fb.group({
    senhaAtual: ['', Validators.required],
    novaSenha: ['', [Validators.required, Validators.minLength(6)]],
    confirmar: ['', Validators.required],
  }, { validators: iguais('novaSenha', 'confirmar') });

  constructor() {
    this.carregar();
    this.foto.valueChanges.pipe(
      distinctUntilChanged(),
      switchMap(fotoId => this.service.alterarFoto(fotoId).pipe(
        catchError(e => { this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 7000 }); this.foto.setValue(this.conta()?.fotoId ?? null, { emitEvent: false }); return of(null); }),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(c => {
      if (!c) return;
      this.conta.update(atual => (atual ? { ...atual, fotoId: c.fotoId } : c));
      this.auth.atualizarUsuario({ fotoId: c.fotoId });
      this.snack.open(c.fotoId ? 'Foto atualizada.' : 'Foto removida. A barra superior volta a mostrar a imagem padrão.', 'Fechar', { duration: 3500 });
    });
    // CEP completo preenche logradouro, bairro, município e UF (mesmo comportamento do cadastro de responsável)
    this.form.controls.cep.valueChanges.pipe(
      map(v => soDigitos(v)), distinctUntilChanged(), debounceTime(300), filter(d => d.length === 8),
      switchMap(d => this.cep.buscar(d)), takeUntilDestroyed(this.destroyRef),
    ).subscribe(end => {
      if (!end) { this.cepStatus.set('nao-encontrado'); return; }
      this.cepStatus.set('ok');
      this.form.patchValue({ logradouro: end.logradouro || this.form.value.logradouro, bairro: end.bairro || this.form.value.bairro, municipio: end.municipio, uf: end.uf });
    });
  }

  private carregar(): void {
    this.service.obter().subscribe({
      next: c => {
        this.conta.set(c);
        this.form.reset({ ...c, telefone: mascara.telefone(c.telefone), cep: mascara.cep(c.cep) }, { emitEvent: false });
        this.foto.setValue(c.fotoId ?? null, { emitEvent: false });
        this.auth.atualizarUsuario({ fotoId: c.fotoId ?? null });
        this.carregando.set(false);
      },
      error: () => { this.erroCarga.set(true); this.carregando.set(false); },
    });
  }

  protected aplicarMascara(campo: 'telefone' | 'cep', ev: Event): void {
    const el = ev.target as HTMLInputElement;
    const v = (campo === 'cep' ? mascara.cep : mascara.telefone)(el.value);
    el.value = v;
    this.form.controls[campo].setValue(v);
    if (campo === 'cep') this.cepStatus.set(null);
  }

  protected salvar(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid) { this.snack.open('Confira os campos destacados.', 'Fechar', { duration: 4000 }); return; }
    const v = this.form.getRawValue();
    this.salvando.set(true);
    this.service.atualizar({
      ...v, nome: v.nome.trim(), email: v.email.trim(), telefone: soDigitos(v.telefone), cep: soDigitos(v.cep), uf: v.uf.toUpperCase(),
    }).subscribe({
      next: c => {
        this.conta.set(c);
        this.auth.atualizarUsuario({ nome: c.nome, email: c.email });
        this.form.reset({ ...c, telefone: mascara.telefone(c.telefone), cep: mascara.cep(c.cep) }, { emitEvent: false });
        this.salvando.set(false);
        this.snack.open('Seus dados foram atualizados.', 'Fechar', { duration: 3500 });
      },
      error: e => { this.salvando.set(false); this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 7000 }); },
    });
  }

  protected alterarSenha(): void {
    this.formSenha.markAllAsTouched();
    if (this.formSenha.invalid) return;
    const { senhaAtual, novaSenha } = this.formSenha.getRawValue();
    this.salvandoSenha.set(true);
    this.service.alterarSenha(senhaAtual, novaSenha).subscribe({
      next: () => {
        this.salvandoSenha.set(false);
        this.formSenha.reset();
        this.snack.open('Senha alterada. Use a nova senha no próximo acesso.', 'Fechar', { duration: 5000 });
      },
      error: e => { this.salvandoSenha.set(false); this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 7000 }); },
    });
  }

  protected erro(c: AbstractControl | null, rotulo: string): string {
    if (!c) return '';
    if (c.hasError('required')) return `Informe ${rotulo}`;
    if (c.hasError('email')) return 'E-mail inválido';
    if (c.hasError('minlength')) return `Mínimo de ${c.errors?.['minlength'].requiredLength} caracteres`;
    if (c.hasError('pattern')) return 'Formato inválido';
    return 'Valor inválido';
  }

  protected turmaDe(c: MinhaConta): string {
    const t = this.turmas().find(x => x.id === c.vinculoAluno?.turmaId);
    return t ? `${t.codigo} · ${t.periodoLetivo} · ${c.vinculoAluno?.semestreCurso}º semestre` : `${c.vinculoAluno?.semestreCurso}º semestre`;
  }

  protected rotuloPerfil(p: string): string {
    return ({ recepcao: 'Recepção', aluno: 'Aluno', professor: 'Professor', coord: 'Coordenação', pesquisador: 'Pesquisador', rt: 'Responsável técnico', admin: 'Administrador' } as Record<string, string>)[p] ?? p;
  }
}
