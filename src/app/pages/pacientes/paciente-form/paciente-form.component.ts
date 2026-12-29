// Cadastro de paciente (animal): cria e edita. O prontuário e a data de cadastro são gerados pela API.
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed, toObservable, toSignal } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, filter, forkJoin, map, of, startWith, switchMap } from 'rxjs';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { AnimalService } from '../../../core/api/animal.service';
import { DominioService } from '../../../core/api/dominio.service';
import { EspecieService } from '../../../core/api/especie.service';
import { CatalogoService } from '../../../core/api/catalogo.service';
import { ResponsaveisAnimalComponent } from '../responsaveis-animal/responsaveis-animal.component';
import { ResponsavelService } from '../../../core/api/responsavel.service';
import { Animal, Consentimento, Especie, NovoAnimal, Raca, Responsavel, SexoAnimal } from '../../../core/models/clinica.models';
import { ItemLista } from '../../../core/models/atendimento.models';
import { FotoCampoComponent } from '../../../shared/foto-campo/foto-campo.component';
import { mensagemDeErro } from '../../../core/util/http-error';
import { PageHeaderComponent } from '../../../shared/page-header/page-header.component';
import { hojeIso } from '../../../core/util/data';

/** O campo de responsável só é válido quando um item da lista foi escolhido (e não apenas texto digitado). */
const responsavelEscolhido = (c: AbstractControl): ValidationErrors | null =>
  typeof c.value === 'object' && c.value !== null ? null : { escolha: true };

@Component({
  selector: 'app-paciente-form',
  imports: [
    ResponsaveisAnimalComponent,
    ReactiveFormsModule, RouterLink, MatAutocompleteModule, MatButtonModule, MatCardModule, MatCheckboxModule, MatFormFieldModule,
    MatIconModule, MatInputModule, MatProgressBarModule, MatSelectModule, MatSnackBarModule, PageHeaderComponent, FotoCampoComponent,
  ],
  templateUrl: './paciente-form.component.html',
  styleUrl: './paciente-form.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PacienteFormComponent {
  private readonly fb = inject(FormBuilder);
  private readonly animais = inject(AnimalService);
  private readonly responsaveis = inject(ResponsavelService);
  private readonly especieService = inject(EspecieService);
  private readonly snack = inject(MatSnackBar);
  private readonly router = inject(Router);

  /** `/animais/:id/editar` informa o id. `/animais/novo?responsavelId=` pré-seleciona o responsável. */
  readonly id = input<string>();
  readonly responsavelId = input<string>();
  readonly editando = computed(() => !!this.id());

  readonly dominios = toSignal(inject(DominioService).dominios$.pipe(catchError(() => of(null))));
  readonly hoje = hojeIso();

  /**
   * RF-02 e RF-49: pelagem em lista (RF-42), conforme a raça escolhida (uma raça tem várias pelagens; pelagem sem raça
   * definida serve para todas). Um valor antigo fora da lista continua aparecendo para não se perder.
   */
  private readonly pelagensAtivas = toSignal(inject(CatalogoService).listar('pelagens', true).pipe(catchError(() => of([] as ItemLista[]))), { initialValue: [] as ItemLista[] });
  private readonly pelagemAtual = signal('');
  private readonly racaEscolhida = signal<number | null>(null);
  private readonly servePara = (p: ItemLista, racaId: number | null) => !racaId || !p.racaIds?.length || p.racaIds.includes(racaId);
  readonly pelagens = computed(() => {
    const racaId = this.racaEscolhida();
    const lista = this.pelagensAtivas().filter(p => this.servePara(p, racaId)).map(p => p.nome);
    const atual = this.pelagemAtual();
    return atual && !lista.includes(atual) ? [atual, ...lista] : lista;
  });

  readonly form = this.fb.group({
    responsavel: this.fb.control<Responsavel | string | null>(null, [Validators.required, responsavelEscolhido]),
    nome: this.fb.nonNullable.control('', [Validators.required, Validators.minLength(2)]),
    especieId: this.fb.control<number | null>(null, Validators.required),
    especieDescricao: this.fb.nonNullable.control(''),
    racaId: this.fb.control<number | null>(null),
    sexo: this.fb.nonNullable.control<SexoAnimal | ''>('', Validators.required),
    castrado: this.fb.nonNullable.control(false),
    nascimento: this.fb.nonNullable.control('', Validators.required),
    nascimentoEstimado: this.fb.nonNullable.control(false),
    pelagem: this.fb.nonNullable.control(''),
    proximoRetorno: this.fb.nonNullable.control(''),
    pesquisa: this.fb.nonNullable.control(false),
    ensino: this.fb.nonNullable.control(false),
    /** Foto do animal (opcional, RF-02): id do arquivo enviado. */
    fotoId: this.fb.control<string | null>(null),
  });

  readonly carregando = signal(false);
  readonly salvando = signal(false);
  private original: Animal | null = null;
  /** RF-29: situação do TCLE (a API só a muda quando o termo é anexado no atendimento). */
  readonly consentimento = signal<Consentimento | null>(null);
  /** RF-54: outros responsáveis escolhidos no cadastro novo. */
  protected outrosResponsaveis: { responsavelId: number; vinculo: string }[] = [];

  /** Sugestões do campo de responsável: busca no servidor conforme o texto digitado. */
  readonly sugestoes = toSignal(
    this.form.controls.responsavel.valueChanges.pipe(
      startWith(''),
      map(v => (typeof v === 'string' ? v : v?.nome ?? '')),
      debounceTime(250),
      distinctUntilChanged(),
      switchMap(q => this.responsaveis.listar({ q, pagina: 1, tamanho: 8, ordenarPor: 'nome' }).pipe(map(p => p.itens), catchError(() => of([] as Responsavel[])))),
    ),
    { initialValue: [] as Responsavel[] },
  );

  /** Espécies em lista; o formulário só oferece raças da espécie escolhida (RF-02 v1.1). */
  readonly especies = toSignal(this.especieService.especies$.pipe(catchError(() => of([] as Especie[]))), { initialValue: [] as Especie[] });
  private readonly especieEscolhida = toSignal(this.form.controls.especieId.valueChanges.pipe(startWith(null as number | null)), { initialValue: null });
  readonly especie = computed(() => this.especies().find(e => e.id === this.especieEscolhida()) ?? null);
  readonly racas = toSignal(
    this.form.controls.especieId.valueChanges.pipe(
      startWith(null as number | null),
      switchMap(id => (id ? this.especieService.racas(id).pipe(catchError(() => of([] as Raca[]))) : of([] as Raca[]))),
    ),
    { initialValue: [] as Raca[] },
  );

  readonly nomeResponsavel = (r: Responsavel | string | null): string => (typeof r === 'object' && r ? r.nome : (r ?? ''));

  constructor() {
    // edição: carrega o paciente e o responsável
    toObservable(this.id).pipe(
      filter((id): id is string => !!id),
      switchMap(id => { this.carregando.set(true); return this.animais.obter(id).pipe(switchMap(a => forkJoin({ a: of(a), r: this.responsaveis.obter(a.responsavelId) }))); }),
      takeUntilDestroyed(),
    ).subscribe({
      next: ({ a, r }) => {
        this.original = a;
        this.consentimento.set(a.consentimento);
        this.pelagemAtual.set(a.pelagem ?? '');
        this.form.patchValue({
          responsavel: r, nome: a.nome, especieId: a.especieId, especieDescricao: a.especieDescricao, racaId: a.racaId, sexo: a.sexo,
          castrado: a.castrado, nascimento: a.nascimento,
          nascimentoEstimado: a.nascimentoEstimado, pelagem: a.pelagem, proximoRetorno: a.proximoRetorno ?? '',
          pesquisa: a.consentimento.pesquisa, ensino: a.consentimento.ensino, fotoId: a.fotoId ?? null,
        });
        this.carregando.set(false);
        this.atualizarExigencias();
      },
      error: e => { this.snack.open(mensagemDeErro(e, 'Não foi possível carregar o paciente.'), 'Fechar', { duration: 5000 }); this.router.navigate(['/animais']); },
    });

    // novo paciente de um responsável específico
    toObservable(this.responsavelId).pipe(
      filter((id): id is string => !!id && !this.id()),
      switchMap(id => this.responsaveis.obter(id).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(),
    ).subscribe(r => { if (r) this.form.controls.responsavel.setValue(r); });

    // RF-49: ao trocar a raça, a pelagem que não existe na raça nova é limpa
    this.form.controls.racaId.valueChanges.pipe(takeUntilDestroyed()).subscribe(racaId => {
      this.racaEscolhida.set(racaId);
      const atual = this.form.controls.pelagem.value;
      const item = this.pelagensAtivas().find(p => p.nome === atual);
      if (item && !this.servePara(item, racaId)) this.form.controls.pelagem.setValue('');
    });
    this.form.controls.pelagem.valueChanges.pipe(takeUntilDestroyed()).subscribe(p => this.pelagemAtual.set(p));
  }

  /** Troca de espécie: limpa a raça (só vale para a espécie anterior) e ajusta a exigência da descrição. */
  aoMudarEspecie(): void {
    this.form.controls.racaId.setValue(null);
    this.atualizarExigencias();
  }

  /** "Não convencional" exige a descrição da espécie. */
  private atualizarExigencias(): void {
    const c = this.form.controls.especieDescricao;
    const exige = this.especies().find(e => e.id === this.form.controls.especieId.value)?.exigeDescricao ?? false;
    c.setValidators(exige ? [Validators.required] : []);
    if (!exige) c.setValue('');
    c.updateValueAndValidity();
  }

  salvar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.snack.open('Preencha os campos obrigatórios marcados em vermelho.', 'Fechar', { duration: 4000 });
      return;
    }
    const v = this.form.getRawValue();
    const responsavel = v.responsavel as Responsavel;
    const dados: NovoAnimal = {
      ...(this.original ? { prontuario: this.original.prontuario, cadastro: this.original.cadastro } : {}),
      responsavelId: responsavel.id, nome: v.nome.trim(), especieId: v.especieId!, especieDescricao: v.especieDescricao.trim(),
      racaId: v.racaId, sexo: v.sexo as SexoAnimal, castrado: v.castrado, nascimento: v.nascimento, nascimentoEstimado: v.nascimentoEstimado, pelagem: v.pelagem.trim(),
      consentimento: { tcle: this.original?.consentimento.tcle ?? false, pesquisa: v.pesquisa, ensino: v.ensino }, proximoRetorno: v.proximoRetorno || null,
      fotoId: v.fotoId, ...(this.original ? {} : { outrosResponsaveis: this.outrosResponsaveis }),
    };
    this.salvando.set(true);
    const requisicao = this.original ? this.animais.atualizar(this.original.id, dados) : this.animais.criar(dados);
    requisicao.subscribe({
      next: a => {
        this.salvando.set(false);
        this.snack.open(this.original ? 'Paciente atualizado.' : `Paciente cadastrado. Prontuário ${a.prontuario}.`, 'Fechar', { duration: 4000 });
        this.router.navigate(this.original ? ['/animais'] : ['/ficha-animal', a.id]);
      },
      error: e => { this.salvando.set(false); this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 6000 }); },
    });
  }
}
