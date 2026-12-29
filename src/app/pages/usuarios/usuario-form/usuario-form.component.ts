// Cadastro e alteração de usuário (RF-40, modelo v1.1). Só o perfil Administrador chega aqui.
// Perfil por clínica; CRMV obrigatório para professor e responsável técnico; aluno vinculado a turma e semestre.
import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, filter, forkJoin, of, switchMap } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { UsuarioService } from '../../../core/api/usuario.service';
import { AuthService, Clinica } from '../../../core/auth/auth.service';
import { Perfil } from '../../../core/models/inicio.models';
import { NovoUsuario, OpcoesUsuario, PERFIS_COM_CRMV, Turma, UsuarioSistema } from '../../../core/models/usuario.models';
import { mensagemDeErro } from '../../../core/util/http-error';
import { mascara } from '../../../core/util/mascaras';
import { soDigitos, validarCpf } from '../../../core/util/validadores';
import { DialogosService } from '../../../shared/dialogs/dialogos.service';
import { PageHeaderComponent } from '../../../shared/page-header/page-header.component';
import { StatusBadgeComponent } from '../../../shared/status-badge/status-badge.component';
import { FotoCampoComponent } from '../../../shared/foto-campo/foto-campo.component';

type GrupoAcesso = FormGroup<{ clinicaId: FormControl<string>; nome: FormControl<string>; acesso: FormControl<boolean>; perfil: FormControl<string> }>;

@Component({
  selector: 'app-usuario-form',
  imports: [
    DatePipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatCheckboxModule, MatFormFieldModule, MatIconModule,
    MatInputModule, MatProgressBarModule, MatSelectModule, MatSnackBarModule, PageHeaderComponent, StatusBadgeComponent, FotoCampoComponent,
  ],
  templateUrl: './usuario-form.component.html',
  styleUrl: './usuario-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UsuarioFormComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly service = inject(UsuarioService);
  private readonly dialogos = inject(DialogosService);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  /** `/usuarios/:id/editar` informa o id; em `/usuarios/novo` fica indefinido. */
  readonly id = input<string>();
  readonly editando = computed(() => !!this.id());

  readonly opcoes = signal<OpcoesUsuario | null>(null);
  readonly clinicas = signal<Clinica[]>([]);
  readonly turmas = signal<Turma[]>([]);
  readonly usuario = signal<UsuarioSistema | null>(null);
  readonly carregando = signal(true);
  readonly salvando = signal(false);
  readonly mostrarSenha = signal(false);
  readonly tentouSalvar = signal(false);
  readonly semestres = Array.from({ length: 12 }, (_, i) => i + 1);

  readonly acessos = new FormArray<GrupoAcesso>([]);
  readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.minLength(3)]],
    login: ['', [Validators.required, Validators.pattern(/^[A-Za-z0-9._-]{3,60}$/)]],
    email: ['', [Validators.required, Validators.email]],
    cpf: ['', [validarCpf]],
    senha: ['', [Validators.minLength(6)]],
    acessos: this.acessos,
    crmvNumero: [''],
    crmvUf: [''],
    crmvSituacao: ['ATIVO'],
    crmvVerificadoEm: [''],
    turmaId: this.fb.control<number | null>(null),
    semestreCurso: this.fb.control<number | null>(null),
    /** Foto do usuário (opcional): aparece na barra superior. */
    fotoId: this.fb.control<string | null>(null),
  });

  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** Perfis escolhidos nas clínicas marcadas. */
  private readonly perfisEscolhidos = computed<Perfil[]>(() => {
    this.valores();
    return this.acessos.controls.filter(g => g.controls.acesso.value && g.controls.perfil.value).map(g => g.controls.perfil.value as Perfil);
  });
  readonly exigeCrmv = computed(() => this.perfisEscolhidos().some(p => PERFIS_COM_CRMV.includes(p)));
  readonly temAluno = computed(() => this.perfisEscolhidos().includes('aluno'));
  readonly algumAcesso = computed(() => { this.valores(); return this.acessos.controls.some(g => g.controls.acesso.value); });

  constructor() {
    // carrega listas de apoio (e o usuário, na edição)
    toObservable(this.id).pipe(
      switchMap(id => forkJoin({
        opcoes: this.service.opcoes(), clinicas: this.service.clinicas(), turmas: this.service.turmas(),
        usuario: id ? this.service.obter(id) : of(null),
      })),
      takeUntilDestroyed(),
    ).subscribe({
      next: r => {
        this.opcoes.set(r.opcoes); this.clinicas.set(r.clinicas); this.turmas.set(r.turmas); this.usuario.set(r.usuario);
        this.montar(r.clinicas, r.usuario);
        this.carregando.set(false);
      },
      error: e => {
        this.snack.open(mensagemDeErro(e, 'Não foi possível carregar o cadastro de usuário.'), 'Fechar', { duration: 6000 });
        this.router.navigate(['/usuarios']);
      },
    });

    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.atualizarExigencias());
  }

  private montar(clinicas: Clinica[], u: UsuarioSistema | null): void {
    this.acessos.clear();
    for (const c of clinicas) {
      const atual = u?.perfis.find(p => p.clinicaId === c.id);
      this.acessos.push(this.fb.group({ clinicaId: [c.id], nome: [c.nome], acesso: [!!atual], perfil: [atual?.perfil ?? ''] }));
    }
    // criação: senha inicial obrigatória; alteração: só se for trocar
    this.form.controls.senha.setValidators(u ? [Validators.minLength(6)] : [Validators.required, Validators.minLength(6)]);
    if (u) {
      this.form.patchValue({
        nome: u.nome, login: u.login, email: u.email, cpf: mascara.cpf(u.cpf),
        crmvNumero: u.crmv?.numero ?? '', crmvUf: u.crmv?.uf ?? '', crmvSituacao: u.crmv?.situacao ?? 'ATIVO', crmvVerificadoEm: u.crmv?.verificadoEm ?? '',
        turmaId: u.vinculoAluno?.turmaId ?? null, semestreCurso: u.vinculoAluno?.semestreCurso ?? null, fotoId: u.fotoId ?? null,
      }, { emitEvent: false });
    }
    this.atualizarExigencias();
  }

  /** CRMV obrigatório para professor e RT; turma e semestre obrigatórios para aluno; perfil obrigatório nas clínicas marcadas. */
  private atualizarExigencias(): void {
    const f = this.form.controls;
    const crmv = this.exigeCrmv();
    const aluno = this.temAluno();
    f.crmvNumero.setValidators(crmv ? [Validators.required, Validators.pattern(/^[A-Za-z0-9]{1,10}$/)] : [Validators.pattern(/^[A-Za-z0-9]{0,10}$/)]);
    f.crmvUf.setValidators(crmv ? [Validators.required] : []);
    f.turmaId.setValidators(aluno ? [Validators.required] : []);
    f.semestreCurso.setValidators(aluno ? [Validators.required, Validators.min(1), Validators.max(12)] : []);
    for (const g of this.acessos.controls) g.controls.perfil.setValidators(g.controls.acesso.value ? [Validators.required] : []);
    for (const c of [f.crmvNumero, f.crmvUf, f.turmaId, f.semestreCurso, ...this.acessos.controls.map(g => g.controls.perfil)]) c.updateValueAndValidity({ emitEvent: false });
  }

  aplicarMascaraCpf(ev: Event): void {
    this.form.controls.cpf.setValue(mascara.cpf((ev.target as HTMLInputElement).value));
  }

  rotuloTurma(t: Turma): string {
    const clinica = this.clinicas().find(c => c.id === t.clinicaId)?.nome;
    return `${t.codigo} · ${t.periodoLetivo}${clinica ? ` (${clinica})` : ''}`;
  }

  salvar(): void {
    this.tentouSalvar.set(true);
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.algumAcesso()) {
      this.snack.open('Confira os campos marcados em vermelho.', 'Fechar', { duration: 4000 });
      return;
    }
    const v = this.form.getRawValue();
    const crmv = v.crmvNumero.trim() || v.crmvUf
      ? { numero: v.crmvNumero.trim(), uf: v.crmvUf, situacao: v.crmvSituacao, verificadoEm: v.crmvVerificadoEm || null }
      : null;
    const dados: NovoUsuario = {
      nome: v.nome.trim(), login: v.login.trim(), email: v.email.trim(), cpf: soDigitos(v.cpf),
      ...(v.senha ? { senha: v.senha } : {}),
      perfis: this.acessos.controls.filter(g => g.controls.acesso.value).map(g => ({ clinicaId: g.controls.clinicaId.value, perfil: g.controls.perfil.value as Perfil })),
      crmv,
      vinculoAluno: this.temAluno() ? { turmaId: v.turmaId!, semestreCurso: Number(v.semestreCurso) } : null,
      fotoId: v.fotoId,
    };
    this.salvando.set(true);
    const id = Number(this.id());
    (this.editando() ? this.service.atualizar(id, dados) : this.service.criar(dados)).subscribe({
      next: u => {
        this.salvando.set(false);
        // o administrador alterou o próprio cadastro: a barra superior já mostra o nome e a foto novos
        if (u.id === this.auth.usuario()?.id) this.auth.atualizarUsuario({ nome: u.nome, email: u.email, fotoId: u.fotoId ?? null });
        this.snack.open(this.editando() ? 'Usuário atualizado.' : 'Usuário cadastrado.', 'Fechar', { duration: 4000 });
        this.router.navigate(['/usuarios']);
      },
      error: e => { this.salvando.set(false); this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 7000 }); },
    });
  }

  inativar(u: UsuarioSistema): void {
    this.dialogos.formulario({
      titulo: 'Inativar usuário',
      subtitulo: `${u.nome} deixa de acessar o sistema. O histórico é mantido e o usuário pode ser reativado depois.`,
      campos: [{ nome: 'motivo', rotulo: 'Motivo da inativação', tipo: 'area', obrigatorio: true, inteira: true }],
      confirmar: 'Inativar',
      salvar: v => this.service.desativar(u.id, String(v['motivo'])),
    }).pipe(filter(Boolean)).subscribe(() => this.recarregarUsuario(u.id, 'Usuário inativado.'));
  }

  desbloquear(u: UsuarioSistema): void {
    this.dialogos.confirmar({ titulo: 'Desbloquear usuário', mensagem: `${u.nome} volta a poder entrar com a mesma senha. Se a pessoa esqueceu a senha, defina uma nova em Editar.`, confirmar: 'Desbloquear' }).pipe(
      filter(Boolean), switchMap(() => this.service.desbloquear(u.id)),
    ).subscribe({
      next: () => this.recarregarUsuario(u.id, 'Usuário desbloqueado.'),
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }

  reativar(u: UsuarioSistema): void {
    this.dialogos.confirmar({ titulo: 'Reativar usuário', mensagem: `${u.nome} volta a poder acessar o sistema com o mesmo login e senha.`, confirmar: 'Reativar' }).pipe(
      filter(Boolean), switchMap(() => this.service.reativar(u.id)),
    ).subscribe({
      next: () => this.recarregarUsuario(u.id, 'Usuário reativado.'),
      error: e => this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }),
    });
  }

  private recarregarUsuario(id: number, mensagem: string): void {
    this.snack.open(mensagem, 'Fechar', { duration: 3000 });
    this.service.obter(id).pipe(catchError(() => of(null))).subscribe(u => this.usuario.set(u));
  }
}
