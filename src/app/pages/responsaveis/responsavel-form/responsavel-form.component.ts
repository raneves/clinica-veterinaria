// Cadastro de responsável (T04): cria e edita. Duplicidade por telefone e endereço pelo CEP (RF-01, RF-03, RF-07, RNF-17).
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, of, startWith, switchMap } from 'rxjs';
import { MatDialog } from '@angular/material/dialog';
import { MatStepperModule } from '@angular/material/stepper';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatChipsModule } from '@angular/material/chips';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { CepService, Endereco } from '../../../core/api/cep.service';
import { CnpjService, EmpresaCnpj, ResultadoCnpj } from '../../../core/api/cnpj.service';
import { DominioService } from '../../../core/api/dominio.service';
import { ResponsavelService } from '../../../core/api/responsavel.service';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { NovoResponsavel } from '../../../core/models/clinica.models';
import { mensagemDeErro } from '../../../core/util/http-error';
import { mascara } from '../../../core/util/mascaras';
import { cnpjValido, cpfValido, soDigitos, validarCnpj, validarCpf, validarMaioridade } from '../../../core/util/validadores';
import { PageHeaderComponent } from '../../../shared/page-header/page-header.component';
import { EmpresaDetalhesDialogComponent } from '../empresa-detalhes-dialog/empresa-detalhes-dialog.component';
import { StatusBadgeComponent, TomBadge } from '../../../shared/status-badge/status-badge.component';
import { FotoCampoComponent } from '../../../shared/foto-campo/foto-campo.component';

const PADRAO_TELEFONE = /^\(\d{2}\) \d{4,5}-\d{4}$/;

@Component({
  selector: 'app-responsavel-form',
  imports: [
    ReactiveFormsModule, RouterLink, MatStepperModule, MatCardModule, MatFormFieldModule, MatInputModule, MatSelectModule,
    MatChipsModule, MatCheckboxModule, MatButtonModule, MatIconModule, MatListModule, MatProgressBarModule, MatProgressSpinnerModule, MatSnackBarModule,
    PageHeaderComponent, StatusBadgeComponent, FotoCampoComponent,
  ],
  templateUrl: './responsavel-form.component.html',
  styleUrl: './responsavel-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ResponsavelFormComponent {
  private readonly fb = inject(FormBuilder).nonNullable;
  private readonly cep = inject(CepService);
  private readonly cnpjService = inject(CnpjService);
  private readonly dialog = inject(MatDialog);
  private readonly service = inject(ResponsavelService);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  /** `/responsaveis/:id/editar` informa o id; em `/responsaveis/novo` fica indefinido. */
  readonly id = input<string>();
  readonly editando = computed(() => !!this.id());

  readonly dominios = toSignal(inject(DominioService).dominios$.pipe(catchError(() => of(null))));

  readonly form = this.fb.group({
    nome: ['', [Validators.required, Validators.minLength(3)]],
    telefone: ['', [Validators.required, Validators.pattern(PADRAO_TELEFONE)]],
    telefone2: [''],
    cpf: ['', [Validators.required, validarCpf]],
    cnpj: ['', [validarCnpj]],
    dataNascimento: ['', [Validators.required, validarMaioridade]],
    cep: ['', [Validators.required, Validators.pattern(/^\d{5}-\d{3}$/)]],
    logradouro: [''], numero: [''], complemento: [''], bairro: [''],
    municipio: ['', Validators.required],
    uf: ['', Validators.required],
    origem: [''],
    origemOutro: [''],
    /** RF-61: consentimento para avisos por WhatsApp. */
    aceitaWhatsapp: [false],
    /** Foto da pessoa (opcional, RF-01): id do arquivo enviado. */
    fotoId: this.fb.control<string | null>(null),
  });

  readonly cepStatus = signal<'ok' | 'nao-encontrado' | null>(null);
  readonly carregando = signal(false);
  readonly salvando = signal(false);
  readonly duplicadoDispensado = signal(false);

  private readonly revisao = signal(0);
  private readonly valores = toSignal(this.form.valueChanges, { initialValue: this.form.getRawValue() });

  /** Responsável já cadastrado com o mesmo telefone (RF-03), consultado na API (ignora o próprio registro). */
  private readonly existente = toSignal(
    this.form.controls.telefone.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(t => (PADRAO_TELEFONE.test(t) ? this.service.buscarPorTelefone(soDigitos(t), Number(this.id()) || undefined).pipe(catchError(() => of(null))) : of(null))),
    ),
    { initialValue: null },
  );
  readonly duplicado = computed(() => (this.duplicadoDispensado() ? null : this.existente()));

  /** Empresa do CNPJ informado (só para conferência na tela; não é salva). `null` = nada a mostrar. */
  readonly empresa = toSignal(
    this.form.controls.cnpj.valueChanges.pipe(
      debounceTime(400),
      distinctUntilChanged(),
      switchMap(v => (cnpjValido(v) ? this.cnpjService.consultar(soDigitos(v)).pipe(startWith('consultando' as const)) : of(null))),
    ),
    { initialValue: null as ResultadoCnpj | 'consultando' | null },
  );

  /** CPF já cadastrado em outro responsável (único, RF-01 v1.1): impede salvar. */
  readonly cpfEmUso = toSignal(
    this.form.controls.cpf.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      switchMap(v => (cpfValido(v) ? this.service.buscarPorCpf(soDigitos(v), Number(this.id()) || undefined).pipe(catchError(() => of(null))) : of(null))),
    ),
    { initialValue: null },
  );

  readonly pendencias = computed(() => {
    this.valores(); this.revisao(); this.cpfEmUso();
    const c = this.form.controls;
    return [
      { rotulo: 'Nome completo', ok: c.nome.valid },
      { rotulo: 'CPF válido e único', ok: c.cpf.valid && !this.cpfEmUso() },
      { rotulo: 'Maior de 18 anos', ok: c.dataNascimento.valid },
      { rotulo: 'Telefone celular', ok: c.telefone.valid },
      { rotulo: 'CEP, município e UF', ok: c.cep.valid && c.municipio.valid && c.uf.valid },
      { rotulo: 'Como conheceu a clínica', ok: !!c.origem.value },
    ];
  });

  constructor() {
    this.form.controls.telefone.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => this.duplicadoDispensado.set(false));

    // CEP completo: busca o endereço
    this.form.controls.cep.valueChanges.pipe(
      debounceTime(300), distinctUntilChanged(), filter(v => v.replace(/\D/g, '').length === 8),
      switchMap(v => this.cep.buscar(soDigitos(v))), takeUntilDestroyed(),
    ).subscribe(end => this.aplicarEndereco(end));

    // modo edição: carrega o registro (sem disparar a busca de CEP nem a de duplicidade)
    toObservable(this.id).pipe(
      filter((id): id is string => !!id),
      switchMap(id => { this.carregando.set(true); return this.service.obter(id); }),
      takeUntilDestroyed(),
    ).subscribe({
      next: r => {
        const { id: _id, ativo: _ativo, ...dados } = r;
        this.form.patchValue({
          complemento: '', origemOutro: '', ...dados, aceitaWhatsapp: !!r.avisosWhatsapp?.aceita, fotoId: r.fotoId ?? null,
          telefone: mascara.telefone(r.telefone), telefone2: mascara.telefone(r.telefone2), cpf: mascara.cpf(r.cpf),
          cnpj: mascara.cnpj(r.cnpj), cep: mascara.cep(r.cep),
        }, { emitEvent: false });
        this.revisao.update(n => n + 1);
        this.carregando.set(false);
        if (r.cnpj) this.form.controls.cnpj.setValue(mascara.cnpj(r.cnpj)); // dispara a consulta da empresa
      },
      error: e => {
        this.snack.open(mensagemDeErro(e, 'Não foi possível carregar o responsável.'), 'Fechar', { duration: 5000 });
        this.router.navigate(['/responsaveis']);
      },
    });
  }

  aplicarMascara(campo: 'telefone' | 'telefone2' | 'cep' | 'cpf' | 'cnpj', ev: Event): void {
    const input = ev.target as HTMLInputElement;
    const fn = campo === 'cep' ? mascara.cep : campo === 'cpf' ? mascara.cpf : campo === 'cnpj' ? mascara.cnpj : mascara.telefone;
    this.form.controls[campo].setValue(fn(input.value), { emitEvent: true });
  }

  /** Abre os detalhes da empresa; se o usuário escolher, aplica o endereço da empresa ao cadastro. */
  abrirDetalhes(empresa: EmpresaCnpj): void {
    this.dialog.open<EmpresaDetalhesDialogComponent, EmpresaCnpj, boolean>(EmpresaDetalhesDialogComponent, { data: empresa, width: '640px', maxWidth: '95vw' })
      .afterClosed().pipe(filter(Boolean)).subscribe(() => this.aplicarEnderecoEmpresa(empresa));
  }

  private aplicarEnderecoEmpresa(e: EmpresaCnpj): void {
    // sem disparar a busca de CEP, para não sobrescrever com o endereço do ViaCEP
    this.form.patchValue({
      cep: mascara.cep(e.cep), logradouro: e.logradouro, numero: e.numero, complemento: e.complemento,
      bairro: e.bairro, municipio: e.municipio, uf: e.uf,
    }, { emitEvent: false });
    this.cepStatus.set(null);
    this.revisao.update(n => n + 1);
    this.snack.open('Endereço da empresa aplicado ao cadastro.', 'Fechar', { duration: 4000 });
  }

  /** Cor do selo da situação cadastral: ativa, em alerta (suspensa/inapta) ou encerrada (baixada/nula). */
  tomSituacao(situacao: string): TomBadge {
    if (/ativ/i.test(situacao)) return 'success';
    if (/suspens|inapt/i.test(situacao)) return 'warning';
    if (/baix|nul/i.test(situacao)) return 'danger';
    return 'neutral';
  }

  buscarCep(): void {
    this.cep.buscar(soDigitos(this.form.controls.cep.value)).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(end => this.aplicarEndereco(end));
  }

  private aplicarEndereco(end: Endereco | null): void {
    if (!end) { this.cepStatus.set('nao-encontrado'); return; }
    this.form.patchValue({ logradouro: end.logradouro, bairro: end.bairro, municipio: end.municipio, uf: end.uf });
    this.cepStatus.set('ok');
  }

  erro(campo: 'nome' | 'telefone' | 'cep' | 'municipio' | 'cpf' | 'cnpj' | 'dataNascimento'): string {
    const c = this.form.controls[campo];
    if (c.hasError('required')) return ({ nome: 'Informe o nome completo', telefone: 'Informe um celular com DDD', cep: 'Informe o CEP', municipio: 'Informe o município', cpf: 'Informe o CPF', cnpj: '', dataNascimento: 'Informe a data de nascimento' })[campo];
    if (c.hasError('cpf')) return 'CPF inválido. Confira os números';
    if (c.hasError('cnpj')) return 'CNPJ inválido. Confira os números';
    if (c.hasError('menor')) return 'O responsável deve ter 18 anos ou mais';
    if (c.hasError('pattern')) return ({ telefone: 'Use o formato (00) 00000-0000', cep: 'Use o formato 00000-000', nome: '', municipio: '', cpf: '', cnpj: '', dataNascimento: '' })[campo];
    if (c.hasError('minlength')) return 'Nome muito curto';
    return '';
  }

  /** `seguir`: depois de criar, segue para o cadastro do paciente deste responsável. */
  salvar(seguir = false): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snack.open('Preencha os campos obrigatórios marcados em vermelho.', 'Fechar', { duration: 4000 });
      return;
    }
    if (this.cpfEmUso()) {
      this.snack.open(`Este CPF já está cadastrado para ${this.cpfEmUso()!.nome}.`, 'Fechar', { duration: 6000 });
      return;
    }
    this.salvando.set(true);
    const v = this.form.getRawValue();
    const { aceitaWhatsapp, ...resto } = v;
    const dados: NovoResponsavel = {
      ...resto, avisosWhatsapp: { aceita: aceitaWhatsapp, data: null }, telefone: soDigitos(v.telefone), telefone2: soDigitos(v.telefone2), cpf: soDigitos(v.cpf), cnpj: soDigitos(v.cnpj), cep: soDigitos(v.cep),
    };
    const id = Number(this.id());
    const requisicao = this.editando() ? this.service.atualizar(id, dados) : this.service.criar(dados);
    requisicao.subscribe({
      next: r => {
        this.salvando.set(false);
        this.snack.open(this.editando() ? 'Responsável atualizado.' : 'Responsável cadastrado.', 'Fechar', { duration: 4000 });
        if (seguir) this.router.navigate(['/animais/novo'], { queryParams: { responsavelId: r.id } });
        else this.router.navigate(['/responsaveis']);
      },
      error: e => {
        this.salvando.set(false);
        this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 });
      },
    });
  }
}
