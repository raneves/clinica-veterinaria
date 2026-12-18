// Estado da tela do atendimento, compartilhado pelas seções (fornecido no AtendimentoComponent).
// Cada seção salva só o seu pedaço com `salvar(parcial)`; a API mantém número, data, situação e histórico.
import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Observable, catchError, forkJoin, of, tap } from 'rxjs';
import { AtendimentoClinicoService } from '../../core/api/atendimento-clinico.service';
import { CatalogoService } from '../../core/api/catalogo.service';
import { AuthService } from '../../core/auth/auth.service';
import { AtendimentoClinico, AtendimentoCompleto, FaixaReferencia, ParametroVital, Secao } from '../../core/models/atendimento.models';
import { EstadoSinal } from '../../core/models/clinica.models';
import { mensagemDeErro } from '../../core/util/http-error';

/** Seções que cada perfil altera enquanto o atendimento não está validado. */
const SECOES_RECEPCAO: Secao[] = ['abertura', 'peso'];
const PERFIS_CLINICOS = ['aluno', 'professor', 'rt'];

@Injectable()
export class AtendimentoStore {
  private readonly service = inject(AtendimentoClinicoService);
  private readonly catalogo = inject(CatalogoService);
  private readonly auth = inject(AuthService);
  private readonly snack = inject(MatSnackBar);

  readonly dados = signal<AtendimentoCompleto | null>(null);
  readonly atendimento = computed(() => this.dados()?.atendimento ?? null);
  readonly dominios = toSignal(this.service.dominios$.pipe(catchError(() => of(null))), { initialValue: null });
  private readonly referencias = toSignal(
    forkJoin({ faixas: this.catalogo.faixas(), parametros: this.catalogo.parametros() }).pipe(catchError(() => of({ faixas: [] as FaixaReferencia[], parametros: [] as ParametroVital[] }))),
    { initialValue: { faixas: [] as FaixaReferencia[], parametros: [] as ParametroVital[] } },
  );

  readonly perfil = this.auth.perfil;
  /** Professor ou RT: valida, devolve, comenta, assina e emite receitas (a API confere o CRMV ativo). */
  readonly ehVeterinario = computed(() => ['professor', 'rt'].includes(this.perfil() ?? ''));
  readonly ehClinico = computed(() => PERFIS_CLINICOS.includes(this.perfil() ?? ''));
  readonly validado = computed(() => this.atendimento()?.status === 'Validado');
  readonly emRevisao = computed(() => this.atendimento()?.status === 'Em revisão');
  readonly temPeso = computed(() => (this.dados()?.pesagens.length ?? 0) > 0);
  readonly ehRetorno = computed(() => this.atendimento()?.tipo === 'Retorno');

  /** Pode alterar a seção agora? (validado: só adendo; em revisão: só o professor). */
  podeEditar(secao: Secao): boolean {
    const a = this.atendimento();
    if (!a || a.status === 'Validado') return false;
    if (a.status === 'Em revisão' && !this.ehVeterinario()) return false;
    if (this.ehClinico()) return true;
    return this.perfil() === 'recepcao' && SECOES_RECEPCAO.includes(secao);
  }

  carregar(numero: string): Observable<AtendimentoCompleto> {
    return this.service.porNumero(numero).pipe(tap(d => this.dados.set(d)));
  }
  recarregar(): void {
    const n = this.atendimento()?.numero;
    if (n) this.carregar(n).subscribe({ error: e => this.erro(e) });
  }

  /** Salva parte do atendimento (merge com o que está carregado). */
  salvar(parcial: Partial<AtendimentoClinico>, mensagem = 'Salvo.'): Observable<AtendimentoClinico> {
    const a = this.atendimento()!;
    return this.service.salvar({ ...a, ...parcial }).pipe(tap({
      next: novo => { this.dados.update(d => (d ? { ...d, atendimento: novo } : d)); this.snack.open(mensagem, 'Fechar', { duration: 2500 }); },
      error: e => this.erro(e),
    }));
  }

  /** RF-44: situação do salvamento automático, mostrada no cabeçalho do atendimento. */
  readonly rascunho = signal<{ estado: 'ocioso' | 'salvando' | 'salvo' | 'erro'; em: Date | null }>({ estado: 'ocioso', em: null });

  /**
   * Salva o rascunho sem aviso e sem recarregar os formulários (quem digita não perde o cursor).
   * O que foi salvo entra no estado local para as demais seções partirem do dado atual.
   */
  salvarRascunho(parcial: Partial<AtendimentoClinico>): Observable<AtendimentoClinico | null> {
    const a = this.atendimento();
    if (!a) return of(null);
    this.rascunho.update(r => ({ ...r, estado: 'salvando' }));
    return this.service.salvarRascunho({ ...a, ...parcial }).pipe(
      tap(novo => { this.dados.update(d => (d ? { ...d, atendimento: { ...novo, ...Object.fromEntries(Object.keys(parcial).map(k => [k, (parcial as Record<string, unknown>)[k]])) } as AtendimentoClinico } : d)); this.rascunho.set({ estado: 'salvo', em: new Date() }); }),
      catchError(() => { this.rascunho.update(r => ({ ...r, estado: 'erro' })); return of(null); }),
    );
  }

  /** Atualiza o atendimento com a resposta de uma ação (enviar, devolver, validar, comentar). */
  aplicar(a: AtendimentoClinico): void { this.dados.update(d => (d ? { ...d, atendimento: a } : d)); }

  erro(e: unknown): void { this.snack.open(mensagemDeErro(e), 'Fechar', { duration: 7000 }); }
  aviso(texto: string): void { this.snack.open(texto, 'Fechar', { duration: 3500 }); }

  /** RF-10 e RF-42: compara o valor com a faixa vigente da espécie (só destaca, nunca bloqueia). */
  classificar(codigo: string, valor: number | null | undefined): { estado: EstadoSinal | null; minimo: number | null; maximo: number | null; unidade: string } {
    const { faixas, parametros } = this.referencias();
    const p = parametros.find(x => x.codigo === codigo);
    const especieId = this.dados()?.animal.especieId;
    const f = p && faixas.find(x => x.parametroId === p.id && x.especieId === especieId && !x.vigenteAte);
    const unidade = p?.unidade ?? '';
    if (valor === null || valor === undefined || Number.isNaN(valor)) return { estado: null, minimo: f?.minimo ?? null, maximo: f?.maximo ?? null, unidade };
    if (!f) return { estado: 'SEM_REFERENCIA', minimo: null, maximo: null, unidade };
    return { estado: valor < f.minimo ? 'ABAIXO' : valor > f.maximo ? 'ACIMA' : 'NORMAL', minimo: f.minimo, maximo: f.maximo, unidade };
  }

  /** Peso usado no cálculo de dose (RF-18): o último registrado neste atendimento. */
  readonly pesoAtual = computed(() => {
    const p = this.dados()?.pesagens ?? [];
    return p.length ? p[p.length - 1].pesoKg : null;
  });

  readonly secoes = computed(() => this.dados()?.secoes ?? ({} as Record<Secao, string>));
}
