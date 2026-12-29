// Tela do atendimento (RF-04 a RF-26), aberta por /atendimentos/:numero. Seções em abas, na ordem da consulta:
// peso (antes da anamnese), anamnese, exame físico, raciocínio e diagnóstico, procedimentos, prescrição, retorno e revisão.
import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTabsModule } from '@angular/material/tabs';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Observable, filter, switchMap } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { listaDeAtendimentos } from '../../core/auth/acesso';
import { AtendimentoClinicoService } from '../../core/api/atendimento-clinico.service';
import { AtendimentoClinico, Comentario, Pendencia, Secao } from '../../core/models/atendimento.models';
import { nomeEspecie, sexoRotulo, idadeCurta } from '../../core/util/animal.util';
import { mensagemDeErro } from '../../core/util/http-error';
import { DialogosService } from '../../shared/dialogs/dialogos.service';
import { TelefonePipe } from '../../shared/pipes/formato.pipes';
import { StatusBadgeComponent } from '../../shared/status-badge/status-badge.component';
import { AtendimentoStore } from './atendimento.store';
import { SecaoAnamneseComponent } from './secoes/secao-anamnese/secao-anamnese.component';
import { SecaoExameComponent } from './secoes/secao-exame/secao-exame.component';
import { SecaoPesoComponent } from './secoes/secao-peso/secao-peso.component';
import { SecaoPrescricaoComponent } from './secoes/secao-prescricao/secao-prescricao.component';
import { SecaoProcedimentosComponent } from './secoes/secao-procedimentos/secao-procedimentos.component';
import { SecaoRaciocinioComponent } from './secoes/secao-raciocinio/secao-raciocinio.component';
import { SecaoRetornoComponent } from './secoes/secao-retorno/secao-retorno.component';
import { SecaoExamesAnexosComponent } from './secoes/secao-exames-anexos/secao-exames-anexos.component';
import { SecaoConsentimentoComponent } from './secoes/secao-consentimento/secao-consentimento.component';
import { RetornoProgramadoComponent } from './retorno-programado/retorno-programado.component';
import { AvatarComponent } from '../../shared/avatar/avatar.component';

interface Aba { id: Secao | 'revisao' | 'anexos' | 'consentimento'; rotulo: string; icone: string; desabilitada?: boolean; dica?: string; }

@Component({
  selector: 'app-atendimento',
  imports: [
    DatePipe, ReactiveFormsModule, RouterLink, MatButtonModule, MatCardModule, MatFormFieldModule, MatIconModule, MatInputModule,
    MatProgressSpinnerModule, MatSelectModule, MatSnackBarModule, MatTabsModule, MatTooltipModule, StatusBadgeComponent, TelefonePipe,
    SecaoPesoComponent, SecaoAnamneseComponent, SecaoExameComponent, SecaoRaciocinioComponent, SecaoProcedimentosComponent,
    SecaoPrescricaoComponent, SecaoRetornoComponent, SecaoExamesAnexosComponent, SecaoConsentimentoComponent, RetornoProgramadoComponent, AvatarComponent,
  ],
  providers: [AtendimentoStore],
  templateUrl: './atendimento.component.html',
  styleUrl: './atendimento.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AtendimentoComponent {
  /** Vem da rota `/atendimentos/:numero` (withComponentInputBinding). */
  readonly numero = input.required<string>();

  protected readonly store = inject(AtendimentoStore);
  private readonly service = inject(AtendimentoClinicoService);
  private readonly auth = inject(AuthService);
  protected readonly lista = computed(() => listaDeAtendimentos(this.auth.perfil()));
  private readonly dialogos = inject(DialogosService);
  private readonly fb = inject(FormBuilder);

  protected readonly carregando = signal(true);
  protected readonly erro = signal('');
  protected readonly aba = signal(0);
  protected readonly pendencias = signal<Pendencia[] | null>(null);
  protected readonly ocupado = signal(false);

  protected readonly especie = nomeEspecie;
  protected readonly sexo = sexoRotulo;
  protected readonly idade = idadeCurta;

  protected readonly abas = computed<Aba[]>(() => {
    const lista: Aba[] = [
      { id: 'peso', rotulo: 'Peso', icone: 'monitor_weight' },
      { id: 'anamnese', rotulo: 'Anamnese', icone: 'record_voice_over', desabilitada: !this.store.temPeso(), dica: 'Registre o peso antes da anamnese' },
      { id: 'exame', rotulo: 'Exame físico', icone: 'monitor_heart' },
      { id: 'raciocinio', rotulo: 'Raciocínio e diagnóstico', icone: 'psychology' },
      { id: 'procedimentos', rotulo: 'Procedimentos', icone: 'vaccines' },
      { id: 'prescricao', rotulo: 'Prescrição', icone: 'medication' },
    ];
    if (this.store.ehRetorno()) lista.push({ id: 'retorno', rotulo: 'Retorno', icone: 'event_repeat' });
    // RF-50: resultados de exames anexados (na abertura ou depois, mesmo com o atendimento validado)
    lista.push({ id: 'anexos', rotulo: 'Exames e resultados', icone: 'attach_file' });
    lista.push({ id: 'consentimento', rotulo: 'Termo e relato', icone: 'fact_check' });
    lista.push({ id: 'revisao', rotulo: this.store.validado() ? 'Validação e adendos' : 'Revisão', icone: 'rate_review' });
    return lista;
  });
  protected readonly abertosPorSecao = computed(() => {
    const m: Record<string, number> = {};
    for (const c of this.store.atendimento()?.comentarios ?? []) if (!c.resolvido) m[c.secao] = (m[c.secao] ?? 0) + 1;
    return m;
  });
  protected readonly secoesComentario = computed(() => Object.entries(this.store.secoes()).map(([valor, rotulo]) => ({ valor: valor as Secao, rotulo })));

  /** Botões do fluxo rascunho → em revisão → validado (RF-21). */
  protected readonly podeEnviar = computed(() => {
    const a = this.store.atendimento();
    return !!a && ['Em andamento', 'Devolvido'].includes(a.status) && (this.store.ehClinico()) && !(this.store.ehVeterinario() && !a.equipe.alunos.length);
  });
  protected readonly podeValidar = computed(() => {
    const a = this.store.atendimento();
    return !!a && this.store.ehVeterinario() && ['Em andamento', 'Em revisão'].includes(a.status);
  });
  protected readonly podeDevolver = computed(() => this.store.ehVeterinario() && this.store.emRevisao());

  protected readonly formComentario = this.fb.nonNullable.group({ secao: this.fb.nonNullable.control<Secao>('geral'), texto: ['', Validators.required] });
  protected readonly formAdendo = this.fb.nonNullable.group({ secao: this.fb.nonNullable.control<Secao>('geral'), texto: ['', Validators.required] });

  constructor() {
    effect(() => {
      const n = this.numero();
      untracked(() => {
        this.carregando.set(true);
        this.erro.set('');
        this.store.carregar(n).subscribe({
          next: d => { this.carregando.set(false); this.aba.set(d.pesagens.length ? 1 : 0); },
          error: e => { this.carregando.set(false); this.erro.set(e instanceof HttpErrorResponse && e.status === 404 ? 'Atendimento não encontrado.' : mensagemDeErro(e)); },
        });
      });
    });
  }

  protected irPara(id: Aba['id']): void {
    const i = this.abas().findIndex(a => a.id === id);
    if (i >= 0 && !this.abas()[i].desabilitada) this.aba.set(i);
  }
  protected trocarAba(i: number): void {
    this.aba.set(i);
    if (this.abas()[i]?.id === 'revisao') this.verificarPendencias();
  }

  protected verificarPendencias(): void {
    const a = this.store.atendimento();
    if (!a || a.status === 'Validado') { this.pendencias.set([]); return; }
    this.service.pendencias(a.id).subscribe({ next: p => this.pendencias.set(p), error: () => this.pendencias.set(null) });
  }

  // ---- RF-21: enviar, devolver, validar e comentar ----
  protected enviar(): void { this.executar(this.service.enviarRevisao(this.store.atendimento()!.id), 'Enviado para revisão do professor.'); }
  protected validar(): void {
    this.dialogos.confirmar({
      titulo: 'Validar atendimento', confirmar: 'Validar',
      mensagem: 'Depois de validado, o atendimento não pode mais ser alterado; correções e complementos entram como adendo datado.',
    }).pipe(filter(Boolean)).subscribe(() => this.executar(this.service.validar(this.store.atendimento()!.id), 'Atendimento validado.'));
  }
  protected devolver(): void {
    const abertos = (this.store.atendimento()?.comentarios ?? []).filter(c => !c.resolvido).length;
    this.dialogos.formulario({
      titulo: 'Devolver ao aluno', subtitulo: abertos ? `Há ${abertos} comentário(s) por seção em aberto. O aluno é notificado.` : 'Escreva o que o aluno deve corrigir. Ele é notificado.',
      campos: [{ nome: 'comentario', rotulo: 'Comentário geral', tipo: 'area', obrigatorio: !abertos }],
      confirmar: 'Devolver',
      salvar: v => this.service.devolver(this.store.atendimento()!.id, String(v['comentario'] ?? '').trim()),
    }).pipe(filter(Boolean), switchMap(() => this.service.porNumero(this.numero()))).subscribe(d => { this.store.dados.set(d); this.store.aviso('Atendimento devolvido ao aluno.'); });
  }
  protected comentar(): void {
    if (this.formComentario.invalid) { this.formComentario.markAllAsTouched(); return; }
    const v = this.formComentario.getRawValue();
    this.service.comentar(this.store.atendimento()!.id, v.secao, v.texto.trim()).subscribe({
      next: a => { this.store.aplicar(a); this.formComentario.reset({ secao: v.secao, texto: '' }); this.store.aviso('Comentário registrado.'); },
      error: e => this.store.erro(e),
    });
  }

  /** Na lista da aba Revisão dá para resolver qualquer comentário: "Geral" e "Abertura" não têm aba própria. */
  protected readonly podeResolver = computed(() => !this.store.validado() && (this.store.ehClinico() || this.store.perfil() === 'recepcao'));
  protected resolver(c: Comentario): void {
    this.service.resolverComentario(this.store.atendimento()!.id, c).subscribe({ next: a => this.store.aplicar(a), error: e => this.store.erro(e) });
  }

  // ---- RF-22: adendo em atendimento validado ----
  protected registrarAdendo(): void {
    if (this.formAdendo.invalid) { this.formAdendo.markAllAsTouched(); return; }
    const v = this.formAdendo.getRawValue();
    this.service.adendo(this.store.atendimento()!.id, v.secao, v.texto.trim()).subscribe({
      next: () => { this.formAdendo.reset({ secao: 'geral', texto: '' }); this.store.aviso('Adendo registrado.'); this.store.recarregar(); },
      error: e => this.store.erro(e),
    });
  }

  private executar(acao: Observable<AtendimentoClinico>, ok: string): void {
    this.ocupado.set(true);
    acao.subscribe({
      next: a => { this.ocupado.set(false); this.store.aplicar(a); this.pendencias.set([]); this.store.aviso(ok); },
      error: (e: unknown) => {
        this.ocupado.set(false);
        const p = e instanceof HttpErrorResponse && e.status === 422 ? (e.error?.pendencias as Pendencia[] | undefined) : undefined;
        if (p?.length) { this.pendencias.set(p); this.irPara('revisao'); this.store.aviso('Há pendências: veja a lista na aba Revisão.'); }
        else this.store.erro(e);
      },
    });
  }

  protected rotuloSecao(s: Secao): string { return this.store.secoes()[s] ?? s; }
}
